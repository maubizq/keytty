//go:build windows

package sshagent

import (
	"fmt"

	"github.com/Microsoft/go-winio"
	"golang.org/x/sys/windows"
)

const (
	defaultWindowsPipe  = `\\.\pipe\openssh-ssh-agent`
	fallbackWindowsPipe = `\\.\pipe\keytty-ssh-agent`
)

// StartListener exposes the SSH agent on Windows OpenSSH's default pipe, falling back to keytty's pipe if occupied.
func (m *Manager) StartListener() error {
	if err := m.StartListenerAt(defaultWindowsPipe); err == nil {
		return nil
	} else {
		firstErr := err
		if err2 := m.StartListenerAt(fallbackWindowsPipe); err2 == nil {
			return nil
		} else {
			m.mu.Lock()
			m.listenErr = fmt.Sprintf("primary (%s): %v; fallback (%s): %v", defaultWindowsPipe, firstErr, fallbackWindowsPipe, err2)
			m.mu.Unlock()
			m.emitChanged()
			return err2
		}
	}
}

func (m *Manager) StartListenerAt(pipePath string) error {
	m.mu.Lock()
	if m.listener != nil {
		m.mu.Unlock()
		return nil
	}
	m.mu.Unlock()

	ln, err := winio.ListenPipe(pipePath, &winio.PipeConfig{
		SecurityDescriptor: currentUserPipeSDDL(),
		MessageMode:        false,
		InputBufferSize:    65536,
		OutputBufferSize:   65536,
	})
	if err != nil {
		m.mu.Lock()
		m.listenErr = err.Error()
		m.mu.Unlock()
		return err
	}

	m.mu.Lock()
	if m.listener != nil {
		m.mu.Unlock()
		_ = ln.Close()
		return nil
	}
	m.listener = ln
	m.address = pipePath
	m.listenErr = ""
	m.mu.Unlock()

	go m.acceptLoop(ln)
	m.emitChanged()
	return nil
}

func (m *Manager) StopListener() error {
	m.mu.Lock()
	ln := m.listener
	m.listener = nil
	m.address = ""
	m.mu.Unlock()

	var err error
	if ln != nil {
		err = ln.Close()
	}
	m.emitChanged()
	return err
}

func currentUserPipeSDDL() string {
	token, err := windows.OpenCurrentProcessToken()
	if err != nil {
		return "D:P(A;;GA;;;OW)"
	}
	defer token.Close()

	user, err := token.GetTokenUser()
	if err != nil || user.User.Sid == nil {
		return "D:P(A;;GA;;;OW)"
	}
	return fmt.Sprintf("D:P(A;;GA;;;%s)", user.User.Sid.String())
}
