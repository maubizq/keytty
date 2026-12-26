//go:build !windows

package sshagent

import "net"

func dialAgentTestAddr(addr string) (net.Conn, error) {
	return net.Dial("unix", addr)
}
