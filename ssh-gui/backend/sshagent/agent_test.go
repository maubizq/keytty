package sshagent

import (
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/agent"
)

func TestManagerLoadUnloadAndRemoveAll(t *testing.T) {
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("ed25519.GenerateKey: %v", err)
	}

	mgr := NewManager()
	info, err := mgr.LoadKey("k1", "work-laptop", priv)
	if err != nil {
		t.Fatalf("LoadKey: %v", err)
	}
	if info.Algorithm != ssh.KeyAlgoED25519 || !mgr.IsLoaded("k1") || mgr.Count() != 1 {
		t.Fatalf("unexpected loaded state: %+v", info)
	}

	signers, err := mgr.Signers()
	if err != nil || len(signers) != 1 {
		t.Fatalf("expected 1 signer, got %d (err=%v)", len(signers), err)
	}

	if err := mgr.UnloadKey("k1"); err != nil {
		t.Fatalf("UnloadKey: %v", err)
	}
	if mgr.IsLoaded("k1") || mgr.Count() != 0 {
		t.Fatal("expected k1 to be unloaded")
	}

	if _, err := mgr.LoadKey("k2", "deploy", priv); err != nil {
		t.Fatalf("LoadKey k2: %v", err)
	}
	if err := mgr.RemoveAll(); err != nil {
		t.Fatalf("RemoveAll: %v", err)
	}
	if mgr.Count() != 0 {
		t.Fatalf("expected 0 keys after RemoveAll, got %d", mgr.Count())
	}
}

func TestListenerEndToEndAgentProtocol(t *testing.T) {
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatalf("ed25519.GenerateKey: %v", err)
	}

	mgr := NewManager()
	if _, err := mgr.LoadKey("k-pipe", "pipe-test", priv); err != nil {
		t.Fatalf("LoadKey: %v", err)
	}

	var addr string
	if runtime.GOOS == "windows" {
		addr = fmt.Sprintf(`\\.\pipe\keytty-test-%d`, time.Now().UnixNano())
	} else {
		addr = filepath.Join(os.TempDir(), fmt.Sprintf("keytty-test-%d.sock", time.Now().UnixNano()))
	}

	if err := mgr.StartListenerAt(addr); err != nil {
		t.Fatalf("StartListenerAt(%s): %v", addr, err)
	}
	defer func() { _ = mgr.StopListener() }()

	conn, err := dialAgentTestAddr(addr)
	if err != nil {
		t.Fatalf("dialAgentTestAddr: %v", err)
	}
	defer conn.Close()

	client := agent.NewClient(conn)
	keys, err := client.List()
	if err != nil {
		t.Fatalf("agent List: %v", err)
	}
	if len(keys) != 1 || keys[0].Comment != "pipe-test" {
		t.Fatalf("unexpected agent keys: %+v", keys)
	}

	sig, err := client.Sign(keys[0], []byte("challenge-payload"))
	if err != nil {
		t.Fatalf("agent Sign: %v", err)
	}
	pubKey, err := ssh.ParsePublicKey(keys[0].Blob)
	if err != nil {
		t.Fatalf("ParsePublicKey: %v", err)
	}
	if err := pubKey.Verify([]byte("challenge-payload"), sig); err != nil {
		t.Fatalf("signature verification failed: %v", err)
	}

	if err := mgr.RemoveAll(); err != nil {
		t.Fatalf("RemoveAll: %v", err)
	}
	keysAfter, err := client.List()
	if err != nil || len(keysAfter) != 0 {
		t.Fatalf("expected 0 keys after RemoveAll, got %d (err=%v)", len(keysAfter), err)
	}
}
