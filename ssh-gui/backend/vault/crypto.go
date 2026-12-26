package vault

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"io"

	"golang.org/x/crypto/argon2"
)

const (
	argon2Memory      = 64 * 1024
	argon2Iterations  = 3
	argon2Parallelism = 4
	argon2KeyLen      = 32
	saltLen           = 16

	// Keep the historical sentinel string so existing local vaults remain decryptable.
	vaultTestPlaintext = "condui-vault-ok"
)

// GenerateSalt returns 16 cryptographically random bytes.
func GenerateSalt() ([]byte, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	return salt, nil
}

// DeriveKey derives a 32-byte AES key from password and salt using Argon2id.
func DeriveKey(password string, salt []byte) []byte {
	return argon2.IDKey(
		[]byte(password), salt,
		argon2Iterations, argon2Memory, argon2Parallelism, argon2KeyLen,
	)
}

// EncryptField encrypts plaintext with AES-256-GCM and returns "nonce_b64:ciphertext_b64".
func EncryptField(key []byte, plaintext string) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", err
	}
	ciphertext := gcm.Seal(nil, nonce, []byte(plaintext), nil)
	return base64.StdEncoding.EncodeToString(nonce) + ":" + base64.StdEncoding.EncodeToString(ciphertext), nil
}

// DecryptField decrypts a value produced by EncryptField.
func DecryptField(key []byte, encoded string) (string, error) {
	for i, c := range encoded {
		if c == ':' {
			nonce, err := base64.StdEncoding.DecodeString(encoded[:i])
			if err != nil {
				return "", fmt.Errorf("invalid nonce encoding: %w", err)
			}
			ciphertext, err := base64.StdEncoding.DecodeString(encoded[i+1:])
			if err != nil {
				return "", fmt.Errorf("invalid ciphertext encoding: %w", err)
			}
			block, err := aes.NewCipher(key)
			if err != nil {
				return "", err
			}
			gcm, err := cipher.NewGCM(block)
			if err != nil {
				return "", err
			}
			plaintext, err := gcm.Open(nil, nonce, ciphertext, nil)
			if err != nil {
				return "", errors.New("decryption failed: wrong password or corrupted data")
			}
			return string(plaintext), nil
		}
	}
	return "", errors.New("invalid encrypted field format")
}

// MakeVaultTest encrypts the sentinel string to verify vault password correctness.
func MakeVaultTest(key []byte) (string, error) {
	return EncryptField(key, vaultTestPlaintext)
}

// VerifyVaultTest checks whether key decrypts the stored vault sentinel.
func VerifyVaultTest(key []byte, testCipher string) bool {
	plaintext, err := DecryptField(key, testCipher)
	if err != nil {
		return false
	}
	return plaintext == vaultTestPlaintext
}

// ZeroBytes overwrites sensitive byte slices in memory before dropping references.
func ZeroBytes(b []byte) {
	for i := range b {
		b[i] = 0
	}
}
