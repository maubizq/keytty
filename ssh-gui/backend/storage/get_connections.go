package storage

import (
	"database/sql"

	"ssh-gui/backend/models"
)

func (d *Database) GetConnections() (
	[]models.Connection,
	error,
) {

	rows, err :=
		d.DB.Query(
			`
			SELECT
			ssh_enabled,
			rdp_config,
			vnc_config,
			protocol,
				id,
				folder_id,
				name,
				host,
				port,
				username,
				auth_type,
				password,
				private_key_path,
				key_id,
				passphrase,
				color,
				jump_host_id,
				source_share_id,
				share_revoked,
				COALESCE(detected_os, '')
			FROM connections
			ORDER BY name
			`,
		)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	result :=
		[]models.Connection{}

	for rows.Next() {

		var connection models.Connection
		var vncData sql.NullString
		var rdpData sql.NullString

		err := rows.Scan(
			&connection.SSHEnabled,
			&rdpData,
			&vncData,
			&connection.Protocol,
			&connection.ID,
			&connection.FolderID,
			&connection.Name,
			&connection.Host,
			&connection.Port,
			&connection.Username,
			&connection.AuthType,
			&connection.Password,
			&connection.PrivateKeyPath,
			&connection.KeyID,
			&connection.Passphrase,
			&connection.Color,
			&connection.JumpHostID,
			&connection.SourceShareID,
			&connection.ShareRevoked,
			&connection.DetectedOS,
		)

		if err != nil {
			return nil, err
		}

		if err := decodeRDP(rdpData, &connection); err != nil {
			return nil, err
		}
		if err := decodeVNC(vncData, &connection); err != nil {
			return nil, err
		}

		result =
			append(
				result,
				connection,
			)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Release the single pool connection before issuing the batch tunnel query.
	_ = rows.Close()

	if len(result) > 0 {
		tunnelsByConn, err := d.getAllTunnelsByConnection()
		if err != nil {
			return nil, err
		}
		for i := range result {
			if t := tunnelsByConn[result[i].ID]; t != nil {
				result[i].Tunnels = t
			} else {
				result[i].Tunnels = []models.TunnelInfo{}
			}
		}
	}

	return result, nil
}
