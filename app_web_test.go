package main

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo"
	"golang.org/x/net/websocket"

	"github.com/oboo/moho/internal/core"
	"github.com/oboo/moho/internal/gateway"
	"github.com/oboo/moho/internal/settings"
	"github.com/oboo/moho/internal/sysproxy"
)

func newTestWebApp(t *testing.T) *App {
	t.Helper()
	saved := osProxy
	osProxy.enable = func(string, int, []string) error { return nil }
	osProxy.disable = func() error { return nil }
	osProxy.snapshot = func() (sysproxy.Saved, error) { return sysproxy.Saved{}, nil }
	osProxy.restore = func(context.Context, sysproxy.Saved) error { return nil }
	t.Cleanup(func() { osProxy = saved })

	savedGw := osGateway
	osGateway = func() gateway.System { return &gwFake{t: t} }
	t.Cleanup(func() { osGateway = savedGw })

	dir, err := os.MkdirTemp("", "bw")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	mygo.App.SetPath(mygo.PathUserData, dir)
	t.Cleanup(func() { mygo.App.SetPath(mygo.PathUserData, "") })

	a, err := newApp()
	if err != nil {
		t.Fatal(err)
	}
	a.headless = true
	stub := filepath.Join(dir, "stub-mihomo")
	if err := os.WriteFile(stub, nil, 0o755); err != nil {
		t.Fatal(err)
	}
	a.core.Bin = stub
	a.core.Tester = func(string) error { return nil }
	a.core.Spawn = func(string) (core.Process, error) { return nil, core.ErrIdle }
	if port, err := core.FreePort(); err == nil {
		_, _ = a.settings.Update(func(s *settings.Settings) { s.MixedPort = port })
	}
	t.Cleanup(a.shutdown)
	return a
}

func TestWebPrefixAndAuth(t *testing.T) {
	a := newTestWebApp(t)

	// Case 1: No token configured -> public IP rejected with 403, private IP allowed.
	wsNoTok := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	hNoTok := wsNoTok.Handler()

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	req.RemoteAddr = "203.0.113.5:12345"
	rec := httptest.NewRecorder()
	hNoTok.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("public IP without token: got %d, want 403", rec.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/app/bowel/api/health", nil)
	req.RemoteAddr = "192.168.1.10:12345"
	rec = httptest.NewRecorder()
	hNoTok.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("private IP without token under prefix: got %d, want 200", rec.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/app/bowel?tab=home", nil)
	req.RemoteAddr = "127.0.0.1:12345"
	rec = httptest.NewRecorder()
	hNoTok.ServeHTTP(rec, req)
	if rec.Code != http.StatusMovedPermanently || rec.Header().Get("Location") != "/app/bowel/?tab=home" {
		t.Fatalf("GET /app/bowel redirect: got %d loc=%q, want 301 /app/bowel/?tab=home", rec.Code, rec.Header().Get("Location"))
	}

	// Case 2: Token configured -> private IP missing token gets 401; Bearer token gets 200 on both "/" and "/app/bowel/".
	wsTok := newWebServer(a, webConfig{Token: "secret123", Prefix: "/app/bowel"})
	hTok := wsTok.Handler()

	req = httptest.NewRequest(http.MethodGet, "/api/health", nil)
	req.RemoteAddr = "192.168.1.10:12345"
	rec = httptest.NewRecorder()
	hTok.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("missing bearer token: got %d, want 401", rec.Code)
	}

	for _, path := range []string{"/api/health", "/app/bowel/api/health"} {
		req = httptest.NewRequest(http.MethodGet, path, nil)
		req.RemoteAddr = "203.0.113.5:12345"
		req.Header.Set("Authorization", "Bearer secret123")
		rec = httptest.NewRecorder()
		hTok.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("bearer token on %s: got %d, want 200", path, rec.Code)
		}
	}

	// Case 3: Request tagged as Unix socket bypasses token and reads X-User-Name.
	req = httptest.NewRequest(http.MethodGet, "/app/bowel/api/health", nil)
	req = req.WithContext(withUnixSocket(req.Context()))
	req.Header.Set("X-User-Name", "admin")
	rec = httptest.NewRecorder()
	hTok.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("unix socket request: got %d, want 200", rec.Code)
	}
	var body struct {
		OK   bool   `json:"ok"`
		User string `json:"user"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode health: %v", err)
	}
	if !body.OK || body.User != "admin" {
		t.Fatalf("unexpected health body: %+v", body)
	}
}

func TestWebSocketHubAndIdlePolling(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	a.web = ws

	if a.webHasClients() {
		t.Fatalf("expected no clients before connect")
	}
	if got := a.pollEvery(); got != 5*time.Second {
		t.Fatalf("idle pollEvery = %v, want 5s", got)
	}

	srv := httptest.NewServer(ws.Handler())
	defer srv.Close()

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http") + "/app/bowel/api/ws"
	// Cross-origin WebSocket dial over TCP must be rejected (CSWSH protection).
	if badConn, err := websocket.Dial(wsURL, "", "https://evil.example"); err == nil {
		_ = badConn.Close()
		t.Fatalf("expected cross-origin WebSocket dial to be rejected")
	}

	conn, err := websocket.Dial(wsURL, "", srv.URL)
	if err != nil {
		t.Fatalf("dial ws: %v", err)
	}

	readFrame := func() map[string]any {
		t.Helper()
		_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
		var msg map[string]any
		if err := websocket.JSON.Receive(conn, &msg); err != nil {
			t.Fatalf("receive frame: %v", err)
		}
		return msg
	}

	m1 := readFrame()
	m2 := readFrame()
	types := map[any]bool{m1["type"]: true, m2["type"]: true}
	if !types["snapshot"] || !types["tick"] {
		t.Fatalf("expected initial snapshot and tick frames, got %v and %v", m1["type"], m2["type"])
	}

	if !a.webHasClients() {
		t.Fatalf("expected webHasClients() == true while connected")
	}
	if got := a.pollEvery(); got != time.Second {
		t.Fatalf("active pollEvery = %v, want 1s", got)
	}

	snap := a.snapshot()
	snap.Mode = "global"
	ws.BroadcastSnapshot(snap)
	m3 := readFrame()
	if m3["type"] != "snapshot" {
		t.Fatalf("expected broadcast snapshot, got %v", m3["type"])
	}

	ws.BroadcastTick(Tick{Active: 7})
	m4 := readFrame()
	if m4["type"] != "tick" {
		t.Fatalf("expected broadcast tick, got %v", m4["type"])
	}

	_ = conn.Close()
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		if !a.webHasClients() {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if a.webHasClients() {
		t.Fatalf("expected webHasClients() == false after close")
	}
	if got := a.pollEvery(); got != 5*time.Second {
		t.Fatalf("post-close pollEvery = %v, want 5s", got)
	}
}

func TestWebUnixSocketListener(t *testing.T) {
	a := newTestWebApp(t)
	sockDir, err := os.MkdirTemp("", "bws")
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(sockDir)
	sockPath := filepath.Join(sockDir, "app.sock")

	ws := newWebServer(a, webConfig{SocketPath: sockPath, Prefix: "/app/bowel", Token: "must-bypass-on-unix"})
	if err := ws.Start(); err != nil {
		t.Fatalf("start unix socket: %v", err)
	}

	info, err := os.Stat(sockPath)
	if err != nil {
		t.Fatalf("stat socket: %v", err)
	}
	if info.Mode().Perm()&0o007 != 0 {
		t.Fatalf("unix socket must not be world-accessible: mode %o", info.Mode().Perm())
	}

	client := &http.Client{
		Transport: &http.Transport{
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				var d net.Dialer
				return d.DialContext(ctx, "unix", sockPath)
			},
		},
	}
	req, err := http.NewRequest(http.MethodGet, "http://unix/app/bowel/api/health", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("X-User-Name", "fnadmin")
	req.Header.Set("X-Is-Admin", "true")
	resp, err := client.Do(req)
	if err != nil {
		t.Fatalf("unix GET: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("unix GET status = %d, want 200", resp.StatusCode)
	}
	var hbody struct {
		OK      bool   `json:"ok"`
		User    string `json:"user"`
		IsAdmin bool   `json:"isAdmin"`
		ViaUnix bool   `json:"viaUnix"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&hbody); err != nil {
		t.Fatal(err)
	}
	if !hbody.OK || hbody.User != "fnadmin" || !hbody.IsAdmin || !hbody.ViaUnix {
		t.Fatalf("unix health headers not passed through: %+v", hbody)
	}

	ws.Stop()
	if _, err := os.Stat(sockPath); !os.IsNotExist(err) {
		t.Fatalf("expected socket file removed after Stop, stat err = %v", err)
	}
}
