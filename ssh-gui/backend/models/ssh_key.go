package models

type SSHKey struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Algorithm    string `json:"algorithm"`
	Fingerprint  string `json:"fingerprint"`
	PublicKey    string `json:"publicKey"`
	PrivateKey   string `json:"-"`
	SourceFormat string `json:"sourceFormat"`
	CreatedAt    string `json:"createdAt"`
}
