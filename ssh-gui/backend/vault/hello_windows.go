//go:build windows

package vault

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"
)

const winrtAwaitPreamble = `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`1" + `' })[0]
function Await($op, $t) {
  $m = $asTaskGeneric.MakeGenericMethod($t)
  $task = $m.Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  $task.Result
}
$null = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
`

// CheckWindowsHelloAvailability queries WinRT UserConsentVerifier for biometric or Hello readiness.
func CheckWindowsHelloAvailability(ctx context.Context) (bool, string) {
	script := winrtAwaitPreamble + `
$res = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])
Write-Output $res
`
	out, err := runHiddenPowerShell(ctx, script, "", true)
	if err != nil {
		return false, "Unavailable"
	}
	status := strings.TrimSpace(out)
	return status == "Available", status
}

// VerifyWindowsHello prompts the user via Windows Hello (face, fingerprint, or Hello PIN).
func VerifyWindowsHello(ctx context.Context, reason string) error {
	if reason == "" {
		reason = "Unlock keytty vault"
	}
	script := winrtAwaitPreamble + `
$res = Await ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($env:KEYTTY_HELLO_REASON)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])
Write-Output $res
`
	out, err := runHiddenPowerShell(ctx, script, reason, false)
	if err != nil {
		return fmt.Errorf("windows hello verification failed: %w", err)
	}

	result := strings.TrimSpace(out)
	switch result {
	case "Verified":
		return nil
	case "Canceled":
		return fmt.Errorf("Windows Hello verification was canceled")
	case "DeviceNotPresent", "NotConfiguredForUser", "DisabledByPolicy":
		return fmt.Errorf("Windows Hello is not available (%s)", result)
	case "DeviceBusy":
		return fmt.Errorf("Windows Hello device is busy")
	case "RetriesExhausted":
		return fmt.Errorf("Windows Hello retry limit reached")
	default:
		return fmt.Errorf("Windows Hello verification failed (%s)", result)
	}
}

func runHiddenPowerShell(ctx context.Context, script, reason string, nonInteractive bool) (string, error) {
	args := []string{"-NoProfile", "-STA"}
	if nonInteractive {
		args = append(args, "-NonInteractive")
	}
	args = append(args, "-WindowStyle", "Hidden", "-Command", script)
	cmd := exec.CommandContext(ctx, "powershell.exe", args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: 0x08000000, // CREATE_NO_WINDOW
	}
	if reason != "" {
		cmd.Env = append(os.Environ(), "KEYTTY_HELLO_REASON="+reason)
	}

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg != "" {
			return "", fmt.Errorf("%w: %s", err, msg)
		}
		return "", err
	}
	return stdout.String(), nil
}
