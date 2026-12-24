package main

import (
	"context"
	"fmt"
	"net"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"github.com/oboo/moho/internal/nowindow"
)

// Diagnostics describes the NAS host environment relevant to running Bowel
// (root privileges, TUN device, port 53 conflicts for gateway DNS, MCP/Web endpoints).
type Diagnostics struct {
	IsRoot       bool           `json:"isRoot"`
	TunDevice    bool           `json:"tunDevice"`
	TunPath      string         `json:"tunPath"`
	Port53Busy   bool           `json:"port53Busy"`
	Port53Detail string         `json:"port53Detail,omitempty"`
	WebHTTP      string         `json:"webHttp,omitempty"`
	WebSocket    string         `json:"webSocket,omitempty"`
	MCP          map[string]any `json:"mcp,omitempty"`
	Arch         string         `json:"arch"`
	OS           string         `json:"os"`
}

var port53ProbeAddr = ":53"

func collectDiagnostics(a *App, cfg webConfig) Diagnostics {
	tunPath := "/dev/net/tun"
	_, tunErr := os.Stat(tunPath)
	d := Diagnostics{
		IsRoot:    os.Geteuid() == 0,
		TunDevice: tunErr == nil,
		TunPath:   tunPath,
		WebHTTP:   cfg.HTTPAddr,
		WebSocket: cfg.SocketPath,
		MCP:       mcpHTTPView(),
		Arch:      runtime.GOARCH,
		OS:        runtime.GOOS,
	}
	// Only skip port 53 conflict check when Bowel's own gateway DNS is actively measured answering.
	s := a.settings.Get()
	a.mu.Lock()
	gwDNSUp := a.gwProbe.dns
	a.mu.Unlock()
	if a.gatewayOn(s) && gwDNSUp && port53ProbeAddr == ":53" {
		d.Port53Busy = false
		return d
	}
	d.Port53Busy, d.Port53Detail = checkPort53(port53ProbeAddr)
	return d
}

// checkPort53 probes whether UDP or TCP port 53 (or addr in tests) is already occupied.
func checkPort53(addr string) (busy bool, detail string) {
	if addr == "" {
		addr = ":53"
	}
	pc, udpErr := net.ListenPacket("udp", addr)
	if udpErr == nil {
		_ = pc.Close()
	}
	ln, tcpErr := net.Listen("tcp", addr)
	if tcpErr == nil {
		_ = ln.Close()
	}
	if udpErr == nil && tcpErr == nil {
		return false, ""
	}
	if isPermissionErr(udpErr) && isPermissionErr(tcpErr) {
		return false, ""
	}
	var reasons []string
	if udpErr != nil && !isPermissionErr(udpErr) {
		reasons = append(reasons, "UDP: "+udpErr.Error())
	}
	if tcpErr != nil && !isPermissionErr(tcpErr) {
		reasons = append(reasons, "TCP: "+tcpErr.Error())
	}
	if len(reasons) == 0 {
		return false, ""
	}
	holder := detectPort53Holder()
	if holder != "" {
		return true, fmt.Sprintf("%s (%s)", holder, strings.Join(reasons, "; "))
	}
	return true, strings.Join(reasons, "; ")
}

func isPermissionErr(err error) bool {
	if err == nil {
		return false
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "permission denied") || strings.Contains(msg, "operation not permitted")
}

func detectPort53Holder() string {
	if runtime.GOOS != "linux" {
		return ""
	}
	if ss, err := exec.LookPath("ss"); err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
		defer cancel()
		out, err := nowindow.CommandContext(ctx, ss, "-H", "-tulnp", "sport = :53").Output()
		if err == nil {
			line := strings.TrimSpace(string(out))
			if line != "" {
				first, _, _ := strings.Cut(line, "\n")
				return strings.TrimSpace(first)
			}
		}
	}
	if _, err := os.Stat("/run/systemd/resolve/stub-resolv.conf"); err == nil {
		return "systemd-resolved (127.0.0.53:53)"
	}
	return ""
}
