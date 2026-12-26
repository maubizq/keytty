package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/pkg/sftp"

	"ssh-gui/backend/osinfo"
	"ssh-gui/backend/sessions"
	sftpservice "ssh-gui/backend/sftp"
)

type LocalFileItem struct {
	Name        string `json:"name"`
	Path        string `json:"path"`
	Size        int64  `json:"size"`
	IsDirectory bool   `json:"isDirectory"`
	ModTime     string `json:"modTime"`
}

type LocalDirectoryResult struct {
	Path   string          `json:"path"`
	Parent string          `json:"parent"`
	Drives []string        `json:"drives"`
	Items  []LocalFileItem `json:"items"`
}

func validateLocalEntryName(name string) (string, error) {
	clean := strings.TrimSpace(name)
	if clean == "" || clean == "." || clean == ".." {
		return "", fmt.Errorf("invalid name")
	}
	if strings.ContainsAny(clean, `/\`) {
		return "", fmt.Errorf("name cannot contain path separators")
	}
	return clean, nil
}

func listWindowsDrives() []string {
	if runtime.GOOS != "windows" {
		return nil
	}
	var drives []string
	for letter := 'A'; letter <= 'Z'; letter++ {
		drive := fmt.Sprintf("%c:\\", letter)
		if _, err := os.Stat(drive); err == nil {
			drives = append(drives, drive)
		}
	}
	return drives
}

// ListLocalDirectory reads entries in a local directory for the dual-pane SFTP workspace.
func (a *App) ListLocalDirectory(dir string) (LocalDirectoryResult, error) {
	target := strings.TrimSpace(dir)
	if target == "" {
		home, err := os.UserHomeDir()
		if err != nil || home == "" {
			home = "."
		}
		target = home
	}

	cleanTarget := filepath.Clean(target)
	if abs, err := filepath.Abs(cleanTarget); err == nil {
		cleanTarget = abs
	}

	entries, err := os.ReadDir(cleanTarget)
	if err != nil {
		return LocalDirectoryResult{}, err
	}

	items := make([]LocalFileItem, 0, len(entries))
	for _, entry := range entries {
		isDir := entry.IsDir()
		var size int64
		var modTime string
		if info, infoErr := entry.Info(); infoErr == nil {
			if !isDir {
				size = info.Size()
			}
			modTime = info.ModTime().UTC().Format(time.RFC3339)
		}
		items = append(items, LocalFileItem{
			Name:        entry.Name(),
			Path:        filepath.Join(cleanTarget, entry.Name()),
			Size:        size,
			IsDirectory: isDir,
			ModTime:     modTime,
		})
	}

	sort.Slice(items, func(i, j int) bool {
		if items[i].IsDirectory != items[j].IsDirectory {
			return items[i].IsDirectory
		}
		return strings.ToLower(items[i].Name) < strings.ToLower(items[j].Name)
	})

	parent := filepath.Dir(cleanTarget)
	if parent == cleanTarget {
		parent = ""
	}

	return LocalDirectoryResult{
		Path:   cleanTarget,
		Parent: parent,
		Drives: listWindowsDrives(),
		Items:  items,
	}, nil
}

// CreateLocalDirectory creates a subdirectory inside parentDir.
func (a *App) CreateLocalDirectory(parentDir, name string) error {
	cleanName, err := validateLocalEntryName(name)
	if err != nil {
		return err
	}
	return os.Mkdir(filepath.Join(filepath.Clean(parentDir), cleanName), 0o755)
}

// RenameLocalFile renames a file or directory within its current parent folder.
func (a *App) RenameLocalFile(oldPath, newName string) error {
	cleanName, err := validateLocalEntryName(newName)
	if err != nil {
		return err
	}
	cleanOld := filepath.Clean(oldPath)
	return os.Rename(cleanOld, filepath.Join(filepath.Dir(cleanOld), cleanName))
}

// DeleteLocalFile deletes a local file or directory recursively.
func (a *App) DeleteLocalFile(targetPath string) error {
	trimmed := strings.TrimSpace(targetPath)
	if trimmed == "" {
		return fmt.Errorf("cannot delete empty path")
	}
	cleanTarget := filepath.Clean(trimmed)
	if abs, err := filepath.Abs(cleanTarget); err == nil {
		cleanTarget = abs
	}
	if isProtectedLocalRoot(cleanTarget) {
		return fmt.Errorf("cannot delete protected root or system path")
	}
	if resolved, err := filepath.EvalSymlinks(cleanTarget); err == nil && isProtectedLocalRoot(resolved) {
		return fmt.Errorf("cannot delete protected root or system path")
	}
	return os.RemoveAll(cleanTarget)
}

func isProtectedLocalRoot(p string) bool {
	clean := filepath.Clean(p)
	vol := filepath.VolumeName(clean)
	if clean == "." || clean == string(filepath.Separator) || clean == vol+string(filepath.Separator) {
		return true
	}
	if runtime.GOOS == "windows" {
		lower := strings.ToLower(clean)
		for _, env := range []string{"SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"} {
			if val := os.Getenv(env); val != "" && lower == strings.ToLower(filepath.Clean(val)) {
				return true
			}
		}
		return false
	}
	switch clean {
	case "/bin", "/boot", "/dev", "/etc", "/home", "/lib", "/lib64", "/opt", "/proc", "/root", "/run", "/sbin", "/sys", "/usr", "/var":
		return true
	}
	return false
}

// ConnectSFTP opens an SFTP-only SSH connection without allocating a PTY shell.
func (a *App) ConnectSFTP(connectionID string) (SSHConnectResult, error) {
	emptyResult := SSHConnectResult{}

	ctx, cancel := context.WithCancel(context.Background())
	a.registerConnectAttempt(connectionID+":sftp", cancel)
	defer a.clearConnectAttempt(connectionID + ":sftp")
	defer cancel()

	client, err := a.createSSHClient(ctx, connectionID)
	if err != nil {
		return emptyResult, err
	}
	if ctx.Err() != nil {
		_ = client.Close()
		return emptyResult, fmt.Errorf("connection canceled")
	}

	sftpClient, err := sftp.NewClient(client)
	if err != nil {
		_ = client.Close()
		return emptyResult, err
	}

	sessionID := uuid.NewString()
	remoteOS, _ := osinfo.DetectRemoteOS(client)

	a.sessionManager.Add(&sessions.SSHSession{
		ID:        sessionID,
		Client:    client,
		SFTP:      sftpClient,
		RemoteOS:  remoteOS,
		Connected: true,
	})

	username := ""
	if connection, err := a.database.GetConnectionByID(connectionID); err == nil {
		username = connection.Username
	}

	return SSHConnectResult{
		SessionID: sessionID,
		HomePath:  resolveRemoteHome(sftpClient, remoteOS, username),
	}, nil
}

// DownloadRemoteFileToLocal downloads a remote file directly into localDirectory with transfer progress.
func (a *App) DownloadRemoteFileToLocal(sessionID, remotePath, localDirectory string) error {
	session, ok := a.sessionManager.Get(sessionID)
	if !ok {
		return fmt.Errorf("session not found")
	}
	if session.SFTP == nil {
		return fmt.Errorf("sftp client nil")
	}

	cleanDir := filepath.Clean(strings.TrimSpace(localDirectory))
	info, err := os.Stat(cleanDir)
	if err != nil || !info.IsDir() {
		return fmt.Errorf("invalid local target directory")
	}

	fileName := sftpservice.GetRemoteFileName(remotePath, session.RemoteOS)
	cleanName, err := validateLocalEntryName(fileName)
	if err != nil {
		return fmt.Errorf("invalid remote file name: %w", err)
	}
	destPath := filepath.Join(cleanDir, cleanName)

	return a.runFileTransfer(cleanName, "download", func(ctx context.Context, progress func(int64) io.Writer) error {
		return sftpservice.DownloadFile(ctx, session.SFTP, remotePath, destPath, progress)
	})
}
