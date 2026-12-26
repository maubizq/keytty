//go:build !windows

package sshagent

import (
	"fmt"
	"net"
	"os"
	"path/filepath"
)

func defaultSocketPath() string {
	var baseDir string
	if runtimeDir := os.Getenv("XDG_RUNTIME_DIR"); runtimeDir != "" {
		baseDir = filepath.Join(runtimeDir, "keytty")
	} else if configDir, err := os.UserConfigDir(); err == nil && configDir != "" {
		baseDir = filepath.Join(configDir, "keytty", "agent")
	} else {
		baseDir = filepath.Join(os.TempDir(), fmt.Sprintf("keytty-agent-%d", os.Getuid()))
	}
	if err := os.MkdirAll(baseDir, 0o700); err == nil {
		_ = os.Chmod(baseDir, 0o700)
		return filepath.Join(baseDir, "agent.sock")
	}
	return filepath.Join(os.TempDir(), fmt.Sprintf("keytty-agent-%d.sock", os.Getuid()))
}

func (m *Manager) StartListener() error {
	return m.StartListenerAt(defaultSocketPath())
}

func (m *Manager) StartListenerAt(sockPath string) error {
	m.mu.Lock()
	if m.listener != nil {
		m.mu.Unlock()
		return nil
	}
	m.mu.Unlock()

	dir := filepath.Dir(sockPath)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		m.mu.Lock()
		m.listenErr = err.Error()
		m.mu.Unlock()
		return err
	}
	if dir != os.TempDir() {
		_ = os.Chmod(dir, 0o700)
	}

	_ = os.Remove(sockPath)
	ln, err := net.Listen("unix", sockPath)
	if err != nil {
		m.mu.Lock()
		m.listenErr = err.Error()
		m.mu.Unlock()
		return err
	}
	if err := os.Chmod(sockPath, 0o600); err != nil {
		_ = ln.Close()
		_ = os.Remove(sockPath)
		return err
	}

	m.mu.Lock()
	if m.listener != nil {
		m.mu.Unlock()
		_ = ln.Close()
		return nil
	}
	m.listener = ln
	m.address = sockPath
	m.listenErr = ""
	m.mu.Unlock()

	go m.acceptLoop(ln)
	m.emitChanged()
	return nil
}

func (m *Manager) StopListener() error {
	m.mu.Lock()
	ln := m.listener
	addr := m.address
	m.listener = nil
	m.address = ""
	m.mu.Unlock()

	var err error
	if ln != nil {
		err = ln.Close()
	}
	if addr != "" {
		_ = os.Remove(addr)
	}
	m.emitChanged()
	return err
}
