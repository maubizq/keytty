package main

import (
	"bytes"
	"io"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestStreamTerminalOutputCoalescesRapidWritesAndFlushesBeforeEOF(t *testing.T) {
	pr, pw := io.Pipe()

	var (
		mu     sync.Mutex
		chunks []string
		events []string
	)
	done := make(chan struct{})

	streamTerminalOutput("sess-1", pr, func(id, data string) {
		if id != "sess-1" {
			t.Errorf("unexpected session id %q", id)
		}
		mu.Lock()
		chunks = append(chunks, data)
		events = append(events, "emit")
		mu.Unlock()
	}, func() {
		mu.Lock()
		events = append(events, "eof")
		mu.Unlock()
		close(done)
	})

	var expected strings.Builder
	for i := 0; i < 20; i++ {
		line := "line-" + string(rune('a'+i)) + "\n"
		expected.WriteString(line)
		if _, err := pw.Write([]byte(line)); err != nil {
			t.Fatalf("pipe write: %v", err)
		}
	}
	_ = pw.Close()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for stream EOF")
	}

	mu.Lock()
	defer mu.Unlock()
	if got := strings.Join(chunks, ""); got != expected.String() {
		t.Fatalf("output mismatch: got %q, want %q", got, expected.String())
	}
	if len(chunks) >= 20 {
		t.Fatalf("expected rapid writes to coalesce, got %d emit calls", len(chunks))
	}
	if len(events) == 0 || events[len(events)-1] != "eof" {
		t.Fatalf("expected eof after all emits, got %v", events)
	}
}

func TestStreamTerminalOutputFlushesLargeWritePromptly(t *testing.T) {
	pr, pw := io.Pipe()

	flushed := make(chan string, 4)
	done := make(chan struct{})

	streamTerminalOutput("sess-2", pr, func(_, data string) {
		flushed <- data
	}, func() {
		close(done)
	})

	payload := bytes.Repeat([]byte("X"), terminalFlushMaxBytes+1024)
	go func() {
		_, _ = pw.Write(payload)
	}()

	var received strings.Builder
	deadline := time.After(2 * time.Second)
	for received.Len() < len(payload) {
		select {
		case chunk := <-flushed:
			received.WriteString(chunk)
		case <-deadline:
			t.Fatalf("timed out waiting for large write flush before EOF (got %d/%d bytes)", received.Len(), len(payload))
		}
	}

	if received.String() != string(payload) {
		t.Fatalf("large payload mismatch")
	}

	_ = pw.Close()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for EOF")
	}
}
