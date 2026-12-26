package sshkeys

import (
	"bytes"
	"crypto"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"math/big"
	"strconv"
	"strings"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/ssh"
)

func isPPK(data []byte) bool {
	trimmed := strings.TrimLeft(string(data), " \t\r\n")
	return strings.HasPrefix(trimmed, "PuTTY-User-Key-File-")
}

type ppkDoc struct {
	version       int
	algorithm     string
	encryption    string
	comment       string
	keyDerivation string
	argonMemory   uint32
	argonPasses   uint32
	argonParallel uint32
	argonSalt     []byte
	publicBlob    []byte
	privateBlob   []byte
	privateMAC    []byte
}

func parsePPK(data []byte, passphrase string) (*ParsedKey, error) {
	doc, err := decodePPKDocument(data)
	if err != nil {
		return nil, err
	}

	plainPrivate, macKey, err := decryptAndVerifyPPK(doc, passphrase)
	if err != nil {
		return nil, err
	}
	defer zeroBytes(plainPrivate)
	defer zeroBytes(macKey)

	privKey, signer, err := reconstructPPKKey(doc.algorithm, doc.publicBlob, plainPrivate)
	if err != nil {
		return nil, err
	}

	block, err := ssh.MarshalPrivateKey(privKey, doc.comment)
	if err != nil {
		return nil, fmt.Errorf("marshal openssh key: %w", err)
	}

	pubKey := signer.PublicKey()
	return &ParsedKey{
		Algorithm:    pubKey.Type(),
		Fingerprint:  ssh.FingerprintSHA256(pubKey),
		PublicKey:    strings.TrimSpace(string(ssh.MarshalAuthorizedKey(pubKey))),
		Comment:      doc.comment,
		SourceFormat: SourcePPK,
		OpenSSHPEM:   pem.EncodeToMemory(block),
	}, nil
}

func decodePPKDocument(data []byte) (*ppkDoc, error) {
	normalized := strings.ReplaceAll(string(data), "\r\n", "\n")
	lines := strings.Split(normalized, "\n")
	if len(lines) < 5 {
		return nil, errors.New("invalid PPK file: too short")
	}

	doc := &ppkDoc{}
	headerParts := strings.SplitN(strings.TrimSpace(lines[0]), ":", 2)
	if len(headerParts) != 2 {
		return nil, errors.New("invalid PPK header")
	}
	switch headerParts[0] {
	case "PuTTY-User-Key-File-2":
		doc.version = 2
	case "PuTTY-User-Key-File-3":
		doc.version = 3
	default:
		return nil, fmt.Errorf("unsupported PPK version: %s", headerParts[0])
	}
	doc.algorithm = strings.TrimSpace(headerParts[1])

	idx := 1
	readBlockLines := func(count int) ([]byte, error) {
		if count < 0 || idx+count > len(lines) {
			return nil, errors.New("unexpected end of PPK key block")
		}
		var b64 strings.Builder
		for i := 0; i < count; i++ {
			b64.WriteString(strings.TrimSpace(lines[idx+i]))
		}
		idx += count
		return base64.StdEncoding.DecodeString(b64.String())
	}

	for idx < len(lines) {
		line := strings.TrimSpace(lines[idx])
		if line == "" {
			idx++
			continue
		}
		kv := strings.SplitN(line, ":", 2)
		if len(kv) != 2 {
			return nil, fmt.Errorf("malformed PPK line %d", idx+1)
		}
		key := kv[0]
		val := strings.TrimSpace(kv[1])
		idx++

		switch key {
		case "Encryption":
			doc.encryption = val
		case "Comment":
			doc.comment = val
		case "Key-Derivation":
			doc.keyDerivation = val
		case "Argon2-Memory":
			n, err := strconv.ParseUint(val, 10, 32)
			if err != nil {
				return nil, fmt.Errorf("invalid Argon2-Memory: %w", err)
			}
			doc.argonMemory = uint32(n)
		case "Argon2-Passes":
			n, err := strconv.ParseUint(val, 10, 32)
			if err != nil {
				return nil, fmt.Errorf("invalid Argon2-Passes: %w", err)
			}
			doc.argonPasses = uint32(n)
		case "Argon2-Parallelism":
			n, err := strconv.ParseUint(val, 10, 32)
			if err != nil {
				return nil, fmt.Errorf("invalid Argon2-Parallelism: %w", err)
			}
			doc.argonParallel = uint32(n)
		case "Argon2-Salt":
			salt, err := hex.DecodeString(val)
			if err != nil {
				return nil, fmt.Errorf("invalid Argon2-Salt: %w", err)
			}
			doc.argonSalt = salt
		case "Public-Lines":
			n, err := strconv.Atoi(val)
			if err != nil {
				return nil, fmt.Errorf("invalid Public-Lines: %w", err)
			}
			blob, err := readBlockLines(n)
			if err != nil {
				return nil, fmt.Errorf("decode public block: %w", err)
			}
			doc.publicBlob = blob
		case "Private-Lines":
			n, err := strconv.Atoi(val)
			if err != nil {
				return nil, fmt.Errorf("invalid Private-Lines: %w", err)
			}
			blob, err := readBlockLines(n)
			if err != nil {
				return nil, fmt.Errorf("decode private block: %w", err)
			}
			doc.privateBlob = blob
		case "Private-MAC":
			mac, err := hex.DecodeString(val)
			if err != nil {
				return nil, fmt.Errorf("invalid Private-MAC: %w", err)
			}
			doc.privateMAC = mac
		}
	}

	if len(doc.publicBlob) == 0 || len(doc.privateBlob) == 0 || len(doc.privateMAC) == 0 {
		return nil, errors.New("incomplete PPK file")
	}
	if doc.encryption != "none" && doc.encryption != "aes256-cbc" {
		return nil, fmt.Errorf("unsupported PPK encryption: %s", doc.encryption)
	}
	return doc, nil
}

func decryptAndVerifyPPK(doc *ppkDoc, passphrase string) ([]byte, []byte, error) {
	var aesKey, iv, macKey []byte

	switch doc.version {
	case 2:
		if doc.encryption == "aes256-cbc" {
			if passphrase == "" {
				return nil, nil, errors.New("PPK file is encrypted; passphrase required")
			}
			aesKey = derivePPKv2AESKey(passphrase)
			iv = make([]byte, aes.BlockSize)
		}
		h := sha1.New()
		h.Write([]byte("putty-private-key-file-mac-key"))
		h.Write([]byte(passphrase))
		macKey = h.Sum(nil)

	case 3:
		if doc.encryption == "aes256-cbc" {
			if passphrase == "" {
				return nil, nil, errors.New("PPK file is encrypted; passphrase required")
			}
			if doc.argonMemory == 0 || doc.argonPasses == 0 || doc.argonParallel == 0 {
				return nil, nil, errors.New("missing PPK v3 Argon2 parameters")
			}
			var derived []byte
			switch doc.keyDerivation {
			case "Argon2id":
				derived = argon2.IDKey([]byte(passphrase), doc.argonSalt, doc.argonPasses, doc.argonMemory, uint8(doc.argonParallel), 80)
			case "Argon2i":
				derived = argon2.Key([]byte(passphrase), doc.argonSalt, doc.argonPasses, doc.argonMemory, uint8(doc.argonParallel), 80)
			default:
				return nil, nil, fmt.Errorf("unsupported PPK v3 key derivation: %s", doc.keyDerivation)
			}
			aesKey = derived[:32]
			iv = derived[32:48]
			macKey = derived[48:80]
		} else {
			macKey = []byte{}
		}
	}

	plainPrivate := make([]byte, len(doc.privateBlob))
	copy(plainPrivate, doc.privateBlob)
	if doc.encryption == "aes256-cbc" {
		if len(plainPrivate)%aes.BlockSize != 0 {
			zeroBytes(aesKey)
			return nil, macKey, errors.New("invalid PPK encrypted block length")
		}
		block, err := aes.NewCipher(aesKey)
		zeroBytes(aesKey)
		if err != nil {
			return nil, macKey, err
		}
		cipher.NewCBCDecrypter(block, iv).CryptBlocks(plainPrivate, plainPrivate)
	}

	var macPayload bytes.Buffer
	writeSSHString(&macPayload, []byte(doc.algorithm))
	writeSSHString(&macPayload, []byte(doc.encryption))
	writeSSHString(&macPayload, []byte(doc.comment))
	writeSSHString(&macPayload, doc.publicBlob)
	writeSSHString(&macPayload, plainPrivate)

	var expectedMAC []byte
	if doc.version == 2 {
		hm := hmac.New(sha1.New, macKey)
		hm.Write(macPayload.Bytes())
		expectedMAC = hm.Sum(nil)
	} else {
		hm := hmac.New(sha256.New, macKey)
		hm.Write(macPayload.Bytes())
		expectedMAC = hm.Sum(nil)
	}

	if !hmac.Equal(expectedMAC, doc.privateMAC) {
		zeroBytes(plainPrivate)
		if doc.encryption == "aes256-cbc" {
			return nil, macKey, errors.New("PPK MAC mismatch: incorrect passphrase or corrupted key")
		}
		return nil, macKey, errors.New("PPK MAC mismatch: corrupted key file")
	}

	return plainPrivate, macKey, nil
}

func derivePPKv2AESKey(passphrase string) []byte {
	var seq [4]byte
	h0 := sha1.New()
	binary.BigEndian.PutUint32(seq[:], 0)
	h0.Write(seq[:])
	h0.Write([]byte(passphrase))

	h1 := sha1.New()
	binary.BigEndian.PutUint32(seq[:], 1)
	h1.Write(seq[:])
	h1.Write([]byte(passphrase))

	var buf [40]byte
	copy(buf[:20], h0.Sum(nil))
	copy(buf[20:], h1.Sum(nil))
	key := make([]byte, 32)
	copy(key, buf[:32])
	zeroBytes(buf[:])
	return key
}

func reconstructPPKKey(algorithm string, publicBlob, privateBlob []byte) (crypto.PrivateKey, ssh.Signer, error) {
	pubBuf := publicBlob
	privBuf := privateBlob

	pubAlgBytes, err := readSSHString(&pubBuf)
	if err != nil {
		return nil, nil, fmt.Errorf("read public algorithm: %w", err)
	}
	if string(pubAlgBytes) != algorithm {
		return nil, nil, fmt.Errorf("PPK algorithm mismatch: header %q vs blob %q", algorithm, string(pubAlgBytes))
	}

	var privKey crypto.PrivateKey
	switch algorithm {
	case "ssh-ed25519":
		pubBytes, err := readSSHString(&pubBuf)
		if err != nil || len(pubBytes) != ed25519.PublicKeySize {
			return nil, nil, errors.New("invalid Ed25519 public key in PPK")
		}
		seed, err := readSSHString(&privBuf)
		if err != nil || len(seed) != ed25519.SeedSize {
			return nil, nil, errors.New("invalid Ed25519 private seed in PPK")
		}
		edPriv := ed25519.NewKeyFromSeed(seed)
		if !bytes.Equal(edPriv.Public().(ed25519.PublicKey), pubBytes) {
			return nil, nil, errors.New("Ed25519 public and private keys do not match")
		}
		privKey = edPriv

	case "ssh-rsa":
		eBytes, err := readSSHString(&pubBuf)
		if err != nil {
			return nil, nil, errors.New("invalid RSA exponent in PPK")
		}
		nBytes, err := readSSHString(&pubBuf)
		if err != nil {
			return nil, nil, errors.New("invalid RSA modulus in PPK")
		}
		dBytes, err := readSSHString(&privBuf)
		if err != nil {
			return nil, nil, errors.New("invalid RSA private exponent in PPK")
		}
		pBytes, err := readSSHString(&privBuf)
		if err != nil {
			return nil, nil, errors.New("invalid RSA prime P in PPK")
		}
		qBytes, err := readSSHString(&privBuf)
		if err != nil {
			return nil, nil, errors.New("invalid RSA prime Q in PPK")
		}
		iqmpBytes, err := readSSHString(&privBuf)
		if err != nil {
			return nil, nil, errors.New("invalid RSA IQMP in PPK")
		}

		eVal := new(big.Int).SetBytes(eBytes)
		if !eVal.IsInt64() {
			return nil, nil, errors.New("RSA public exponent overflows int64")
		}
		rsaPriv := &rsa.PrivateKey{
			PublicKey: rsa.PublicKey{
				N: new(big.Int).SetBytes(nBytes),
				E: int(eVal.Int64()),
			},
			D:      new(big.Int).SetBytes(dBytes),
			Primes: []*big.Int{new(big.Int).SetBytes(pBytes), new(big.Int).SetBytes(qBytes)},
		}
		rsaPriv.Precomputed.Qinv = new(big.Int).SetBytes(iqmpBytes)
		rsaPriv.Precompute()
		if err := rsaPriv.Validate(); err != nil {
			return nil, nil, fmt.Errorf("invalid RSA key in PPK: %w", err)
		}
		privKey = rsaPriv

	case "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521":
		curveNameBytes, err := readSSHString(&pubBuf)
		if err != nil {
			return nil, nil, errors.New("invalid ECDSA curve name in PPK")
		}
		pointBytes, err := readSSHString(&pubBuf)
		if err != nil {
			return nil, nil, errors.New("invalid ECDSA public point in PPK")
		}
		dBytes, err := readSSHString(&privBuf)
		if err != nil {
			return nil, nil, errors.New("invalid ECDSA private scalar in PPK")
		}

		curve, ecdhCurve, err := ecdsaCurveByName(string(curveNameBytes))
		if err != nil {
			return nil, nil, err
		}
		coordLen := (curve.Params().BitSize + 7) / 8
		if len(pointBytes) != 1+2*coordLen || pointBytes[0] != 0x04 {
			return nil, nil, errors.New("invalid ECDSA uncompressed point")
		}

		paddedD := make([]byte, coordLen)
		if len(dBytes) > coordLen {
			// Strip optional SSH mpint leading zero byte if present.
			if len(dBytes) == coordLen+1 && dBytes[0] == 0 {
				copy(paddedD, dBytes[1:])
			} else {
				return nil, nil, errors.New("invalid ECDSA private scalar length")
			}
		} else {
			copy(paddedD[coordLen-len(dBytes):], dBytes)
		}
		defer zeroBytes(paddedD)

		ecdhPriv, err := ecdhCurve.NewPrivateKey(paddedD)
		if err != nil {
			return nil, nil, fmt.Errorf("invalid ECDSA private scalar: %w", err)
		}
		if !bytes.Equal(ecdhPriv.PublicKey().Bytes(), pointBytes) {
			return nil, nil, errors.New("ECDSA public and private keys do not match")
		}

		privKey = &ecdsa.PrivateKey{
			PublicKey: ecdsa.PublicKey{
				Curve: curve,
				X:     new(big.Int).SetBytes(pointBytes[1 : 1+coordLen]),
				Y:     new(big.Int).SetBytes(pointBytes[1+coordLen:]),
			},
			D: new(big.Int).SetBytes(paddedD),
		}

	default:
		return nil, nil, fmt.Errorf("unsupported PPK key algorithm: %s", algorithm)
	}

	signer, err := ssh.NewSignerFromKey(privKey)
	if err != nil {
		return nil, nil, fmt.Errorf("create SSH signer: %w", err)
	}
	return privKey, signer, nil
}

func ecdsaCurveByName(name string) (elliptic.Curve, ecdh.Curve, error) {
	switch name {
	case "nistp256":
		return elliptic.P256(), ecdh.P256(), nil
	case "nistp384":
		return elliptic.P384(), ecdh.P384(), nil
	case "nistp521":
		return elliptic.P521(), ecdh.P521(), nil
	default:
		return nil, nil, fmt.Errorf("unsupported ECDSA curve: %s", name)
	}
}

func writeSSHString(buf *bytes.Buffer, b []byte) {
	var lenBuf [4]byte
	binary.BigEndian.PutUint32(lenBuf[:], uint32(len(b)))
	buf.Write(lenBuf[:])
	buf.Write(b)
}

func readSSHString(buf *[]byte) ([]byte, error) {
	if len(*buf) < 4 {
		return nil, errors.New("truncated SSH length prefix")
	}
	n := int(binary.BigEndian.Uint32((*buf)[:4]))
	*buf = (*buf)[4:]
	if n < 0 || len(*buf) < n {
		return nil, errors.New("truncated SSH string payload")
	}
	out := (*buf)[:n]
	*buf = (*buf)[n:]
	return out, nil
}

func zeroBytes(b []byte) {
	for i := range b {
		b[i] = 0
	}
}
