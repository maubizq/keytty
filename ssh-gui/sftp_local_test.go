package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLocalDirectoryCRUD(t *testing.T) {
	app := newTestApp(t)
	root := t.TempDir()

	if err := app.CreateLocalDirectory(root, "../escape"); err == nil {
		t.Fatal("expected path traversal directory name to fail")
	}
	if err := app.CreateLocalDirectory(root, "sub/dir"); err == nil {
		t.Fatal("expected slash in directory name to fail")
	}

	if err := app.CreateLocalDirectory(root, "projects"); err != nil {
		t.Fatalf("CreateLocalDirectory: %v", err)
	}
	sampleFile := filepath.Join(root, "notes.txt")
	if err := os.WriteFile(sampleFile, []byte("hello"), 0o600); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	listing, err := app.ListLocalDirectory(root)
	if err != nil {
		t.Fatalf("ListLocalDirectory: %v", err)
	}
	if len(listing.Items) != 2 {
		t.Fatalf("expected 2 entries, got %d", len(listing.Items))
	}
	if !listing.Items[0].IsDirectory || listing.Items[0].Name != "projects" {
		t.Fatalf("expected directory first ('projects'), got %+v", listing.Items[0])
	}
	if listing.Items[1].IsDirectory || listing.Items[1].Name != "notes.txt" {
		t.Fatalf("expected file second ('notes.txt'), got %+v", listing.Items[1])
	}

	if err := app.RenameLocalFile(sampleFile, "../bad.txt"); err == nil {
		t.Fatal("expected path traversal rename target to fail")
	}
	if err := app.RenameLocalFile(sampleFile, "readme.txt"); err != nil {
		t.Fatalf("RenameLocalFile: %v", err)
	}
	renamedPath := filepath.Join(root, "readme.txt")
	if _, err := os.Stat(renamedPath); err != nil {
		t.Fatalf("expected renamed file to exist: %v", err)
	}

	if err := app.DeleteLocalFile(renamedPath); err != nil {
		t.Fatalf("DeleteLocalFile: %v", err)
	}
	if _, err := os.Stat(renamedPath); !os.IsNotExist(err) {
		t.Fatalf("expected file to be deleted, stat err=%v", err)
	}
}
