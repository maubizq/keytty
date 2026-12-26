//go:build !windows

package vault

import (
	"context"
	"errors"
)

func CheckWindowsHelloAvailability(ctx context.Context) (bool, string) {
	return false, "Unsupported"
}

func VerifyWindowsHello(ctx context.Context, reason string) error {
	return errors.New("Windows Hello is only supported on Windows")
}
