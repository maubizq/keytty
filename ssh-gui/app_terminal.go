package main

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/agent"

	"github.com/wailsapp/wails/v3/pkg/application"

	"ssh-gui/backend/osinfo"
	"ssh-gui/backend/sessions"
)

const storedConnectionPasswordPrefix = "__stored_connection_password__:"

type SSHConnectResult struct {
	SessionID string `json:"sessionId"`
	HomePath  string `json:"homePath"`
}

func remoteHomePath(remoteOS osinfo.OSType, username string) string {
	if username == "" {
		return "/"
	}

	switch remoteOS {
	case osinfo.OSDarwin:
		return "/Users/" + username
	case osinfo.OSLinux, osinfo.OSUnix:
		if username == "root" {
			return "/root"
		}
		return "/home/" + username
	default:
		return "/"
	}
}

// resolveRemoteHome uses the SFTP login directory, including custom user homes.
func resolveRemoteHome(client *sftp.Client, remoteOS osinfo.OSType, username string) string {
	if home, err := client.Getwd(); err == nil && home != "" {
		return home
	}
	return remoteHomePath(remoteOS, username)
}

// buildHostKeyCallback returns an SSH HostKeyCallback that implements TOFU
// verification for the given host:port, prompting the user on first connection.
func (a *App) buildHostKeyCallback(ctx context.Context, host string, port int) ssh.HostKeyCallback {
	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		fingerprint := ssh.FingerprintSHA256(key)

		stored, err := a.database.GetKnownHost(host, port)
		if err != nil {
			return err
		}
		if stored == fingerprint {
			return nil
		}
		if stored != "" && stored != fingerprint {
			return fmt.Errorf(
				"HOST KEY CHANGED for %s:%d\nExpected: %s\nGot: %s\n\nConnection rejected to prevent potential MITM attack.",
				host, port, stored, fingerprint,
			)
		}

		channelKey := uuid.NewString()
		ch := make(chan bool, 1)
		a.hostKeyChannels.Store(channelKey, ch)
		defer a.hostKeyChannels.Delete(channelKey)

		application.Get().Event.Emit("host-key-verify", map[string]any{
			"hostname":    host,
			"port":        port,
			"fingerprint": fingerprint,
			"channelKey":  channelKey,
		})

		select {
		case approved := <-ch:
			if !approved {
				return fmt.Errorf("host key rejected by user")
			}
			return a.database.UpsertKnownHost(host, port, fingerprint)
		case <-time.After(90 * time.Second):
			return fmt.Errorf("host key verification timed out")
		case <-ctx.Done():
			return fmt.Errorf("connection canceled")
		}
	}
}

// buildSSHConfig builds an ssh.ClientConfig using either a vault key ID, a disk key path, or a password.
func (a *App) buildSSHConfig(ctx context.Context, username, authType, keyID, privateKeyPath, host string, port int, password, passphrase string) (*ssh.ClientConfig, error) {
	var authMethods []ssh.AuthMethod

	if authType == "private_key" && (keyID != "" || privateKeyPath != "" || (a.sshAgent != nil && a.sshAgent.Count() > 0)) {
		if keyID != "" || privateKeyPath != "" {
			var (
				signer ssh.Signer
				err    error
			)
			if keyID != "" {
				signer, err = a.loadVaultSSHSigner(keyID)
			} else {
				signer, err = loadPrivateKey(privateKeyPath, passphrase)
			}
			if err != nil {
				return nil, fmt.Errorf("failed to load private key: %w", err)
			}
			authMethods = append(authMethods, ssh.PublicKeys(signer))
		}
		if a.sshAgent != nil && a.sshAgent.Count() > 0 {
			authMethods = append(authMethods, ssh.PublicKeysCallback(a.sshAgent.Signers))
		}

		if password != "" {
			authMethods = append(authMethods, ssh.KeyboardInteractive(func(user, instruction string, questions []string, echos []bool) ([]string, error) {
				answers := make([]string, len(questions))
				for i := range questions {
					answers[i] = password
				}
				return answers, nil
			}))
			authMethods = append(authMethods, ssh.Password(password))
		}
	} else {
		authMethods = append(authMethods, ssh.Password(password))
		// Add keyboard-interactive for password auth as well
		authMethods = append(authMethods, ssh.KeyboardInteractive(func(user, instruction string, questions []string, echos []bool) ([]string, error) {
			answers := make([]string, len(questions))
			for i := range questions {
				answers[i] = password
			}
			return answers, nil
		}))
		fmt.Printf("[DEBUG] Added password and keyboard-interactive auth methods\n")
	}

	fmt.Printf("[DEBUG] Total auth methods configured: %d\n", len(authMethods))

	return &ssh.ClientConfig{
		User:            username,
		Auth:            authMethods,
		HostKeyCallback: a.buildHostKeyCallback(ctx, host, port),
		Timeout:         15 * time.Second,
	}, nil
}

// dialSSHContext dials addr over TCP honoring ctx for cancellation, then
// performs the SSH handshake. If ctx is canceled while the handshake is in
// flight, the underlying connection is closed to unblock it.
func dialSSHContext(ctx context.Context, addr string, config *ssh.ClientConfig) (*ssh.Client, error) {
	var d net.Dialer
	conn, err := d.DialContext(ctx, "tcp", addr)
	if err != nil {
		if ctx.Err() != nil {
			return nil, fmt.Errorf("connection canceled")
		}
		return nil, err
	}
	client, err := sshClientHandshake(ctx, conn, addr, config)
	if err != nil {
		conn.Close()
		return nil, err
	}
	return client, nil
}

// sshClientHandshake performs the SSH handshake over an already-established
// net.Conn, aborting it if ctx is canceled mid-handshake.
func sshClientHandshake(ctx context.Context, conn net.Conn, addr string, config *ssh.ClientConfig) (*ssh.Client, error) {
	fmt.Printf("[DEBUG] Starting SSH handshake with %s (user: %s, auth methods: %d)\n",
		addr, config.User, len(config.Auth))

	done := make(chan struct{})
	defer close(done)
	go func() {
		select {
		case <-ctx.Done():
			conn.Close()
		case <-done:
		}
	}()

	c, chans, reqs, err := ssh.NewClientConn(conn, addr, config)
	if err != nil {
		fmt.Printf("[DEBUG] SSH handshake failed: %v\n", err)
		if ctx.Err() != nil {
			return nil, fmt.Errorf("connection canceled")
		}
		return nil, err
	}
	fmt.Printf("[DEBUG] SSH handshake successful!\n")
	return ssh.NewClient(c, chans, reqs), nil
}

func strVal(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

func (a *App) createSSHClient(ctx context.Context, connectionID string) (*ssh.Client, error) {
	return a.createSSHClientWithJump(ctx, connectionID, "")
}

func (a *App) createSSHClientWithJump(ctx context.Context, connectionID, overrideJumpHostID string) (*ssh.Client, error) {
	connection, err := a.database.GetConnectionByID(connectionID)
	if err != nil {
		return nil, err
	}

	if !connection.HasSSH() {
		return nil, fmt.Errorf("connection must use SSH")
	}
	if connection.ShareRevoked {
		return nil, fmt.Errorf("access to this shared connection was revoked by its owner")
	}

	key := a.getMasterKey()
	if key == nil {
		return nil, fmt.Errorf("vault is locked: please unlock the vault before connecting")
	}

	password := ""
	if connection.Password != nil {
		password, err = decryptConnectionPassword(*connection.Password, key)
		if err != nil {
			return nil, fmt.Errorf("vault error: %w", err)
		}
	}

	passphrase := ""
	if connection.Passphrase != nil {
		passphrase, err = decryptConnectionPassword(*connection.Passphrase, key)
		if err != nil {
			return nil, fmt.Errorf("vault error: %w", err)
		}
	}

	host := connection.Host
	port := connection.Port

	targetConfig, err := a.buildSSHConfig(
		ctx,
		connection.Username,
		connection.AuthType,
		strVal(connection.KeyID),
		strVal(connection.PrivateKeyPath),
		host,
		port,
		password,
		passphrase,
	)

	if err != nil {
		return nil, err
	}

	jumpHostID := strVal(connection.JumpHostID)
	if overrideJumpHostID != "" {
		jumpHostID = overrideJumpHostID
	}

	if jumpHostID != "" {

		jump, err := a.database.GetConnectionByID(jumpHostID)

		if err != nil {
			return nil, fmt.Errorf(
				"jump host not found: %w",
				err,
			)
		}

		if !jump.HasSSH() {
			return nil, fmt.Errorf("jump host must use SSH")
		}
		jumpPassword := ""

		if jump.Password != nil {

			jumpPassword, err =
				decryptConnectionPassword(
					*jump.Password,
					key,
				)

			if err != nil {
				return nil, fmt.Errorf(
					"vault error (jump host): %w",
					err,
				)
			}
		}

		jumpPassphrase := ""

		if jump.Passphrase != nil {

			jumpPassphrase, err =
				decryptConnectionPassword(
					*jump.Passphrase,
					key,
				)

			if err != nil {
				return nil, fmt.Errorf(
					"vault error (jump host): %w",
					err,
				)
			}
		}

		jumpConfig, err := a.buildSSHConfig(
			ctx,
			jump.Username,
			jump.AuthType,
			strVal(jump.KeyID),
			strVal(jump.PrivateKeyPath),
			jump.Host,
			jump.Port,
			jumpPassword,
			jumpPassphrase,
		)

		if err != nil {
			return nil, err
		}

		jumpClient, err := dialSSHContext(
			ctx,
			fmt.Sprintf("%s:%d", jump.Host, jump.Port),
			jumpConfig,
		)

		if err != nil {
			return nil, fmt.Errorf(
				"failed to connect to jump host %s: %w",
				jump.Host,
				err,
			)
		}

		if ctx.Err() != nil {
			jumpClient.Close()
			return nil, fmt.Errorf("connection canceled")
		}

		netConn, err := jumpClient.Dial(
			"tcp",
			fmt.Sprintf(
				"%s:%d",
				host,
				port,
			),
		)

		if err != nil {
			jumpClient.Close()
			return nil, fmt.Errorf(
				"failed to reach %s through jump host: %w",
				host,
				err,
			)
		}

		client, err := sshClientHandshake(ctx, netConn, fmt.Sprintf("%s:%d", host, port), targetConfig)

		if err != nil {
			netConn.Close()
			jumpClient.Close()
			return nil, fmt.Errorf(
				"SSH handshake with %s failed: %w",
				host,
				err,
			)
		}

		go func() {
			client.Conn.Wait()
			jumpClient.Close()
		}()

		return client, nil
	}

	return dialSSHContext(
		ctx,
		fmt.Sprintf("%s:%d", host, port),
		targetConfig,
	)
}

func (a *App) TestConnection(connectionID string) error {
	client, err := a.createSSHClient(context.Background(), connectionID)
	if err != nil {
		return err
	}
	defer client.Close()
	session, err := client.NewSession()
	if err != nil {
		return err
	}
	defer session.Close()
	return session.Run("true")
}

// TestConnectionParams tests a connection using raw params without requiring a saved record.
func (a *App) TestConnectionParams(host string, port int, username, authType, password, privateKeyPath, passphrase, keyID, jumpHostID string) error {
	key := a.getMasterKey()
	if key == nil {
		return fmt.Errorf("vault is locked: please unlock the vault before connecting")
	}

	if strings.HasPrefix(password, storedConnectionPasswordPrefix) {
		connectionID := strings.TrimPrefix(password, storedConnectionPasswordPrefix)
		connection, err := a.database.GetConnectionByID(connectionID)
		if err != nil {
			return fmt.Errorf("connection not found: %w", err)
		}
		password = ""
		if connection.Password != nil {
			password, err = decryptConnectionPassword(*connection.Password, key)
			if err != nil {
				return fmt.Errorf("vault error: %w", err)
			}
		}
	}

	if strings.HasPrefix(passphrase, storedConnectionPasswordPrefix) {
		connectionID := strings.TrimPrefix(passphrase, storedConnectionPasswordPrefix)
		connection, err := a.database.GetConnectionByID(connectionID)
		if err != nil {
			return fmt.Errorf("connection not found: %w", err)
		}
		passphrase = ""
		if connection.Passphrase != nil {
			passphrase, err = decryptConnectionPassword(*connection.Passphrase, key)
			if err != nil {
				return fmt.Errorf("vault error: %w", err)
			}
		}
	}

	targetConfig, err := a.buildSSHConfig(context.Background(), username, authType, keyID, privateKeyPath, host, port, password, passphrase)
	if err != nil {
		return err
	}

	var client *ssh.Client

	if jumpHostID != "" {
		jump, err := a.database.GetConnectionByID(jumpHostID)
		if err != nil {
			return fmt.Errorf("jump host not found: %w", err)
		}
		if !jump.HasSSH() {
			return fmt.Errorf("jump host must use SSH")
		}
		jumpPassword := ""
		if jump.Password != nil {
			jumpPassword, err = decryptConnectionPassword(*jump.Password, key)
			if err != nil {
				return fmt.Errorf("vault error (jump host): %w", err)
			}
		}
		jumpPassphrase := ""
		if jump.Passphrase != nil {
			jumpPassphrase, err = decryptConnectionPassword(*jump.Passphrase, key)
			if err != nil {
				return fmt.Errorf("vault error (jump host): %w", err)
			}
		}
		jumpConfig, err := a.buildSSHConfig(context.Background(), jump.Username, jump.AuthType, strVal(jump.KeyID), strVal(jump.PrivateKeyPath), jump.Host, jump.Port, jumpPassword, jumpPassphrase)
		if err != nil {
			return err
		}
		jumpClient, err := ssh.Dial("tcp", fmt.Sprintf("%s:%d", jump.Host, jump.Port), jumpConfig)
		if err != nil {
			return fmt.Errorf("failed to connect to jump host %s: %w", jump.Host, err)
		}
		defer jumpClient.Close()
		netConn, err := jumpClient.Dial("tcp", fmt.Sprintf("%s:%d", host, port))
		if err != nil {
			return fmt.Errorf("failed to reach %s through jump host: %w", host, err)
		}
		conn, chans, reqs, err := ssh.NewClientConn(netConn, fmt.Sprintf("%s:%d", host, port), targetConfig)
		if err != nil {
			netConn.Close()
			return fmt.Errorf("SSH handshake with %s failed: %w", host, err)
		}
		client = ssh.NewClient(conn, chans, reqs)
	} else {
		client, err = ssh.Dial("tcp", fmt.Sprintf("%s:%d", host, port), targetConfig)
		if err != nil {
			return err
		}
	}
	defer client.Close()

	session, err := client.NewSession()
	if err != nil {
		return err
	}
	defer session.Close()
	return session.Run("true")
}

func (a *App) ConnectSSH(connectionID string) (SSHConnectResult, error) {
	emptyResult := SSHConnectResult{}

	ctx, cancel := context.WithCancel(context.Background())
	a.registerConnectAttempt(connectionID+":ssh", cancel)
	defer a.clearConnectAttempt(connectionID + ":ssh")
	defer cancel()

	client, err := a.createSSHClient(
		ctx,
		connectionID,
	)

	if err != nil {
		return emptyResult, err
	}

	if ctx.Err() != nil {
		client.Close()
		return emptyResult, fmt.Errorf("connection canceled")
	}

	sftpClient, err := sftp.NewClient(client)

	if err != nil {
		return emptyResult, err
	}

	session, err := client.NewSession()

	if err != nil {
		return emptyResult, err
	}

	modes := ssh.TerminalModes{
		ssh.ECHO: 1,
	}

	err = session.RequestPty("xterm", 40, 120, modes)

	if err != nil {
		return emptyResult, err
	}

	stdin, err := session.StdinPipe()

	if err != nil {
		return emptyResult, err
	}

	stdout, err := session.StdoutPipe()

	if err != nil {
		return emptyResult, err
	}

	stderr, err := session.StderrPipe()

	if err != nil {
		return emptyResult, err
	}

	sessionID := uuid.NewString()
	remoteOS, _ := osinfo.DetectRemoteOS(client)

	a.sessionManager.Add(
		&sessions.SSHSession{
			ID: sessionID,

			Client:  client,
			Session: session,

			SFTP: sftpClient,

			RemoteOS: remoteOS,

			Stdin:  stdin,
			Stdout: stdout,
			Stderr: stderr,

			Connected: true,

			Rows: 40,
			Cols: 120,
		},
	)

	a.enableAgentForwarding(client, session)
	go a.persistDetectedOS(connectionID, client, remoteOS)
	if err := session.Shell(); err != nil {
		return emptyResult, err
	}

	a.streamTerminalOutput(sessionID, stdout, func() {
		_ = a.closeSessionResources(sessionID)
		application.Get().Event.Emit(
			"session-disconnected",
			map[string]any{
				"sessionId": sessionID,
			},
		)
	})
	a.streamTerminalOutput(sessionID, stderr, nil)

	username := ""
	if connection, err := a.database.GetConnectionByID(connectionID); err == nil {
		username = connection.Username
	}

	return SSHConnectResult{
		SessionID: sessionID,
		HomePath:  resolveRemoteHome(sftpClient, remoteOS, username),
	}, nil
}

func (a *App) StartLocalTerminal() (SSHConnectResult, error) {
	terminal, err := startLocalTerminal(120, 40)
	if err != nil {
		return SSHConnectResult{}, err
	}

	sessionID := uuid.NewString()
	a.sessionManager.Add(&sessions.SSHSession{
		ID:            sessionID,
		LocalTerminal: terminal,
		Stdin:         terminal,
		Stdout:        terminal,
		Connected:     true,
		IsLocal:       true,
		Rows:          40,
		Cols:          120,
	})

	a.streamTerminalOutput(sessionID, terminal, nil)

	go func() {
		_ = terminal.Wait()
		_ = a.closeSessionResources(sessionID)
		application.Get().Event.Emit(
			"session-disconnected",
			map[string]any{
				"sessionId": sessionID,
			},
		)
	}()

	homePath, err := os.UserHomeDir()
	if err != nil || homePath == "" {
		homePath = "/"
	}

	return SSHConnectResult{
		SessionID: sessionID,
		HomePath:  homePath,
	}, nil
}

// ConnectSSHVia connects to connectionID routing through jumpHostID as the jump/bastion host.
func (a *App) ConnectSSHVia(connectionID, jumpHostID string) (SSHConnectResult, error) {
	emptyResult := SSHConnectResult{}

	ctx, cancel := context.WithCancel(context.Background())
	a.registerConnectAttempt(connectionID+":ssh", cancel)
	defer a.clearConnectAttempt(connectionID + ":ssh")
	defer cancel()

	client, err := a.createSSHClientWithJump(ctx, connectionID, jumpHostID)
	if err != nil {
		return emptyResult, err
	}

	if ctx.Err() != nil {
		client.Close()
		return emptyResult, fmt.Errorf("connection canceled")
	}

	sftpClient, err := sftp.NewClient(client)
	if err != nil {
		return emptyResult, err
	}

	session, err := client.NewSession()
	if err != nil {
		return emptyResult, err
	}

	modes := ssh.TerminalModes{ssh.ECHO: 1}
	if err = session.RequestPty("xterm", 40, 120, modes); err != nil {
		return emptyResult, err
	}

	stdin, err := session.StdinPipe()
	if err != nil {
		return emptyResult, err
	}

	stdout, err := session.StdoutPipe()
	if err != nil {
		return emptyResult, err
	}

	stderr, err := session.StderrPipe()
	if err != nil {
		return emptyResult, err
	}

	sessionID := uuid.NewString()
	remoteOS, _ := osinfo.DetectRemoteOS(client)

	a.sessionManager.Add(&sessions.SSHSession{
		ID:        sessionID,
		Client:    client,
		Session:   session,
		SFTP:      sftpClient,
		RemoteOS:  remoteOS,
		Stdin:     stdin,
		Stdout:    stdout,
		Stderr:    stderr,
		Connected: true,
		Rows:      40,
		Cols:      120,
	})

	a.enableAgentForwarding(client, session)
	go a.persistDetectedOS(connectionID, client, remoteOS)
	if err := session.Shell(); err != nil {
		return emptyResult, err
	}

	a.streamTerminalOutput(sessionID, stdout, func() {
		_ = a.closeSessionResources(sessionID)
		application.Get().Event.Emit("session-disconnected", map[string]any{"sessionId": sessionID})
	})
	a.streamTerminalOutput(sessionID, stderr, nil)

	username := ""
	if connection, err := a.database.GetConnectionByID(connectionID); err == nil {
		username = connection.Username
	}

	return SSHConnectResult{
		SessionID: sessionID,
		HomePath:  resolveRemoteHome(sftpClient, remoteOS, username),
	}, nil
}

// enableAgentForwarding attaches the local SSH agent to the client and requests forwarding on the shell session.
func (a *App) enableAgentForwarding(client *ssh.Client, session *ssh.Session) {
	if a.sshAgent == nil || a.sshAgent.Count() == 0 {
		return
	}
	if err := agent.ForwardToAgent(client, a.sshAgent.Agent()); err == nil {
		_ = agent.RequestAgentForwarding(session)
	}
}

// ApproveHostKey is called by the frontend in response to a host-key-verify event.
func (a *App) ApproveHostKey(channelKey string, approved bool) {
	a.approveHostKeyChannel(channelKey, approved)
}

func (a *App) SendInput(
	sessionID string,
	data string,
) {

	session, ok :=
		a.sessionManager.Get(sessionID)

	if !ok {
		return
	}

	_, _ = session.Stdin.Write(
		[]byte(data),
	)
}

func (a *App) ListSessions() []string {

	list :=
		a.sessionManager.List()

	result := []string{}

	for _, s := range list {
		result = append(result, s.ID)
	}

	return result
}

func (a *App) CloseSession(
	sessionID string,
) error {
	return a.closeSessionResources(
		sessionID,
	)
}

func (a *App) closeSessionResources(
	sessionID string,
) error {

	a.tunnelManager.CloseSession(
		sessionID,
		a.emitLog,
	)
	a.emitTunnelsChanged()

	return a.sessionManager.Remove(
		sessionID,
	)
}

func (a *App) ResizeTerminal(
	sessionID string,
	rows int,
	cols int,
) {

	session, ok :=
		a.sessionManager.Get(sessionID)

	if !ok {
		return
	}

	if session.Session == nil {
		if session.IsLocal && session.LocalTerminal != nil {
			_ = session.LocalTerminal.Resize(cols, rows)
		}
	} else {
		_ = session.Session.WindowChange(
			rows,
			cols,
		)
	}

	session.Rows = rows
	session.Cols = cols
}

func (a *App) openSSHSession(client *ssh.Client, username string) (SSHConnectResult, error) {
	emptyResult := SSHConnectResult{}

	sftpClient, err := sftp.NewClient(client)
	if err != nil {
		client.Close()
		return emptyResult, err
	}

	session, err := client.NewSession()
	if err != nil {
		sftpClient.Close()
		client.Close()
		return emptyResult, err
	}

	modes := ssh.TerminalModes{ssh.ECHO: 1}
	if err = session.RequestPty("xterm", 40, 120, modes); err != nil {
		session.Close()
		sftpClient.Close()
		client.Close()
		return emptyResult, err
	}

	stdin, err := session.StdinPipe()
	if err != nil {
		session.Close()
		sftpClient.Close()
		client.Close()
		return emptyResult, err
	}
	stdout, err := session.StdoutPipe()
	if err != nil {
		session.Close()
		sftpClient.Close()
		client.Close()
		return emptyResult, err
	}
	stderr, err := session.StderrPipe()
	if err != nil {
		session.Close()
		sftpClient.Close()
		client.Close()
		return emptyResult, err
	}

	sessionID := uuid.NewString()
	remoteOS, _ := osinfo.DetectRemoteOS(client)

	a.sessionManager.Add(&sessions.SSHSession{
		ID:        sessionID,
		Client:    client,
		Session:   session,
		SFTP:      sftpClient,
		RemoteOS:  remoteOS,
		Stdin:     stdin,
		Stdout:    stdout,
		Stderr:    stderr,
		Connected: true,
		Rows:      40,
		Cols:      120,
	})

	a.enableAgentForwarding(client, session)
	if err := session.Shell(); err != nil {
		_ = a.closeSessionResources(sessionID)
		return emptyResult, err
	}

	a.streamTerminalOutput(sessionID, stdout, func() {
		_ = a.closeSessionResources(sessionID)
		application.Get().Event.Emit(
			"session-disconnected",
			map[string]any{"sessionId": sessionID},
		)
	})
	a.streamTerminalOutput(sessionID, stderr, nil)

	return SSHConnectResult{
		SessionID: sessionID,
		HomePath:  resolveRemoteHome(sftpClient, remoteOS, username),
	}, nil
}

// QuickConnectSSH connects to an ad-hoc SSH host without requiring a saved connection entry.
func (a *App) QuickConnectSSH(host string, port int, username, password, keyID string) (SSHConnectResult, error) {
	emptyResult := SSHConnectResult{}
	host = strings.TrimSpace(host)
	if host == "" {
		return emptyResult, fmt.Errorf("host is required")
	}
	if port <= 0 || port > 65535 {
		port = 22
	}
	username = strings.TrimSpace(username)
	if username == "" {
		username = "root"
	}

	authType := "password"
	if strings.TrimSpace(keyID) != "" {
		authType = "private_key"
	}

	ctx, cancel := context.WithCancel(context.Background())
	attemptKey := fmt.Sprintf("quick:%s:%d:ssh", host, port)
	a.registerConnectAttempt(attemptKey, cancel)
	defer a.clearConnectAttempt(attemptKey)
	defer cancel()

	config, err := a.buildSSHConfig(ctx, username, authType, strings.TrimSpace(keyID), "", host, port, password, "")
	if err != nil {
		return emptyResult, err
	}

	client, err := dialSSHContext(ctx, fmt.Sprintf("%s:%d", host, port), config)
	if err != nil {
		return emptyResult, err
	}
	if ctx.Err() != nil {
		client.Close()
		return emptyResult, fmt.Errorf("connection canceled")
	}

	return a.openSSHSession(client, username)
}

func (a *App) persistDetectedOS(connectionID string, client *ssh.Client, remoteOS osinfo.OSType) {
	if connectionID == "" || client == nil {
		return
	}
	osTag := string(remoteOS)
	if remoteOS == osinfo.OSLinux {
		if dist, err := osinfo.DetectRemoteLinuxDistribution(client); err == nil {
			if id := strings.ToLower(strings.TrimSpace(dist.ID)); id != "" {
				osTag = id
			} else if dist.Family != "" && dist.Family != "unknown" {
				osTag = dist.Family
			}
		}
	}
	if osTag == "" || osTag == "unknown" {
		return
	}
	if err := a.database.UpdateConnectionOS(connectionID, osTag); err == nil {
		if wailsApp := application.Get(); wailsApp != nil {
			wailsApp.Event.Emit("connection-os-detected", map[string]any{
				"connectionId": connectionID,
				"detectedOs":   osTag,
			})
		}
	}
}

const (
	terminalReadBufferSize = 16 * 1024
	terminalFlushMaxBytes  = 32 * 1024
	terminalFlushMaxWait   = 12 * time.Millisecond
	terminalMaxRetainedCap = 256 * 1024
)

func (a *App) streamTerminalOutput(sessionID string, reader io.Reader, onEOF func()) {
	streamTerminalOutput(sessionID, reader, func(id, data string) {
		if wailsApp := application.Get(); wailsApp != nil {
			wailsApp.Event.Emit("terminal-output", map[string]any{
				"sessionId": id,
				"data":      data,
			})
		}
	}, onEOF)
}

// Coalesce bursty reads into ~12ms or 32KB batches to avoid flooding IPC,
// blocking with no active timers while the session is idle.
func streamTerminalOutput(sessionID string, reader io.Reader, emit func(sessionID, data string), onEOF func()) {
	if reader == nil {
		if onEOF != nil {
			onEOF()
		}
		return
	}

	var (
		mu     sync.Mutex
		buf    bytes.Buffer
		eof    bool
		wakeup = make(chan struct{}, 1)
	)

	signal := func() {
		select {
		case wakeup <- struct{}{}:
		default:
		}
	}

	go func() {
		readBuf := make([]byte, terminalReadBufferSize)
		for {
			n, err := reader.Read(readBuf)
			if n > 0 {
				mu.Lock()
				buf.Write(readBuf[:n])
				mu.Unlock()
				signal()
			}
			if err != nil {
				mu.Lock()
				eof = true
				mu.Unlock()
				signal()
				return
			}
		}
	}()

	go func() {
		var timer *time.Timer
		var timerC <-chan time.Time

		stopTimer := func() {
			if timer != nil {
				timer.Stop()
				timerC = nil
			}
		}

		flush := func() (chunk string, isEOF bool) {
			mu.Lock()
			if buf.Len() > 0 {
				chunk = buf.String()
				// Drop oversized buffers after bursts so peak heap memory is reclaimed.
				if buf.Cap() > terminalMaxRetainedCap {
					buf = bytes.Buffer{}
				} else {
					buf.Reset()
				}
			}
			isEOF = eof
			mu.Unlock()
			return chunk, isEOF
		}

		for {
			mu.Lock()
			bufLen := buf.Len()
			isEOF := eof
			mu.Unlock()

			if isEOF || bufLen >= terminalFlushMaxBytes {
				stopTimer()
				chunk, finalEOF := flush()
				if chunk != "" {
					emit(sessionID, chunk)
				}
				if finalEOF {
					if onEOF != nil {
						onEOF()
					}
					return
				}
				continue
			}

			if bufLen > 0 && timerC == nil {
				if timer == nil {
					timer = time.NewTimer(terminalFlushMaxWait)
				} else {
					timer.Reset(terminalFlushMaxWait)
				}
				timerC = timer.C
			}

			select {
			case <-wakeup:
			case <-timerC:
				timerC = nil
				chunk, finalEOF := flush()
				if chunk != "" {
					emit(sessionID, chunk)
				}
				if finalEOF {
					if onEOF != nil {
						onEOF()
					}
					return
				}
			}
		}
	}()
}
