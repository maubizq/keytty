package storage

import (
	"github.com/google/uuid"

	"ssh-gui/backend/models"
)

func (d *Database) CreateSSHKey(key *models.SSHKey) error {
	if key.ID == "" {
		key.ID = uuid.NewString()
	}
	_, err := d.DB.Exec(
		`INSERT INTO ssh_keys(id, name, algorithm, fingerprint, public_key, private_key, source_format)
		 VALUES(?, ?, ?, ?, ?, ?, ?)`,
		key.ID,
		key.Name,
		key.Algorithm,
		key.Fingerprint,
		key.PublicKey,
		key.PrivateKey,
		key.SourceFormat,
	)
	if err != nil {
		return err
	}
	saved, err := d.GetSSHKeyByID(key.ID)
	if err == nil && saved != nil {
		key.CreatedAt = saved.CreatedAt
	}
	return nil
}

func (d *Database) GetSSHKeys() ([]models.SSHKey, error) {
	rows, err := d.DB.Query(
		`SELECT id, name, algorithm, fingerprint, public_key, source_format, COALESCE(created_at, '')
		 FROM ssh_keys
		 ORDER BY name ASC, created_at DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	keys := []models.SSHKey{}
	for rows.Next() {
		var k models.SSHKey
		if err := rows.Scan(&k.ID, &k.Name, &k.Algorithm, &k.Fingerprint, &k.PublicKey, &k.SourceFormat, &k.CreatedAt); err != nil {
			return nil, err
		}
		keys = append(keys, k)
	}
	return keys, rows.Err()
}

func (d *Database) GetSSHKeyByID(id string) (*models.SSHKey, error) {
	row := d.DB.QueryRow(
		`SELECT id, name, algorithm, fingerprint, public_key, private_key, source_format, COALESCE(created_at, '')
		 FROM ssh_keys
		 WHERE id = ?`,
		id,
	)
	var k models.SSHKey
	if err := row.Scan(&k.ID, &k.Name, &k.Algorithm, &k.Fingerprint, &k.PublicKey, &k.PrivateKey, &k.SourceFormat, &k.CreatedAt); err != nil {
		return nil, err
	}
	return &k, nil
}

func (d *Database) RenameSSHKey(id, name string) error {
	_, err := d.DB.Exec(`UPDATE ssh_keys SET name = ? WHERE id = ?`, name, id)
	return err
}

func (d *Database) DeleteSSHKey(id string) error {
	if _, err := d.DB.Exec(`UPDATE connections SET key_id = NULL WHERE key_id = ?`, id); err != nil {
		return err
	}
	_, err := d.DB.Exec(`DELETE FROM ssh_keys WHERE id = ?`, id)
	return err
}
