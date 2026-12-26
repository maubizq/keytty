package vault

import "testing"

func TestEncryptDecryptAndVaultTest(t *testing.T) {
	salt, err := GenerateSalt()
	if err != nil {
		t.Fatalf("GenerateSalt: %v", err)
	}
	if len(salt) != saltLen {
		t.Fatalf("expected salt len %d, got %d", saltLen, len(salt))
	}

	key := DeriveKey("correct-horse-battery", salt)
	wrongKey := DeriveKey("wrong-password", salt)

	sentinel, err := MakeVaultTest(key)
	if err != nil {
		t.Fatalf("MakeVaultTest: %v", err)
	}
	if !VerifyVaultTest(key, sentinel) {
		t.Fatal("VerifyVaultTest failed for matching key")
	}
	if VerifyVaultTest(wrongKey, sentinel) {
		t.Fatal("VerifyVaultTest succeeded for wrong key")
	}

	cipher, err := EncryptField(key, "super-secret-value")
	if err != nil {
		t.Fatalf("EncryptField: %v", err)
	}
	plain, err := DecryptField(key, cipher)
	if err != nil {
		t.Fatalf("DecryptField: %v", err)
	}
	if plain != "super-secret-value" {
		t.Fatalf("expected decrypted value, got %q", plain)
	}
	if _, err := DecryptField(wrongKey, cipher); err == nil {
		t.Fatal("expected DecryptField to fail with wrong key")
	}
}
