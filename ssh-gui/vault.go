package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"golang.org/x/crypto/ssh"

	"ssh-gui/backend/sshkeys"
	"ssh-gui/backend/vault"
)

const (
	settingMasterSalt           = "master_key_salt"
	settingVaultTest            = "vault_test"
	settingPinSalt              = "vault_pin_salt"
	settingPinWrappedKey        = "vault_pin_wrapped_key"
	settingPinFailures          = "vault_pin_failed_attempts"
	settingPinLockedUntil       = "vault_pin_locked_until"
	settingHelloWrappedKey      = "vault_winhello_wrapped_key"
	settingAutoLockMinutes      = "vault_auto_lock_minutes"
	settingLockEnabled          = "vault_lock_enabled"
	settingAutoUnlockWrappedKey = "vault_autounlock_wrapped_key"
	settingPasswordWrappedKey   = "vault_password_wrapped_key"

	defaultAutoLockMinutes = 15
	maxPinAttempts         = 5
)

var (
	winHelloEntropy   = []byte("keytty-winhello-v1")
	autoUnlockEntropy = []byte("keytty-autounlock-v1")
)

type SecurityStatus struct {
	VaultSetup            bool   `json:"vaultSetup"`
	VaultLocked           bool   `json:"vaultLocked"`
	LockEnabled           bool   `json:"lockEnabled"`
	HasMasterPassword     bool   `json:"hasMasterPassword"`
	PinEnabled            bool   `json:"pinEnabled"`
	PinLockedOut          bool   `json:"pinLockedOut"`
	PinCooldownSeconds    int64  `json:"pinCooldownSeconds"`
	WindowsHelloAvailable bool   `json:"windowsHelloAvailable"`
	WindowsHelloStatus    string `json:"windowsHelloStatus"`
	WindowsHelloEnabled   bool   `json:"windowsHelloEnabled"`
	AutoLockMinutes       int    `json:"autoLockMinutes"`
}

// IsVaultSetup returns true if a vault verification token or master salt exists.
func (a *App) IsVaultSetup() bool {
	testCipher, _ := a.database.GetSetting(settingVaultTest)
	if testCipher != "" {
		return true
	}
	salt, _ := a.database.GetSetting(settingMasterSalt)
	return salt != ""
}

func (a *App) hasMasterPassword() bool {
	salt, _ := a.database.GetSetting(settingMasterSalt)
	return salt != ""
}

func (a *App) isLockEnabled() bool {
	raw, _ := a.database.GetSetting(settingLockEnabled)
	if raw == "false" {
		return false
	}
	if raw == "true" {
		return true
	}
	return a.hasMasterPassword()
}

// IsVaultLocked returns true if the master key is not loaded in memory.
func (a *App) IsVaultLocked() bool {
	return a.getMasterKey() == nil
}

// GetSecurityStatus returns non-secret lock configuration and Windows Hello availability.
func (a *App) GetSecurityStatus() SecurityStatus {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()

	helloAvailable, helloStatus := vault.CheckWindowsHelloAvailability(ctx)
	failures, lockedUntil := a.pinFailureState()
	now := time.Now().Unix()
	var cooldown int64
	if lockedUntil > now {
		cooldown = lockedUntil - now
	}

	pinWrapped, _ := a.database.GetSetting(settingPinWrappedKey)
	helloWrapped, _ := a.database.GetSetting(settingHelloWrappedKey)

	return SecurityStatus{
		VaultSetup:            a.IsVaultSetup(),
		VaultLocked:           a.IsVaultLocked(),
		LockEnabled:           a.isLockEnabled(),
		HasMasterPassword:     a.hasMasterPassword(),
		PinEnabled:            pinWrapped != "",
		PinLockedOut:          failures >= maxPinAttempts,
		PinCooldownSeconds:    cooldown,
		WindowsHelloAvailable: helloAvailable,
		WindowsHelloStatus:    helloStatus,
		WindowsHelloEnabled:   helloWrapped != "",
		AutoLockMinutes:       a.getAutoLockMinutes(),
	}
}

// TryAutoUnlock initializes or silently unlocks the vault when optional locking is disabled.
func (a *App) TryAutoUnlock() (bool, error) {
	if !a.IsVaultLocked() {
		return true, nil
	}

	if !a.IsVaultSetup() {
		key := make([]byte, 32)
		if _, err := rand.Read(key); err != nil {
			return false, err
		}

		testCipher, err := vault.MakeVaultTest(key)
		if err != nil {
			vault.ZeroBytes(key)
			return false, err
		}

		blob, err := vault.ProtectData(key, autoUnlockEntropy)
		if err != nil {
			vault.ZeroBytes(key)
			return false, err
		}
		defer vault.ZeroBytes(blob)

		if err := a.database.SetSetting(settingVaultTest, testCipher); err != nil {
			vault.ZeroBytes(key)
			return false, err
		}
		if err := a.database.SetSetting(settingAutoUnlockWrappedKey, base64.StdEncoding.EncodeToString(blob)); err != nil {
			vault.ZeroBytes(key)
			return false, err
		}
		if err := a.database.SetSetting(settingLockEnabled, "false"); err != nil {
			vault.ZeroBytes(key)
			return false, err
		}

		a.setMasterKey(key)
		a.notifyTrayUpdate()
		return true, nil
	}

	if a.isLockEnabled() {
		return false, nil
	}

	wrappedB64, _ := a.database.GetSetting(settingAutoUnlockWrappedKey)
	if wrappedB64 == "" {
		return false, nil
	}
	blob, err := base64.StdEncoding.DecodeString(wrappedB64)
	if err != nil {
		return false, fmt.Errorf("invalid auto-unlock key data")
	}
	testCipher, _ := a.database.GetSetting(settingVaultTest)
	if testCipher == "" {
		return false, fmt.Errorf("vault verification data missing")
	}

	candidate, err := vault.UnprotectData(blob, autoUnlockEntropy)
	if err != nil {
		return false, fmt.Errorf("failed to unprotect vault key: %w", err)
	}
	if !vault.VerifyVaultTest(candidate, testCipher) {
		vault.ZeroBytes(candidate)
		return false, fmt.Errorf("stored auto-unlock key does not match this vault")
	}

	a.setMasterKey(candidate)
	a.notifyTrayUpdate()
	return true, nil
}

// DisableVaultLock stores the active master key under DPAPI so the app opens without a lock screen.
func (a *App) DisableVaultLock() error {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return fmt.Errorf("vault is locked")
	}

	blob, err := vault.ProtectData(masterKey, autoUnlockEntropy)
	if err != nil {
		return err
	}
	defer vault.ZeroBytes(blob)

	if err := a.database.SetSetting(settingAutoUnlockWrappedKey, base64.StdEncoding.EncodeToString(blob)); err != nil {
		return err
	}
	return a.database.SetSetting(settingLockEnabled, "false")
}

// EnableVaultLock requires authentication at startup and clears the DPAPI auto-unlock wrapper.
func (a *App) EnableVaultLock(password string) error {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return fmt.Errorf("vault is locked")
	}

	if password != "" {
		if len(password) < 8 {
			return fmt.Errorf("master password must be at least 8 characters")
		}
		salt, err := vault.GenerateSalt()
		if err != nil {
			return err
		}
		pwKey := vault.DeriveKey(password, salt)
		defer vault.ZeroBytes(pwKey)

		wrapped, err := vault.EncryptField(pwKey, base64.StdEncoding.EncodeToString(masterKey))
		if err != nil {
			return err
		}
		if err := a.database.SetSetting(settingMasterSalt, base64.StdEncoding.EncodeToString(salt)); err != nil {
			return err
		}
		if err := a.database.SetSetting(settingPasswordWrappedKey, wrapped); err != nil {
			return err
		}
	} else if !a.hasMasterPassword() {
		return fmt.Errorf("master password is required to enable vault lock")
	}

	_ = a.database.DeleteSetting(settingAutoUnlockWrappedKey)
	return a.database.SetSetting(settingLockEnabled, "true")
}

// SetupMasterPassword creates the local vault for the first time.
func (a *App) SetupMasterPassword(password string) error {
	if a.IsVaultSetup() {
		return fmt.Errorf("vault already set up")
	}
	if len(password) < 8 {
		return fmt.Errorf("master password must be at least 8 characters")
	}

	salt, err := vault.GenerateSalt()
	if err != nil {
		return err
	}

	key := vault.DeriveKey(password, salt)

	testCipher, err := vault.MakeVaultTest(key)
	if err != nil {
		vault.ZeroBytes(key)
		return err
	}

	saltB64 := base64.StdEncoding.EncodeToString(salt)
	if err := a.database.SetSetting(settingMasterSalt, saltB64); err != nil {
		vault.ZeroBytes(key)
		return err
	}
	if err := a.database.SetSetting(settingVaultTest, testCipher); err != nil {
		vault.ZeroBytes(key)
		return err
	}
	if err := a.database.SetSetting(settingLockEnabled, "true"); err != nil {
		vault.ZeroBytes(key)
		return err
	}

	a.setMasterKey(key)
	a.notifyTrayUpdate()
	return nil
}

// UnlockVault derives the master key from password, verifies it, and clears PIN lockouts.
func (a *App) UnlockVault(password string) error {
	saltB64, _ := a.database.GetSetting(settingMasterSalt)
	if saltB64 == "" {
		return fmt.Errorf("vault not set up")
	}
	salt, err := base64.StdEncoding.DecodeString(saltB64)
	if err != nil {
		return fmt.Errorf("invalid vault salt")
	}

	testCipher, _ := a.database.GetSetting(settingVaultTest)
	if testCipher == "" {
		return fmt.Errorf("vault verification data missing")
	}

	pwKey := vault.DeriveKey(password, salt)

	if pwWrapped, _ := a.database.GetSetting(settingPasswordWrappedKey); pwWrapped != "" {
		defer vault.ZeroBytes(pwKey)
		plainB64, err := vault.DecryptField(pwKey, pwWrapped)
		if err != nil {
			return fmt.Errorf("incorrect master password")
		}
		candidate, err := base64.StdEncoding.DecodeString(plainB64)
		if err != nil || !vault.VerifyVaultTest(candidate, testCipher) {
			vault.ZeroBytes(candidate)
			return fmt.Errorf("incorrect master password")
		}
		a.clearPinFailures()
		a.setMasterKey(candidate)
		a.notifyTrayUpdate()
		return nil
	}

	if !vault.VerifyVaultTest(pwKey, testCipher) {
		vault.ZeroBytes(pwKey)
		return fmt.Errorf("incorrect master password")
	}

	a.clearPinFailures()
	a.setMasterKey(pwKey)
	a.notifyTrayUpdate()
	return nil
}

// LockVault wipes the in-memory master key and agent keyring, then notifies the UI.
func (a *App) LockVault() {
	a.clearMasterKey()
	if a.sshAgent != nil {
		_ = a.sshAgent.RemoveAll()
	}
	a.notifyTrayUpdate()
	if wailsApp := application.Get(); wailsApp != nil {
		wailsApp.Event.Emit("vault-locked", nil)
	}
}

// EnableVaultPIN wraps the active master key under an Argon2id-derived PIN key.
func (a *App) EnableVaultPIN(pin string) error {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return fmt.Errorf("vault is locked")
	}
	if !isValidPIN(pin) {
		return fmt.Errorf("PIN must be 4 to 12 digits")
	}

	salt, err := vault.GenerateSalt()
	if err != nil {
		return err
	}
	pinKey := vault.DeriveKey(pin, salt)
	defer vault.ZeroBytes(pinKey)

	wrapped, err := vault.EncryptField(pinKey, base64.StdEncoding.EncodeToString(masterKey))
	if err != nil {
		return err
	}

	if err := a.database.SetSetting(settingPinSalt, base64.StdEncoding.EncodeToString(salt)); err != nil {
		return err
	}
	if err := a.database.SetSetting(settingPinWrappedKey, wrapped); err != nil {
		return err
	}
	a.clearPinFailures()
	return nil
}

// DisableVaultPIN removes the PIN-wrapped key and resets PIN attempt counters.
func (a *App) DisableVaultPIN() error {
	if a.getMasterKey() == nil {
		return fmt.Errorf("vault is locked")
	}
	for _, k := range []string{settingPinSalt, settingPinWrappedKey, settingPinFailures, settingPinLockedUntil} {
		if err := a.database.DeleteSetting(k); err != nil {
			return err
		}
	}
	return nil
}

// UnlockVaultWithPIN verifies a numeric PIN with progressive cooldown and lockout protection.
func (a *App) UnlockVaultWithPIN(pin string) error {
	a.pinMu.Lock()
	defer a.pinMu.Unlock()

	if pin == "" {
		return fmt.Errorf("PIN cannot be empty")
	}
	pinSaltB64, _ := a.database.GetSetting(settingPinSalt)
	pinWrapped, _ := a.database.GetSetting(settingPinWrappedKey)
	if pinSaltB64 == "" || pinWrapped == "" {
		return fmt.Errorf("PIN unlock is not enabled")
	}

	failures, lockedUntil := a.pinFailureState()
	if failures >= maxPinAttempts {
		return fmt.Errorf("PIN is locked out; unlock with your master password")
	}
	now := time.Now().Unix()
	if lockedUntil > now {
		return fmt.Errorf("too many PIN attempts; try again in %ds", lockedUntil-now)
	}

	salt, err := base64.StdEncoding.DecodeString(pinSaltB64)
	if err != nil {
		return fmt.Errorf("invalid PIN salt")
	}
	testCipher, _ := a.database.GetSetting(settingVaultTest)
	if testCipher == "" {
		return fmt.Errorf("vault verification data missing")
	}

	pinKey := vault.DeriveKey(pin, salt)
	defer vault.ZeroBytes(pinKey)

	plainB64, err := vault.DecryptField(pinKey, pinWrapped)
	if err != nil {
		return a.recordPinFailure(failures)
	}
	candidate, err := base64.StdEncoding.DecodeString(plainB64)
	if err != nil || !vault.VerifyVaultTest(candidate, testCipher) {
		vault.ZeroBytes(candidate)
		return a.recordPinFailure(failures)
	}

	a.clearPinFailures()
	a.setMasterKey(candidate)
	a.notifyTrayUpdate()
	return nil
}

// EnableWindowsHello verifies user presence via Windows Hello and stores a DPAPI-wrapped master key.
func (a *App) EnableWindowsHello() error {
	masterKey := a.getMasterKey()
	if masterKey == nil {
		return fmt.Errorf("vault is locked")
	}

	availCtx, availCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer availCancel()
	available, status := vault.CheckWindowsHelloAvailability(availCtx)
	if !available {
		return fmt.Errorf("Windows Hello is not available (%s)", status)
	}

	verifyCtx, verifyCancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer verifyCancel()
	if err := vault.VerifyWindowsHello(verifyCtx, "Enable Windows Hello unlock for keytty"); err != nil {
		return err
	}

	blob, err := vault.ProtectData(masterKey, winHelloEntropy)
	if err != nil {
		return err
	}
	defer vault.ZeroBytes(blob)

	return a.database.SetSetting(settingHelloWrappedKey, base64.StdEncoding.EncodeToString(blob))
}

// DisableWindowsHello deletes the DPAPI-wrapped Windows Hello unlock key.
func (a *App) DisableWindowsHello() error {
	if a.getMasterKey() == nil {
		return fmt.Errorf("vault is locked")
	}
	return a.database.DeleteSetting(settingHelloWrappedKey)
}

// UnlockVaultWithWindowsHello prompts Windows Hello and unseals the DPAPI-protected master key.
func (a *App) UnlockVaultWithWindowsHello() error {
	helloB64, _ := a.database.GetSetting(settingHelloWrappedKey)
	if helloB64 == "" {
		return fmt.Errorf("Windows Hello unlock is not enabled")
	}
	blob, err := base64.StdEncoding.DecodeString(helloB64)
	if err != nil {
		return fmt.Errorf("invalid Windows Hello key data")
	}
	testCipher, _ := a.database.GetSetting(settingVaultTest)
	if testCipher == "" {
		return fmt.Errorf("vault verification data missing")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	if err := vault.VerifyWindowsHello(ctx, "Unlock keytty vault"); err != nil {
		return err
	}

	candidate, err := vault.UnprotectData(blob, winHelloEntropy)
	if err != nil {
		return fmt.Errorf("failed to unprotect Windows Hello key: %w", err)
	}
	if !vault.VerifyVaultTest(candidate, testCipher) {
		vault.ZeroBytes(candidate)
		return fmt.Errorf("stored Windows Hello key does not match this vault")
	}

	a.setMasterKey(candidate)
	a.notifyTrayUpdate()
	return nil
}

// SetAutoLockMinutes configures idle/sleep auto-lock timeout (0 disables auto-lock).
func (a *App) SetAutoLockMinutes(minutes int) error {
	if a.getMasterKey() == nil {
		return fmt.Errorf("vault is locked")
	}
	if minutes < 0 || minutes > 1440 {
		return fmt.Errorf("auto-lock timeout must be between 0 and 1440 minutes")
	}
	return a.database.SetSetting(settingAutoLockMinutes, strconv.Itoa(minutes))
}

func (a *App) getAutoLockMinutes() int {
	raw, _ := a.database.GetSetting(settingAutoLockMinutes)
	if raw == "" {
		return defaultAutoLockMinutes
	}
	v, err := strconv.Atoi(raw)
	if err != nil || v < 0 || v > 1440 {
		return defaultAutoLockMinutes
	}
	return v
}

func (a *App) pinFailureState() (int, int64) {
	failRaw, _ := a.database.GetSetting(settingPinFailures)
	untilRaw, _ := a.database.GetSetting(settingPinLockedUntil)
	failures, _ := strconv.Atoi(failRaw)
	lockedUntil, _ := strconv.ParseInt(untilRaw, 10, 64)
	return failures, lockedUntil
}

func (a *App) clearPinFailures() {
	_ = a.database.DeleteSetting(settingPinFailures)
	_ = a.database.DeleteSetting(settingPinLockedUntil)
}

func (a *App) recordPinFailure(prev int) error {
	next := prev + 1
	_ = a.database.SetSetting(settingPinFailures, strconv.Itoa(next))

	if next >= maxPinAttempts {
		_ = a.database.DeleteSetting(settingPinLockedUntil)
		return fmt.Errorf("incorrect PIN; PIN is now locked out — unlock with your master password")
	}

	var cooldownSec int64
	switch next {
	case 3:
		cooldownSec = 30
	case 4:
		cooldownSec = 120
	}
	if cooldownSec > 0 {
		_ = a.database.SetSetting(settingPinLockedUntil, strconv.FormatInt(time.Now().Unix()+cooldownSec, 10))
		return fmt.Errorf("incorrect PIN; wait %ds before trying again (%d attempts left)", cooldownSec, maxPinAttempts-next)
	}
	return fmt.Errorf("incorrect PIN (%d attempts left)", maxPinAttempts-next)
}

func isValidPIN(pin string) bool {
	if len(pin) < 4 || len(pin) > 12 {
		return false
	}
	for i := 0; i < len(pin); i++ {
		if pin[i] < '0' || pin[i] > '9' {
			return false
		}
	}
	return true
}

// connCipherPrefix distinguishes encrypted secrets from plaintext values that happen to contain ":".
const connCipherPrefix = "enc:"

// aesGCMNonceSize matches the 12-byte nonce produced by vault.EncryptField for legacy unprefixed rows.
const aesGCMNonceSize = 12

func looksLikeEncryptedField(s string) bool {
	idx := strings.IndexByte(s, ':')
	if idx < 0 {
		return false
	}
	nonce, err := base64.StdEncoding.DecodeString(s[:idx])
	if err != nil || len(nonce) != aesGCMNonceSize {
		return false
	}
	if _, err := base64.StdEncoding.DecodeString(s[idx+1:]); err != nil {
		return false
	}
	return true
}

func isConnectionEncrypted(s string) bool {
	return strings.HasPrefix(s, connCipherPrefix) || looksLikeEncryptedField(s)
}

func encryptConnectionPassword(plaintext string, key []byte) (string, error) {
	if plaintext == "" {
		return "", nil
	}
	enc, err := vault.EncryptField(key, plaintext)
	if err != nil {
		return "", err
	}
	return connCipherPrefix + enc, nil
}

func decryptConnectionPassword(ciphertext string, key []byte) (string, error) {
	if ciphertext == "" {
		return "", nil
	}
	if strings.HasPrefix(ciphertext, connCipherPrefix) {
		return vault.DecryptField(key, strings.TrimPrefix(ciphertext, connCipherPrefix))
	}
	if looksLikeEncryptedField(ciphertext) {
		return vault.DecryptField(key, ciphertext)
	}
	return ciphertext, nil
}

// expandUserPath expands a leading "~" or "~/" to the current user's home
// directory, since Go's os package does not do this the way a shell would.
func expandUserPath(path string) string {
	if path != "~" && !strings.HasPrefix(path, "~/") && !strings.HasPrefix(path, `~\`) {
		return path
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return path
	}
	if path == "~" {
		return home
	}
	return filepath.Join(home, path[2:])
}

// loadPrivateKey reads and parses an OpenSSH, PEM, or PuTTY .ppk private key from disk.
func loadPrivateKey(path, passphrase string) (ssh.Signer, error) {
	path = expandUserPath(path)
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("cannot read private key %s: %w", path, err)
	}
	defer vault.ZeroBytes(data)

	parsed, err := sshkeys.ParsePrivateKey(data, passphrase)
	if err != nil {
		return nil, fmt.Errorf("cannot parse private key %s: %w", path, err)
	}
	defer vault.ZeroBytes(parsed.OpenSSHPEM)

	return sshkeys.ParseSigner(parsed.OpenSSHPEM)
}
