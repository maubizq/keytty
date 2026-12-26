//go:build !windows

package vault

import "errors"

func ProtectData(plaintext, entropy []byte) ([]byte, error) {
	return nil, errors.New("DPAPI is only supported on Windows")
}

func UnprotectData(ciphertext, entropy []byte) ([]byte, error) {
	return nil, errors.New("DPAPI is only supported on Windows")
}
