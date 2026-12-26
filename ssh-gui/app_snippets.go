package main

import (
	"fmt"
	"strings"

	"ssh-gui/backend/models"
)

func (a *App) GetSnippets() ([]models.Snippet, error) {
	return a.database.GetSnippets()
}

func (a *App) CreateSnippet(name, command, category string) (models.Snippet, error) {
	n := strings.TrimSpace(name)
	cmd := strings.TrimSpace(command)
	cat := strings.TrimSpace(category)
	if n == "" || cmd == "" {
		return models.Snippet{}, fmt.Errorf("snippet name and command are required")
	}
	snippet := models.Snippet{
		Name:     n,
		Command:  cmd,
		Category: cat,
	}
	if err := a.database.CreateSnippet(&snippet); err != nil {
		return models.Snippet{}, err
	}
	return snippet, nil
}

func (a *App) UpdateSnippet(id, name, command, category string) (models.Snippet, error) {
	n := strings.TrimSpace(name)
	cmd := strings.TrimSpace(command)
	cat := strings.TrimSpace(category)
	if id == "" || n == "" || cmd == "" {
		return models.Snippet{}, fmt.Errorf("snippet id, name, and command are required")
	}
	snippet := models.Snippet{
		ID:       id,
		Name:     n,
		Command:  cmd,
		Category: cat,
	}
	if err := a.database.UpdateSnippet(&snippet); err != nil {
		return models.Snippet{}, err
	}
	return snippet, nil
}

func (a *App) DeleteSnippet(id string) error {
	if id == "" {
		return fmt.Errorf("snippet id is required")
	}
	return a.database.DeleteSnippet(id)
}
