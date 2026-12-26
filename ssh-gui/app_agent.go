package main

import (
	"fmt"

	"golang.org/x/crypto/ssh"

	"ssh-gui/backend/sshagent"
	"ssh-gui/backend/vault"
)

// GetAgentStatus returns the active listener state and keys currently held in the SSH agent keyring.
func (a *App) GetAgentStatus() sshagent.Status {
	if a.sshAgent == nil {
		return sshagent.Status{}
	}
	return a.sshAgent.Status()
}

// LoadKeyToAgent decrypts a stored vault SSH key and loads it into the in-memory SSH agent.
func (a *App) LoadKeyToAgent(keyID string) error {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return fmt.Errorf("vault is locked")
	}
	record, err := a.database.GetSSHKeyByID(keyID)
	if err != nil {
		return fmt.Errorf("vault SSH key not found: %w", err)
	}
	plainPEM, err := vault.DecryptField(masterKey, record.PrivateKey)
	if err != nil {
		return fmt.Errorf("unable to decrypt SSH key: %w", err)
	}
	pemBytes := []byte(plainPEM)
	defer vault.ZeroBytes(pemBytes)

	rawPriv, err := ssh.ParseRawPrivateKey(pemBytes)
	if err != nil {
		return fmt.Errorf("parse SSH key: %w", err)
	}
	_, err = a.sshAgent.LoadKey(record.ID, record.Name, rawPriv)
	return err
}

// UnloadKeyFromAgent removes a single key from the in-memory SSH agent keyring.
func (a *App) UnloadKeyFromAgent(keyID string) error {
	if a.sshAgent == nil {
		return nil
	}
	return a.sshAgent.UnloadKey(keyID)
}

// UnloadAllAgentKeys wipes every key from the in-memory SSH agent keyring.
func (a *App) UnloadAllAgentKeys() error {
	if a.sshAgent == nil {
		return nil
	}
	return a.sshAgent.RemoveAll()
}

// StartSSHAgentListener starts the OS pipe/socket listener for external SSH tools.
func (a *App) StartSSHAgentListener() error {
	if a.sshAgent == nil {
		return fmt.Errorf("ssh agent not initialized")
	}
	return a.sshAgent.StartListener()
}

// StopSSHAgentListener stops the external OS pipe/socket listener.
func (a *App) StopSSHAgentListener() error {
	if a.sshAgent == nil {
		return nil
	}
	return a.sshAgent.StopListener()
}
