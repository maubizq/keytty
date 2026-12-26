package sshkeys

const (
	SourceOpenSSH   = "openssh"
	SourcePPK       = "ppk"
	SourceGenerated = "generated"
)

// ParsedKey holds normalized OpenSSH key material and public metadata derived from an imported or generated key.
type ParsedKey struct {
	Algorithm    string
	Fingerprint  string
	PublicKey    string
	Comment      string
	SourceFormat string
	OpenSSHPEM   []byte
}
