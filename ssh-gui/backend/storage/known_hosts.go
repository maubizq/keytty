package storage

import "ssh-gui/backend/models"

func (d *Database) GetKnownHost(hostname string, port int) (string, error) {
	var fingerprint string
	err := d.DB.QueryRow(
		`SELECT fingerprint FROM known_hosts WHERE hostname = ? AND port = ?`,
		hostname, port,
	).Scan(&fingerprint)
	if err != nil {
		return "", nil // not found = empty string, no error
	}
	return fingerprint, nil
}

func (d *Database) UpsertKnownHost(hostname string, port int, fingerprint string) error {
	_, err := d.DB.Exec(
		`INSERT INTO known_hosts(hostname, port, fingerprint)
		 VALUES(?, ?, ?)
		 ON CONFLICT(hostname, port) DO UPDATE SET fingerprint = excluded.fingerprint`,
		hostname, port, fingerprint,
	)
	return err
}

func (d *Database) GetKnownHosts() ([]models.KnownHost, error) {
	rows, err := d.DB.Query(
		`SELECT hostname, port, fingerprint FROM known_hosts ORDER BY hostname ASC, port ASC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var hosts []models.KnownHost
	for rows.Next() {
		var h models.KnownHost
		if err := rows.Scan(&h.Hostname, &h.Port, &h.Fingerprint); err != nil {
			return nil, err
		}
		hosts = append(hosts, h)
	}
	return hosts, rows.Err()
}

func (d *Database) DeleteKnownHost(hostname string, port int) error {
	_, err := d.DB.Exec(
		`DELETE FROM known_hosts WHERE hostname = ? AND port = ?`,
		hostname, port,
	)
	return err
}
