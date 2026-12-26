package sshagent

import (
	"fmt"
	"net"
	"sort"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/agent"
)

type LoadedKeyInfo struct {
	KeyID       string `json:"keyId"`
	Name        string `json:"name"`
	Algorithm   string `json:"algorithm"`
	Fingerprint string `json:"fingerprint"`
	PublicKey   string `json:"publicKey"`
	LoadedAt    string `json:"loadedAt"`
}

type Status struct {
	Running     bool            `json:"running"`
	Address     string          `json:"address"`
	Error       string          `json:"error,omitempty"`
	LoadedCount int             `json:"loadedCount"`
	LoadedKeys  []LoadedKeyInfo `json:"loadedKeys"`
}

type loadedEntry struct {
	Info   LoadedKeyInfo
	PubKey ssh.PublicKey
}

type Manager struct {
	keyring agent.ExtendedAgent

	mu        sync.RWMutex
	loaded    map[string]loadedEntry
	listener  net.Listener
	address   string
	listenErr string
	onChange  func()
}

func NewManager() *Manager {
	return &Manager{
		keyring: agent.NewKeyring().(agent.ExtendedAgent),
		loaded:  make(map[string]loadedEntry),
	}
}

// SetOnChange registers a callback invoked after keys or listener state change.
func (m *Manager) SetOnChange(fn func()) {
	m.mu.Lock()
	m.onChange = fn
	m.mu.Unlock()
}

func (m *Manager) emitChanged() {
	m.mu.RLock()
	fn := m.onChange
	m.mu.RUnlock()
	if fn != nil {
		fn()
	}
}

func (m *Manager) Agent() agent.ExtendedAgent {
	return m.keyring
}

// LoadKey adds a raw private key into the in-memory keyring and tracks its metadata by keyID.
func (m *Manager) LoadKey(keyID, name string, rawPrivKey any) (LoadedKeyInfo, error) {
	if strings.TrimSpace(keyID) == "" {
		return LoadedKeyInfo{}, fmt.Errorf("keyID cannot be empty")
	}
	signer, err := ssh.NewSignerFromKey(rawPrivKey)
	if err != nil {
		return LoadedKeyInfo{}, fmt.Errorf("create signer: %w", err)
	}
	pubKey := signer.PublicKey()

	m.mu.Lock()
	if prev, exists := m.loaded[keyID]; exists {
		_ = m.keyring.Remove(prev.PubKey)
		delete(m.loaded, keyID)
	}
	if err := m.keyring.Add(agent.AddedKey{
		PrivateKey: rawPrivKey,
		Comment:    name,
	}); err != nil {
		m.mu.Unlock()
		return LoadedKeyInfo{}, fmt.Errorf("add key to agent: %w", err)
	}

	info := LoadedKeyInfo{
		KeyID:       keyID,
		Name:        name,
		Algorithm:   pubKey.Type(),
		Fingerprint: ssh.FingerprintSHA256(pubKey),
		PublicKey:   strings.TrimSpace(string(ssh.MarshalAuthorizedKey(pubKey))),
		LoadedAt:    time.Now().UTC().Format(time.RFC3339),
	}
	m.loaded[keyID] = loadedEntry{Info: info, PubKey: pubKey}
	m.mu.Unlock()

	m.emitChanged()
	return info, nil
}

// UnloadKey removes a single key from the in-memory keyring.
func (m *Manager) UnloadKey(keyID string) error {
	m.mu.Lock()
	entry, ok := m.loaded[keyID]
	if !ok {
		m.mu.Unlock()
		return nil
	}
	delete(m.loaded, keyID)
	err := m.keyring.Remove(entry.PubKey)
	m.mu.Unlock()

	m.emitChanged()
	return err
}

// RemoveAll wipes every key from the in-memory keyring (called on vault lock and shutdown).
func (m *Manager) RemoveAll() error {
	m.mu.Lock()
	m.loaded = make(map[string]loadedEntry)
	err := m.keyring.RemoveAll()
	m.mu.Unlock()

	m.emitChanged()
	return err
}

func (m *Manager) IsLoaded(keyID string) bool {
	m.mu.RLock()
	defer m.mu.RUnlock()
	_, ok := m.loaded[keyID]
	return ok
}

func (m *Manager) Count() int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return len(m.loaded)
}

func (m *Manager) ListLoaded() []LoadedKeyInfo {
	m.mu.RLock()
	defer m.mu.RUnlock()

	items := make([]LoadedKeyInfo, 0, len(m.loaded))
	for _, entry := range m.loaded {
		items = append(items, entry.Info)
	}
	sort.Slice(items, func(i, j int) bool {
		return items[i].Name < items[j].Name
	})
	return items
}

func (m *Manager) Signers() ([]ssh.Signer, error) {
	return m.keyring.Signers()
}

func (m *Manager) Status() Status {
	m.mu.RLock()
	running := m.listener != nil
	address := m.address
	listenErr := m.listenErr
	items := make([]LoadedKeyInfo, 0, len(m.loaded))
	for _, entry := range m.loaded {
		items = append(items, entry.Info)
	}
	m.mu.RUnlock()

	sort.Slice(items, func(i, j int) bool {
		return items[i].Name < items[j].Name
	})

	return Status{
		Running:     running,
		Address:     address,
		Error:       listenErr,
		LoadedCount: len(items),
		LoadedKeys:  items,
	}
}

func (m *Manager) acceptLoop(ln net.Listener) {
	for {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		go func(c net.Conn) {
			defer c.Close()
			_ = agent.ServeAgent(m.keyring, c)
		}(conn)
	}
}
