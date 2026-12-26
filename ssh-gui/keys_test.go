package main

import (
	"encoding/json"
	"strings"
	"testing"

	"ssh-gui/backend/models"
)

func TestSSHKeyVaultAndConnectionIntegration(t *testing.T) {
	app := newTestApp(t)
	if err := app.SetupMasterPassword("master-secret-123"); err != nil {
		t.Fatalf("SetupMasterPassword: %v", err)
	}

	genKey, err := app.GenerateSSHKey("prod-ed25519", "ed25519", "ops@keytty")
	if err != nil {
		t.Fatalf("GenerateSSHKey: %v", err)
	}
	if genKey.PrivateKey != "" {
		t.Fatal("returned SSHKey must not expose PrivateKey")
	}

	// Ensure PrivateKey is never included in JSON responses even if populated internally.
	rawFromDB, err := app.database.GetSSHKeyByID(genKey.ID)
	if err != nil {
		t.Fatalf("GetSSHKeyByID: %v", err)
	}
	if rawFromDB.PrivateKey == "" || strings.Contains(rawFromDB.PrivateKey, "OPENSSH PRIVATE KEY") {
		t.Fatal("stored PrivateKey must be encrypted at rest")
	}
	encodedJSON, err := json.Marshal(rawFromDB)
	if err != nil {
		t.Fatalf("json.Marshal: %v", err)
	}
	if strings.Contains(string(encodedJSON), rawFromDB.PrivateKey) {
		t.Fatal("PrivateKey leaked into JSON output")
	}

	signer, err := app.loadVaultSSHSigner(genKey.ID)
	if err != nil {
		t.Fatalf("loadVaultSSHSigner: %v", err)
	}
	if signer.PublicKey().Type() != "ssh-ed25519" {
		t.Fatalf("unexpected signer type: %s", signer.PublicKey().Type())
	}

	if err := app.RenameSSHKey(genKey.ID, "renamed-key"); err != nil {
		t.Fatalf("RenameSSHKey: %v", err)
	}
	keys, err := app.GetSSHKeys()
	if err != nil || len(keys) != 1 || keys[0].Name != "renamed-key" {
		t.Fatalf("unexpected GetSSHKeys result: %+v, err=%v", keys, err)
	}

	// Create a connection bound to this vault key.
	sshEnabled := true
	conn := models.Connection{
		Protocol:   "ssh",
		SSHEnabled: &sshEnabled,
		Name:       "bastion",
		Host:       "10.0.0.5",
		Port:       22,
		Username:   "ubuntu",
		AuthType:   "private_key",
		KeyID:      &genKey.ID,
	}
	if err := app.CreateConnection(conn); err != nil {
		t.Fatalf("CreateConnection with KeyID: %v", err)
	}

	conns, err := app.GetConnections()
	if err != nil || len(conns) != 1 || conns[0].KeyID == nil || *conns[0].KeyID != genKey.ID {
		t.Fatalf("expected persisted KeyID on connection, got %+v, err=%v", conns, err)
	}

	// Deleting key must nullify connections.key_id cleanly.
	if err := app.DeleteSSHKey(genKey.ID); err != nil {
		t.Fatalf("DeleteSSHKey: %v", err)
	}
	connsAfter, err := app.GetConnections()
	if err != nil || len(connsAfter) != 1 || connsAfter[0].KeyID != nil {
		t.Fatalf("expected KeyID to be cleared after DeleteSSHKey, got %+v, err=%v", connsAfter, err)
	}
}
