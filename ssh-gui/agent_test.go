package main

import (
	"testing"

	"ssh-gui/backend/sshkeys"
)

func TestSSHAgentVaultLifecycleAndLockWipe(t *testing.T) {
	app := newTestApp(t)
	if err := app.SetupMasterPassword("master-secret-123"); err != nil {
		t.Fatalf("SetupMasterPassword: %v", err)
	}

	key, err := app.GenerateSSHKey("agent-key", "ed25519", "agent@keytty")
	if err != nil {
		t.Fatalf("GenerateSSHKey: %v", err)
	}

	if err := app.LoadKeyToAgent(key.ID); err != nil {
		t.Fatalf("LoadKeyToAgent: %v", err)
	}

	status := app.GetAgentStatus()
	if status.LoadedCount != 1 || len(status.LoadedKeys) != 1 || status.LoadedKeys[0].KeyID != key.ID {
		t.Fatalf("expected 1 loaded key in agent, got %+v", status)
	}

	// Locking the vault must immediately wipe all keys from the agent keyring.
	app.LockVault()
	statusAfterLock := app.GetAgentStatus()
	if statusAfterLock.LoadedCount != 0 {
		t.Fatalf("expected agent keyring to be wiped on LockVault, got %d keys", statusAfterLock.LoadedCount)
	}

	if err := app.LoadKeyToAgent(key.ID); err == nil {
		t.Fatal("expected LoadKeyToAgent while vault is locked to fail")
	}

	if err := app.UnlockVault("master-secret-123"); err != nil {
		t.Fatalf("UnlockVault: %v", err)
	}
	if err := app.LoadKeyToAgent(key.ID); err != nil {
		t.Fatalf("LoadKeyToAgent after unlock: %v", err)
	}

	// Deleting a key from the vault must also unload it from the agent.
	if err := app.DeleteSSHKey(key.ID); err != nil {
		t.Fatalf("DeleteSSHKey: %v", err)
	}
	if got := app.GetAgentStatus().LoadedCount; got != 0 {
		t.Fatalf("expected 0 loaded keys after DeleteSSHKey, got %d", got)
	}

	// Verify PPK import can also be loaded into the agent.
	edKey, err := sshkeys.GenerateKey("ed25519", "ppk-check")
	if err != nil {
		t.Fatalf("sshkeys.GenerateKey: %v", err)
	}
	imported, err := app.ImportSSHKeyContent("imported-ed", string(edKey.OpenSSHPEM), "")
	if err != nil {
		t.Fatalf("ImportSSHKeyContent: %v", err)
	}
	if err := app.LoadKeyToAgent(imported.ID); err != nil {
		t.Fatalf("LoadKeyToAgent imported: %v", err)
	}
	if err := app.UnloadAllAgentKeys(); err != nil {
		t.Fatalf("UnloadAllAgentKeys: %v", err)
	}
	if got := app.GetAgentStatus().LoadedCount; got != 0 {
		t.Fatalf("expected 0 keys after UnloadAllAgentKeys, got %d", got)
	}
}
