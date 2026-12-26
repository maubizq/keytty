package sshkeys

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"fmt"
	"math/big"
	"strings"
	"testing"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/ssh"
)

func TestGenerateAndParseRoundTrip(t *testing.T) {
	edKey, err := GenerateKey("ed25519", "alice@keytty")
	if err != nil {
		t.Fatalf("GenerateKey ed25519: %v", err)
	}
	if edKey.Algorithm != ssh.KeyAlgoED25519 {
		t.Fatalf("expected %s, got %s", ssh.KeyAlgoED25519, edKey.Algorithm)
	}
	if !strings.HasPrefix(edKey.Fingerprint, "SHA256:") {
		t.Fatalf("unexpected fingerprint: %s", edKey.Fingerprint)
	}

	parsed, err := ParsePrivateKey(edKey.OpenSSHPEM, "")
	if err != nil {
		t.Fatalf("ParsePrivateKey ed25519: %v", err)
	}
	if parsed.Fingerprint != edKey.Fingerprint {
		t.Fatalf("fingerprint mismatch: %s vs %s", parsed.Fingerprint, edKey.Fingerprint)
	}

	// Test encrypted OpenSSH PEM import.
	raw, err := ssh.ParseRawPrivateKey(edKey.OpenSSHPEM)
	if err != nil {
		t.Fatalf("ParseRawPrivateKey: %v", err)
	}
	encBlock, err := ssh.MarshalPrivateKeyWithPassphrase(raw, "enc-key", []byte("key-pass-123"))
	if err != nil {
		t.Fatalf("MarshalPrivateKeyWithPassphrase: %v", err)
	}
	encPEM := pem.EncodeToMemory(encBlock)

	if _, err := ParsePrivateKey(encPEM, ""); err == nil {
		t.Fatal("expected encrypted OpenSSH key without passphrase to fail")
	}
	parsedEnc, err := ParsePrivateKey(encPEM, "key-pass-123")
	if err != nil {
		t.Fatalf("ParsePrivateKey encrypted OpenSSH: %v", err)
	}
	if parsedEnc.Fingerprint != edKey.Fingerprint {
		t.Fatalf("encrypted OpenSSH fingerprint mismatch: %s vs %s", parsedEnc.Fingerprint, edKey.Fingerprint)
	}

	// Test RSA-4096 key generation as well.
	rsaKey, err := GenerateKey("rsa-4096", "rsa@keytty")
	if err != nil {
		t.Fatalf("GenerateKey rsa-4096: %v", err)
	}
	if rsaKey.Algorithm != ssh.KeyAlgoRSA {
		t.Fatalf("expected %s, got %s", ssh.KeyAlgoRSA, rsaKey.Algorithm)
	}
}

func buildTestPPK(t *testing.T, version int, algorithm, encryption, passphrase, comment string, pubBlob, privBlob []byte) []byte {
	t.Helper()

	paddedPriv := make([]byte, len(privBlob))
	copy(paddedPriv, privBlob)
	if encryption == "aes256-cbc" {
		rem := len(paddedPriv) % aes.BlockSize
		if rem != 0 {
			pad := make([]byte, aes.BlockSize-rem)
			paddedPriv = append(paddedPriv, pad...)
		}
	}

	var macPayload bytes.Buffer
	writeSSHString(&macPayload, []byte(algorithm))
	writeSSHString(&macPayload, []byte(encryption))
	writeSSHString(&macPayload, []byte(comment))
	writeSSHString(&macPayload, pubBlob)
	writeSSHString(&macPayload, paddedPriv)

	var sb strings.Builder
	fmt.Fprintf(&sb, "PuTTY-User-Key-File-%d: %s\r\n", version, algorithm)
	fmt.Fprintf(&sb, "Encryption: %s\r\n", encryption)
	fmt.Fprintf(&sb, "Comment: %s\r\n", comment)

	pubB64 := base64.StdEncoding.EncodeToString(pubBlob)
	fmt.Fprintf(&sb, "Public-Lines: 1\r\n%s\r\n", pubB64)

	var macHex string
	cipherPriv := make([]byte, len(paddedPriv))
	copy(cipherPriv, paddedPriv)

	if version == 2 {
		h := sha1.New()
		h.Write([]byte("putty-private-key-file-mac-key"))
		h.Write([]byte(passphrase))
		macKey := h.Sum(nil)
		hm := hmac.New(sha1.New, macKey)
		hm.Write(macPayload.Bytes())
		macHex = hex.EncodeToString(hm.Sum(nil))

		if encryption == "aes256-cbc" {
			aesKey := derivePPKv2AESKey(passphrase)
			block, err := aes.NewCipher(aesKey)
			if err != nil {
				t.Fatalf("aes.NewCipher: %v", err)
			}
			iv := make([]byte, aes.BlockSize)
			cipher.NewCBCEncrypter(block, iv).CryptBlocks(cipherPriv, cipherPriv)
		}
	} else {
		var macKey []byte
		if encryption == "aes256-cbc" {
			salt := []byte("0123456789abcdef")
			derived := argon2.IDKey([]byte(passphrase), salt, 2, 8192, 1, 80)
			aesKey := derived[:32]
			iv := derived[32:48]
			macKey = derived[48:80]

			fmt.Fprintf(&sb, "Key-Derivation: Argon2id\r\n")
			fmt.Fprintf(&sb, "Argon2-Memory: 8192\r\n")
			fmt.Fprintf(&sb, "Argon2-Passes: 2\r\n")
			fmt.Fprintf(&sb, "Argon2-Parallelism: 1\r\n")
			fmt.Fprintf(&sb, "Argon2-Salt: %s\r\n", hex.EncodeToString(salt))

			block, err := aes.NewCipher(aesKey)
			if err != nil {
				t.Fatalf("aes.NewCipher: %v", err)
			}
			cipher.NewCBCEncrypter(block, iv).CryptBlocks(cipherPriv, cipherPriv)
		} else {
			macKey = []byte{}
		}
		hm := hmac.New(sha256.New, macKey)
		hm.Write(macPayload.Bytes())
		macHex = hex.EncodeToString(hm.Sum(nil))
	}

	privB64 := base64.StdEncoding.EncodeToString(cipherPriv)
	fmt.Fprintf(&sb, "Private-Lines: 1\r\n%s\r\n", privB64)
	fmt.Fprintf(&sb, "Private-MAC: %s\r\n", macHex)
	return []byte(sb.String())
}

func TestPPKv2Andv3Parsing(t *testing.T) {
	pubEd, privEd, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("ed25519.GenerateKey: %v", err)
	}
	signerEd, err := ssh.NewSignerFromKey(privEd)
	if err != nil {
		t.Fatalf("ssh.NewSignerFromKey: %v", err)
	}
	expectedFP := ssh.FingerprintSHA256(signerEd.PublicKey())

	var pubBuf, privBuf bytes.Buffer
	writeSSHString(&pubBuf, []byte("ssh-ed25519"))
	writeSSHString(&pubBuf, pubEd)
	writeSSHString(&privBuf, privEd.Seed())

	// PPK v2 unencrypted
	ppk2None := buildTestPPK(t, 2, "ssh-ed25519", "none", "", "ed-v2-none", pubBuf.Bytes(), privBuf.Bytes())
	parsed, err := ParsePrivateKey(ppk2None, "")
	if err != nil {
		t.Fatalf("ParsePrivateKey ppk2 none: %v", err)
	}
	if parsed.Fingerprint != expectedFP || parsed.SourceFormat != SourcePPK {
		t.Fatalf("unexpected ppk2 none result: %+v", parsed)
	}

	// PPK v2 encrypted
	ppk2Enc := buildTestPPK(t, 2, "ssh-ed25519", "aes256-cbc", "ppk2-secret", "ed-v2-enc", pubBuf.Bytes(), privBuf.Bytes())
	if _, err := ParsePrivateKey(ppk2Enc, "wrong"); err == nil {
		t.Fatal("expected ppk2 wrong passphrase to fail")
	}
	parsed, err = ParsePrivateKey(ppk2Enc, "ppk2-secret")
	if err != nil || parsed.Fingerprint != expectedFP {
		t.Fatalf("ParsePrivateKey ppk2 enc: err=%v", err)
	}

	// PPK v3 unencrypted
	ppk3None := buildTestPPK(t, 3, "ssh-ed25519", "none", "", "ed-v3-none", pubBuf.Bytes(), privBuf.Bytes())
	parsed, err = ParsePrivateKey(ppk3None, "")
	if err != nil || parsed.Fingerprint != expectedFP {
		t.Fatalf("ParsePrivateKey ppk3 none: err=%v", err)
	}

	// PPK v3 encrypted (Argon2id + AES-256-CBC)
	ppk3Enc := buildTestPPK(t, 3, "ssh-ed25519", "aes256-cbc", "ppk3-secret", "ed-v3-enc", pubBuf.Bytes(), privBuf.Bytes())
	if _, err := ParsePrivateKey(ppk3Enc, "wrong"); err == nil {
		t.Fatal("expected ppk3 wrong passphrase to fail")
	}
	parsed, err = ParsePrivateKey(ppk3Enc, "ppk3-secret")
	if err != nil || parsed.Fingerprint != expectedFP {
		t.Fatalf("ParsePrivateKey ppk3 enc: err=%v", err)
	}

	// RSA PPK v3 test
	rsaPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("rsa.GenerateKey: %v", err)
	}
	rsaSigner, err := ssh.NewSignerFromKey(rsaPriv)
	if err != nil {
		t.Fatalf("ssh.NewSignerFromKey rsa: %v", err)
	}
	var rsaPub, rsaPrivBuf bytes.Buffer
	writeSSHString(&rsaPub, []byte("ssh-rsa"))
	writeSSHString(&rsaPub, big.NewInt(int64(rsaPriv.E)).Bytes())
	writeSSHString(&rsaPub, rsaPriv.N.Bytes())
	writeSSHString(&rsaPrivBuf, rsaPriv.D.Bytes())
	writeSSHString(&rsaPrivBuf, rsaPriv.Primes[0].Bytes())
	writeSSHString(&rsaPrivBuf, rsaPriv.Primes[1].Bytes())
	writeSSHString(&rsaPrivBuf, rsaPriv.Precomputed.Qinv.Bytes())

	ppkRSA := buildTestPPK(t, 3, "ssh-rsa", "aes256-cbc", "rsa-pass", "rsa-v3", rsaPub.Bytes(), rsaPrivBuf.Bytes())
	parsedRSA, err := ParsePrivateKey(ppkRSA, "rsa-pass")
	if err != nil {
		t.Fatalf("ParsePrivateKey ppk3 rsa: %v", err)
	}
	if parsedRSA.Fingerprint != ssh.FingerprintSHA256(rsaSigner.PublicKey()) {
		t.Fatalf("RSA fingerprint mismatch: %s", parsedRSA.Fingerprint)
	}
}
