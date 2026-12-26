//go:build windows

package vault

import (
	"bytes"
	"testing"
)

func TestDPAPIRoundTrip(t *testing.T) {
	secret := []byte("0123456789abcdef0123456789abcdef")
	entropy := []byte("keytty-dpapi-test")

	protected, err := ProtectData(secret, entropy)
	if err != nil {
		t.Fatalf("ProtectData: %v", err)
	}
	if bytes.Equal(protected, secret) {
		t.Fatal("protected payload should not equal plaintext")
	}

	unprotected, err := UnprotectData(protected, entropy)
	if err != nil {
		t.Fatalf("UnprotectData: %v", err)
	}
	if !bytes.Equal(unprotected, secret) {
		t.Fatal("unprotected payload did not match original secret")
	}

	if _, err := UnprotectData(protected, []byte("wrong-entropy")); err == nil {
		t.Fatal("expected UnprotectData with wrong entropy to fail")
	}
}
