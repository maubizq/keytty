package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"golang.org/x/crypto/ssh"

	"ssh-gui/backend/models"
	"ssh-gui/backend/sshkeys"
	"ssh-gui/backend/vault"
)

// GetSSHKeys returns all stored SSH key metadata with private key material excluded.
func (a *App) GetSSHKeys() ([]models.SSHKey, error) {
	return a.database.GetSSHKeys()
}

// ImportSSHKeyFile opens a native file picker and imports an OpenSSH, PEM, or PuTTY .ppk key into the vault.
func (a *App) ImportSSHKeyFile(name, passphrase string) (*models.SSHKey, error) {
	filePath, err := application.Get().Dialog.OpenFileWithOptions(&application.OpenFileDialogOptions{
		Title: "Select SSH private key",
	}).PromptForSingleSelection()
	if err != nil || filePath == "" {
		return nil, fmt.Errorf("canceled")
	}
	return a.ImportSSHKeyFromPath(name, filePath, passphrase)
}

// ImportSSHKeyFromPath reads an SSH private key file from disk and stores it encrypted in the vault.
func (a *App) ImportSSHKeyFromPath(name, filePath, passphrase string) (*models.SSHKey, error) {
	resolved := expandUserPath(strings.TrimSpace(filePath))
	data, err := os.ReadFile(resolved)
	if err != nil {
		return nil, fmt.Errorf("cannot read key file %s: %w", resolved, err)
	}
	defer vault.ZeroBytes(data)

	if strings.TrimSpace(name) == "" {
		name = filepath.Base(resolved)
	}
	return a.saveParsedSSHKey(name, data, passphrase)
}

// ImportSSHKeyContent parses pasted OpenSSH, PEM, or PuTTY .ppk content and stores it encrypted in the vault.
func (a *App) ImportSSHKeyContent(name, content, passphrase string) (*models.SSHKey, error) {
	raw := []byte(content)
	defer vault.ZeroBytes(raw)
	return a.saveParsedSSHKey(name, raw, passphrase)
}

// GenerateSSHKey creates a new Ed25519 or RSA-4096 keypair and stores it encrypted in the vault.
func (a *App) GenerateSSHKey(name, keyType, comment string) (*models.SSHKey, error) {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return nil, fmt.Errorf("vault is locked")
	}

	parsed, err := sshkeys.GenerateKey(keyType, comment)
	if err != nil {
		return nil, err
	}
	defer vault.ZeroBytes(parsed.OpenSSHPEM)

	keyName := strings.TrimSpace(name)
	if keyName == "" {
		keyName = strings.TrimSpace(comment)
	}
	if keyName == "" {
		keyName = fmt.Sprintf("%s-%s", parsed.Algorithm, parsed.Fingerprint[7:15])
	}

	return a.persistVaultSSHKey(keyName, parsed, masterKey)
}

// RenameSSHKey updates the display label of a stored SSH key.
func (a *App) RenameSSHKey(id, name string) error {
	if a.getMasterKey() == nil {
		return fmt.Errorf("vault is locked")
	}
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return fmt.Errorf("key name cannot be empty")
	}
	return a.database.RenameSSHKey(id, trimmed)
}

// DeleteSSHKey removes a key from the vault, unloads it from the SSH agent, and clears connections referencing it.
func (a *App) DeleteSSHKey(id string) error {
	if a.getMasterKey() == nil {
		return fmt.Errorf("vault is locked")
	}
	if a.sshAgent != nil {
		_ = a.sshAgent.UnloadKey(id)
	}
	return a.database.DeleteSSHKey(id)
}

func (a *App) saveParsedSSHKey(name string, raw []byte, passphrase string) (*models.SSHKey, error) {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return nil, fmt.Errorf("vault is locked")
	}

	parsed, err := sshkeys.ParsePrivateKey(raw, passphrase)
	if err != nil {
		return nil, err
	}
	defer vault.ZeroBytes(parsed.OpenSSHPEM)

	keyName := strings.TrimSpace(name)
	if keyName == "" {
		keyName = strings.TrimSpace(parsed.Comment)
	}
	if keyName == "" {
		keyName = fmt.Sprintf("%s-%s", parsed.Algorithm, parsed.Fingerprint[7:15])
	}

	return a.persistVaultSSHKey(keyName, parsed, masterKey)
}

func (a *App) persistVaultSSHKey(name string, parsed *sshkeys.ParsedKey, masterKey []byte) (*models.SSHKey, error) {
	encryptedPEM, err := vault.EncryptField(masterKey, string(parsed.OpenSSHPEM))
	if err != nil {
		return nil, err
	}

	record := &models.SSHKey{
		Name:         name,
		Algorithm:    parsed.Algorithm,
		Fingerprint:  parsed.Fingerprint,
		PublicKey:    parsed.PublicKey,
		PrivateKey:   encryptedPEM,
		SourceFormat: parsed.SourceFormat,
	}
	if err := a.database.CreateSSHKey(record); err != nil {
		return nil, err
	}
	record.PrivateKey = ""
	return record, nil
}

func (a *App) loadVaultSSHSigner(keyID string) (ssh.Signer, error) {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return nil, fmt.Errorf("vault is locked")
	}
	record, err := a.database.GetSSHKeyByID(keyID)
	if err != nil {
		return nil, fmt.Errorf("vault SSH key not found: %w", err)
	}
	plainPEM, err := vault.DecryptField(masterKey, record.PrivateKey)
	if err != nil {
		return nil, fmt.Errorf("unable to decrypt SSH key: %w", err)
	}
	pemBytes := []byte(plainPEM)
	defer vault.ZeroBytes(pemBytes)

	signer, err := sshkeys.ParseSigner(pemBytes)
	if err != nil {
		return nil, fmt.Errorf("invalid stored SSH key: %w", err)
	}
	return signer, nil
}

// GetKnownHosts returns all trusted SSH host fingerprints stored in the local database.
func (a *App) GetKnownHosts() ([]models.KnownHost, error) {
	return a.database.GetKnownHosts()
}

// DeleteKnownHost removes a trusted SSH host fingerprint entry from the local database.
func (a *App) DeleteKnownHost(hostname string, port int) error {
	if strings.TrimSpace(hostname) == "" || port <= 0 {
		return fmt.Errorf("hostname and port are required")
	}
	return a.database.DeleteKnownHost(hostname, port)
}
