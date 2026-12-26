package storage

import (
	"github.com/google/uuid"

	"ssh-gui/backend/models"
)

func (d *Database) CreateSnippet(snippet *models.Snippet) error {
	if snippet.ID == "" {
		snippet.ID = uuid.NewString()
	}
	_, err := d.DB.Exec(
		`INSERT INTO snippets(id, name, command, category) VALUES(?, ?, ?, ?)`,
		snippet.ID,
		snippet.Name,
		snippet.Command,
		snippet.Category,
	)
	return err
}

func (d *Database) GetSnippets() ([]models.Snippet, error) {
	rows, err := d.DB.Query(
		`SELECT id, name, command, COALESCE(category, '')
		 FROM snippets
		 ORDER BY category ASC, name ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	list := []models.Snippet{}
	for rows.Next() {
		var s models.Snippet
		if err := rows.Scan(&s.ID, &s.Name, &s.Command, &s.Category); err != nil {
			return nil, err
		}
		list = append(list, s)
	}
	return list, rows.Err()
}

func (d *Database) UpdateSnippet(snippet *models.Snippet) error {
	_, err := d.DB.Exec(
		`UPDATE snippets SET name = ?, command = ?, category = ? WHERE id = ?`,
		snippet.Name,
		snippet.Command,
		snippet.Category,
		snippet.ID,
	)
	return err
}

func (d *Database) DeleteSnippet(id string) error {
	_, err := d.DB.Exec(`DELETE FROM snippets WHERE id = ?`, id)
	return err
}
