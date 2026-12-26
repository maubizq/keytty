package sshkeys

import (
	"crypto"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/rsa"
	"encoding/pem"
	"errors"
	"fmt"
	"strings"

	"golang.org/x/crypto/ssh"
)

// ParsePrivateKey parses OpenSSH/PEM or PuTTY .ppk (v2/v3) private keys and normalizes them to unencrypted OpenSSH PEM.
func ParsePrivateKey(data []byte, passphrase string) (*ParsedKey, error) {
	cleaned := strings.TrimPrefix(string(data), "\xef\xbb\xbf")
	cleaned = strings.ReplaceAll(cleaned, "\r\n", "\n")
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" {
		return nil, errors.New("private key content is empty")
	}
	data = []byte(cleaned + "\n")
	if isPPK(data) {
		return parsePPK(data, passphrase)
	}

	var (
		rawKey any
		err    error
	)
	if passphrase != "" {
		rawKey, err = ssh.ParseRawPrivateKeyWithPassphrase(data, []byte(passphrase))
		if err != nil {
			if unencKey, unencErr := ssh.ParseRawPrivateKey(data); unencErr == nil {
				rawKey, err = unencKey, nil
			}
		}
	} else {
		rawKey, err = ssh.ParseRawPrivateKey(data)
	}
	if err != nil {
		if strings.Contains(err.Error(), "passphrase") || strings.Contains(err.Error(), "encrypted") {
			return nil, errors.New("private key is encrypted; passphrase required or incorrect")
		}
		return nil, fmt.Errorf("parse private key: %w", err)
	}

	privKey, ok := rawKey.(crypto.PrivateKey)
	if !ok {
		return nil, errors.New("unsupported private key type")
	}
	signer, err := ssh.NewSignerFromKey(privKey)
	if err != nil {
		return nil, fmt.Errorf("create SSH signer: %w", err)
	}

	comment := extractOpenSSHComment(data)
	block, err := ssh.MarshalPrivateKey(privKey, comment)
	if err != nil {
		return nil, fmt.Errorf("normalize private key: %w", err)
	}

	pubKey := signer.PublicKey()
	return &ParsedKey{
		Algorithm:    pubKey.Type(),
		Fingerprint:  ssh.FingerprintSHA256(pubKey),
		PublicKey:    strings.TrimSpace(string(ssh.MarshalAuthorizedKey(pubKey))),
		Comment:      comment,
		SourceFormat: SourceOpenSSH,
		OpenSSHPEM:   pem.EncodeToMemory(block),
	}, nil
}

// GenerateKey generates a new Ed25519 or RSA-4096 SSH keypair normalized as OpenSSH PEM.
func GenerateKey(keyType, comment string) (*ParsedKey, error) {
	var privKey crypto.PrivateKey
	switch strings.ToLower(strings.TrimSpace(keyType)) {
	case "", "ed25519":
		_, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			return nil, err
		}
		privKey = priv
	case "rsa", "rsa-4096":
		priv, err := rsa.GenerateKey(rand.Reader, 4096)
		if err != nil {
			return nil, err
		}
		privKey = priv
	default:
		return nil, fmt.Errorf("unsupported key type %q (supported: ed25519, rsa-4096)", keyType)
	}

	signer, err := ssh.NewSignerFromKey(privKey)
	if err != nil {
		return nil, err
	}
	block, err := ssh.MarshalPrivateKey(privKey, strings.TrimSpace(comment))
	if err != nil {
		return nil, err
	}

	pubKey := signer.PublicKey()
	return &ParsedKey{
		Algorithm:    pubKey.Type(),
		Fingerprint:  ssh.FingerprintSHA256(pubKey),
		PublicKey:    strings.TrimSpace(string(ssh.MarshalAuthorizedKey(pubKey))),
		Comment:      strings.TrimSpace(comment),
		SourceFormat: SourceGenerated,
		OpenSSHPEM:   pem.EncodeToMemory(block),
	}, nil
}

// ParseSigner parses an OpenSSH PEM private key stored in the vault into an ssh.Signer.
func ParseSigner(pemData []byte) (ssh.Signer, error) {
	return ssh.ParsePrivateKey(pemData)
}

func bytesTrimSpace(b []byte) []byte {
	return []byte(strings.TrimSpace(string(b)))
}

func extractOpenSSHComment(data []byte) string {
	// Public key parsing on normalized OpenSSH keys does not carry comments in ssh.MarshalAuthorizedKey;
	// preserve nothing sensitive if unknown.
	_ = data
	return ""
}
