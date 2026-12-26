package models

type KnownHost struct {
	Hostname    string `json:"hostname"`
	Port        int    `json:"port"`
	Fingerprint string `json:"fingerprint"`
}
