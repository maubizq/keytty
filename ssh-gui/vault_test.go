package main

import (
	"path/filepath"
	"strings"
	"testing"

	"ssh-gui/backend/sessions"
	"ssh-gui/backend/sshagent"
	"ssh-gui/backend/storage"
	"ssh-gui/backend/transfers"
	"ssh-gui/backend/tunnels"
)

func newTestApp(t *testing.T) *App {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "test.db")
	db, err := storage.NewDatabase(dbPath)
	if err != nil {
		t.Fatalf("NewDatabase: %v", err)
	}
	t.Cleanup(func() { _ = db.DB.Close() })

	if err := db.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}

	return &App{
		sessionManager:  sessions.NewSessionManager(),
		transferManager: transfers.NewManager(),
		tunnelManager:   tunnels.NewManager(),
		sshAgent:        sshagent.NewManager(),
		database:        db,
	}
}

func TestVaultPINLifecycleAndLockout(t *testing.T) {
	app := newTestApp(t)

	if app.IsVaultSetup() {
		t.Fatal("expected vault to not be set up initially")
	}
	if err := app.SetupMasterPassword("master-secret-123"); err != nil {
		t.Fatalf("SetupMasterPassword: %v", err)
	}
	if app.IsVaultLocked() {
		t.Fatal("expected vault to be unlocked after setup")
	}

	if err := app.EnableVaultPIN("12"); err == nil {
		t.Fatal("expected short PIN to be rejected")
	}
	if err := app.EnableVaultPIN("12ab"); err == nil {
		t.Fatal("expected non-digit PIN to be rejected")
	}
	if err := app.EnableVaultPIN("258099"); err != nil {
		t.Fatalf("EnableVaultPIN: %v", err)
	}

	app.LockVault()
	if !app.IsVaultLocked() {
		t.Fatal("expected vault to be locked")
	}

	if err := app.UnlockVaultWithPIN("258099"); err != nil {
		t.Fatalf("UnlockVaultWithPIN valid: %v", err)
	}
	if app.IsVaultLocked() {
		t.Fatal("expected vault to unlock with valid PIN")
	}

	app.LockVault()

	// Trigger cooldown on 3rd failed attempt.
	for i := 1; i <= 3; i++ {
		err := app.UnlockVaultWithPIN("000000")
		if err == nil {
			t.Fatalf("attempt %d should fail", i)
		}
		if i == 3 && !strings.Contains(err.Error(), "wait 30s") {
			t.Fatalf("expected 30s cooldown on 3rd attempt, got: %v", err)
		}
	}

	// Simulate cooldown elapsed for attempts 4 and 5 so we can verify full lockout.
	_ = app.database.DeleteSetting(settingPinLockedUntil)
	if err := app.UnlockVaultWithPIN("000000"); err == nil || !strings.Contains(err.Error(), "wait 120s") {
		t.Fatalf("expected 120s cooldown on 4th attempt, got: %v", err)
	}

	_ = app.database.DeleteSetting(settingPinLockedUntil)
	if err := app.UnlockVaultWithPIN("000000"); err == nil || !strings.Contains(err.Error(), "locked out") {
		t.Fatalf("expected lockout on 5th attempt, got: %v", err)
	}

	if err := app.UnlockVaultWithPIN("258099"); err == nil || !strings.Contains(err.Error(), "locked out") {
		t.Fatalf("expected valid PIN to remain blocked during lockout, got: %v", err)
	}

	// Master password clears lockout and restores PIN access.
	if err := app.UnlockVault("master-secret-123"); err != nil {
		t.Fatalf("UnlockVault: %v", err)
	}
	app.LockVault()
	if err := app.UnlockVaultWithPIN("258099"); err != nil {
		t.Fatalf("UnlockVaultWithPIN after master unlock: %v", err)
	}

	if err := app.DisableVaultPIN(); err != nil {
		t.Fatalf("DisableVaultPIN: %v", err)
	}
	app.LockVault()
	if err := app.UnlockVaultWithPIN("258099"); err == nil {
		t.Fatal("expected PIN unlock to fail after DisableVaultPIN")
	}
}

func TestAutoLockMinutesValidationAndPersistence(t *testing.T) {
	app := newTestApp(t)
	if err := app.SetupMasterPassword("master-secret-123"); err != nil {
		t.Fatalf("SetupMasterPassword: %v", err)
	}

	if got := app.getAutoLockMinutes(); got != defaultAutoLockMinutes {
		t.Fatalf("expected default %d, got %d", defaultAutoLockMinutes, got)
	}
	if err := app.SetAutoLockMinutes(-1); err == nil {
		t.Fatal("expected negative auto-lock minutes to fail")
	}
	if err := app.SetAutoLockMinutes(1441); err == nil {
		t.Fatal("expected >1440 auto-lock minutes to fail")
	}
	if err := app.SetAutoLockMinutes(5); err != nil {
		t.Fatalf("SetAutoLockMinutes: %v", err)
	}
	if got := app.getAutoLockMinutes(); got != 5 {
		t.Fatalf("expected 5 minutes, got %d", got)
	}

	app.LockVault()
	if err := app.SetAutoLockMinutes(10); err == nil {
		t.Fatal("expected SetAutoLockMinutes while locked to fail")
	}
}

func TestOptionalVaultLockAutoUnlockAndToggle(t *testing.T) {
	app := newTestApp(t)

	unlocked, err := app.TryAutoUnlock()
	if err != nil {
		t.Fatalf("TryAutoUnlock fresh: %v", err)
	}
	if !unlocked {
		t.Fatal("expected fresh app without lock enabled to auto-unlock")
	}
	if app.IsVaultLocked() {
		t.Fatal("expected vault to be unlocked after TryAutoUnlock")
	}
	if app.GetSecurityStatus().LockEnabled {
		t.Fatal("expected LockEnabled=false on fresh auto-unlocked vault")
	}

	// Enabling lock without password must fail before any master password is set.
	if err := app.EnableVaultLock(""); err == nil {
		t.Fatal("expected EnableVaultLock without password to fail when none configured")
	}

	if err := app.EnableVaultLock("my-strong-pass"); err != nil {
		t.Fatalf("EnableVaultLock: %v", err)
	}
	status := app.GetSecurityStatus()
	if !status.LockEnabled || !status.HasMasterPassword {
		t.Fatalf("expected LockEnabled=true and HasMasterPassword=true, got %+v", status)
	}

	app.LockVault()
	if !app.IsVaultLocked() {
		t.Fatal("expected vault to be locked")
	}
	unlocked, err = app.TryAutoUnlock()
	if err != nil {
		t.Fatalf("TryAutoUnlock while locked: %v", err)
	}
	if unlocked {
		t.Fatal("expected TryAutoUnlock to return false when lock is enabled")
	}
	if err := app.UnlockVault("my-strong-pass"); err != nil {
		t.Fatalf("UnlockVault after EnableVaultLock: %v", err)
	}

	if err := app.DisableVaultLock(); err != nil {
		t.Fatalf("DisableVaultLock: %v", err)
	}
	if app.GetSecurityStatus().LockEnabled {
		t.Fatal("expected LockEnabled=false after DisableVaultLock")
	}

	app.LockVault()
	unlocked, err = app.TryAutoUnlock()
	if err != nil {
		t.Fatalf("TryAutoUnlock after DisableVaultLock: %v", err)
	}
	if !unlocked || app.IsVaultLocked() {
		t.Fatal("expected TryAutoUnlock to unlock after DisableVaultLock")
	}
}
