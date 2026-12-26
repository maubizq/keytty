//go:build windows

package sshagent

import (
	"net"
	"time"

	"github.com/Microsoft/go-winio"
)

func dialAgentTestAddr(addr string) (net.Conn, error) {
	timeout := 2 * time.Second
	return winio.DialPipe(addr, &timeout)
}
