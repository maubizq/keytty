package main

import "testing"

func TestSnippetsCRUDAndValidation(t *testing.T) {
	app := newTestApp(t)

	if _, err := app.CreateSnippet("", "ls -la", "Files"); err == nil {
		t.Fatal("expected empty snippet name to fail")
	}
	if _, err := app.CreateSnippet("Disk check", "   ", "System"); err == nil {
		t.Fatal("expected empty snippet command to fail")
	}

	created, err := app.CreateSnippet("  Disk usage ", " df -h ", " System ")
	if err != nil {
		t.Fatalf("CreateSnippet: %v", err)
	}
	if created.Name != "Disk usage" || created.Command != "df -h" || created.Category != "System" {
		t.Fatalf("unexpected trimmed snippet: %+v", created)
	}

	list, err := app.GetSnippets()
	if err != nil || len(list) != 1 || list[0].ID != created.ID {
		t.Fatalf("unexpected GetSnippets result: %+v, err=%v", list, err)
	}

	updated, err := app.UpdateSnippet(created.ID, "Disk & Inodes", "df -hi", "Ops")
	if err != nil {
		t.Fatalf("UpdateSnippet: %v", err)
	}
	if updated.Name != "Disk & Inodes" || updated.Command != "df -hi" || updated.Category != "Ops" {
		t.Fatalf("unexpected UpdateSnippet result: %+v", updated)
	}

	if err := app.DeleteSnippet(created.ID); err != nil {
		t.Fatalf("DeleteSnippet: %v", err)
	}
	listAfter, err := app.GetSnippets()
	if err != nil || len(listAfter) != 0 {
		t.Fatalf("expected 0 snippets after DeleteSnippet, got %+v (err=%v)", listAfter, err)
	}
}
