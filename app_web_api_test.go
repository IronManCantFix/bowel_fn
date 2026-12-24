package main

import (
	"bytes"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/oboo/moho/internal/settings"
)

func doWebJSON(t *testing.T, h http.Handler, method, path string, payload any) *httptest.ResponseRecorder {
	t.Helper()
	var body *bytes.Reader
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			t.Fatal(err)
		}
		body = bytes.NewReader(b)
	} else {
		body = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, path, body)
	req.RemoteAddr = "127.0.0.1:54321"
	if payload != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestWebDiagnosticsPort53Conflict(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	pc, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	addr := pc.LocalAddr().String()

	savedAddr := port53ProbeAddr
	port53ProbeAddr = addr
	t.Cleanup(func() { port53ProbeAddr = savedAddr })

	rec := doWebJSON(t, h, http.MethodGet, "/api/diagnostics", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("diagnostics busy: status=%d body=%s", rec.Code, rec.Body.String())
	}
	var diag Diagnostics
	if err := json.Unmarshal(rec.Body.Bytes(), &diag); err != nil {
		t.Fatal(err)
	}
	if !diag.Port53Busy || diag.Port53Detail == "" {
		t.Fatalf("expected port53Busy=true with detail, got %+v", diag)
	}

	// Even if gateway is wanted in settings, port 53 must still be reported busy when Bowel's own DNS is not serving.
	if _, err := a.settings.Update(func(s *settings.Settings) {
		s.Gateway = true
		s.Tun = true
		s.Paused = false
	}); err != nil {
		t.Fatal(err)
	}
	rec = doWebJSON(t, h, http.MethodGet, "/api/diagnostics", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("diagnostics gateway-wanted busy: status=%d", rec.Code)
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &diag); err != nil {
		t.Fatal(err)
	}
	if !diag.Port53Busy {
		t.Fatalf("expected port53Busy=true when gateway wanted but DNS not actually up")
	}

	_ = pc.Close()
	rec = doWebJSON(t, h, http.MethodGet, "/api/diagnostics", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("diagnostics free: status=%d", rec.Code)
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &diag); err != nil {
		t.Fatal(err)
	}
	if diag.Port53Busy {
		t.Fatalf("expected port53Busy=false after closing listener, got %+v", diag)
	}
}

func TestWebCoreEndpoints(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	rec := doWebJSON(t, h, http.MethodGet, "/api/snapshot", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/snapshot: %d %s", rec.Code, rec.Body.String())
	}
	var snap Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.Mode == "" {
		t.Fatalf("expected non-empty Mode in snapshot")
	}

	rec = doWebJSON(t, h, http.MethodGet, "/api/tick", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/tick: %d", rec.Code)
	}

	rec = doWebJSON(t, h, http.MethodPost, "/api/mode", map[string]string{"mode": "global"})
	if rec.Code != http.StatusOK {
		t.Fatalf("POST /api/mode global: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.Mode != "global" {
		t.Fatalf("expected mode=global, got %q", snap.Mode)
	}

	rec = doWebJSON(t, h, http.MethodPost, "/api/mode", map[string]string{"mode": "invalid"})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("POST /api/mode invalid: got %d, want 400", rec.Code)
	}

	rec = doWebJSON(t, h, http.MethodPost, "/api/lan", map[string]bool{"on": true})
	if rec.Code != http.StatusOK {
		t.Fatalf("POST /api/lan true: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if !snap.Takeover.Lan {
		t.Fatalf("expected Takeover.Lan == true")
	}

	rec = doWebJSON(t, h, http.MethodPost, "/api/gateway/device-route", map[string]string{"device": "unknown-tv", "route": "ai"})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("POST /api/gateway/device-route unknown: got %d, want 400", rec.Code)
	}
}
