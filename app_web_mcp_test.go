package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/oboo/moho/internal/core"
)

func TestWebMCPHTTPRuntimeToggleAndTokenReset(t *testing.T) {
	t.Setenv(mcpHTTPEnv, "")
	t.Setenv(mcpTokenEnv, "")
	t.Setenv(mcpTLSEnv, "")

	a := newTestWebApp(t)
	t.Cleanup(func() {
		a.stopMCPHTTP()
		mcpHTTP.Store(nil)
	})
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	// 1. Initially off.
	rec := doWebJSON(t, h, http.MethodGet, "/api/mcp", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/mcp: %d %s", rec.Code, rec.Body.String())
	}
	var info struct {
		HTTP struct {
			On    bool   `json:"on"`
			URL   string `json:"url"`
			Error string `json:"error"`
		} `json:"http"`
		Token        string `json:"token"`
		TokenFromEnv bool   `json:"tokenFromEnv"`
		Policy       string `json:"policy"`
		Config       struct {
			Enabled    bool   `json:"enabled"`
			Listen     string `json:"listen"`
			EnvManaged bool   `json:"envManaged"`
		} `json:"config"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info.HTTP.On || info.Config.Enabled || info.Config.EnvManaged {
		t.Fatalf("expected MCP HTTP initially off, got %+v", info)
	}

	// 2. Invalid listen address is rejected with 400.
	rec = doWebJSON(t, h, http.MethodPost, "/api/mcp/http", map[string]any{
		"enabled": true,
		"listen":  "not-a-port:99999",
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid listen: got %d, want 400 (%s)", rec.Code, rec.Body.String())
	}

	// 3. Enable on an ephemeral local port -> starts live server and creates token.
	port, err := core.FreePort()
	if err != nil {
		t.Fatal(err)
	}
	listenAddr := "127.0.0.1:" + itoaPort(port)
	rec = doWebJSON(t, h, http.MethodPost, "/api/mcp/http", map[string]any{
		"enabled": true,
		"listen":  listenAddr,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("enable MCP HTTP: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if !info.HTTP.On || !info.Config.Enabled || info.Config.Listen != listenAddr {
		t.Fatalf("expected MCP HTTP running on %s, got %+v", listenAddr, info)
	}
	if !strings.Contains(info.HTTP.URL, listenAddr+"/mcp") {
		t.Fatalf("unexpected URL: %q", info.HTTP.URL)
	}
	if len(info.Token) < 16 {
		t.Fatalf("expected generated token, got %q", info.Token)
	}
	firstToken := info.Token

	// Verify actual HTTP endpoint responds with 401 without token and 200/400 with token.
	resp, err := http.Post(info.HTTP.URL, "application/json", strings.NewReader(`{}`))
	if err != nil {
		t.Fatalf("MCP HTTP endpoint not reachable: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("unauthenticated POST %s: got %d, want 401", info.HTTP.URL, resp.StatusCode)
	}

	// 4. Persisted config survives readMCPHTTPConfig.
	cfg := readMCPHTTPConfig(a.dataDir)
	if !cfg.Enabled || cfg.Listen != listenAddr {
		t.Fatalf("persisted config mismatch: %+v", cfg)
	}

	// 5. Reset token -> generates a different token and reloads live server.
	rec = doWebJSON(t, h, http.MethodPost, "/api/mcp/token/reset", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("reset token: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info.Token == "" || info.Token == firstToken {
		t.Fatalf("expected new token different from %q, got %q", firstToken, info.Token)
	}
	if !info.HTTP.On {
		t.Fatalf("expected MCP HTTP to remain running after token reset")
	}

	// Old token must now be rejected.
	reqOld, _ := http.NewRequest(http.MethodPost, info.HTTP.URL, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`))
	reqOld.Header.Set("Content-Type", "application/json")
	reqOld.Header.Set("Authorization", "Bearer "+firstToken)
	respOld, err := http.DefaultClient.Do(reqOld)
	if err != nil {
		t.Fatalf("request with old token: %v", err)
	}
	respOld.Body.Close()
	if respOld.StatusCode != http.StatusUnauthorized {
		t.Fatalf("old token should be 401, got %d", respOld.StatusCode)
	}

	// New token must succeed on initialize.
	reqNew, _ := http.NewRequest(http.MethodPost, info.HTTP.URL, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}`))
	reqNew.Header.Set("Content-Type", "application/json")
	reqNew.Header.Set("Authorization", "Bearer "+info.Token)
	respNew, err := http.DefaultClient.Do(reqNew)
	if err != nil {
		t.Fatalf("request with new token: %v", err)
	}
	respNew.Body.Close()
	if respNew.StatusCode != http.StatusOK {
		t.Fatalf("new token initialize: got %d, want 200", respNew.StatusCode)
	}

	// 6. Disable MCP HTTP -> stops listener and updates persisted config.
	rec = doWebJSON(t, h, http.MethodPost, "/api/mcp/http", map[string]any{
		"enabled": false,
		"listen":  listenAddr,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("disable MCP HTTP: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &info); err != nil {
		t.Fatal(err)
	}
	if info.HTTP.On || info.Config.Enabled {
		t.Fatalf("expected MCP HTTP stopped, got %+v", info)
	}
	if cfg := readMCPHTTPConfig(a.dataDir); cfg.Enabled {
		t.Fatalf("expected persisted config disabled, got %+v", cfg)
	}
}

func TestWebMCPHTTPEnvManagedBlocked(t *testing.T) {
	t.Setenv(mcpHTTPEnv, ":7900")
	t.Setenv(mcpTokenEnv, "fixed-env-token-over-16-chars")

	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	rec := doWebJSON(t, h, http.MethodPost, "/api/mcp/http", map[string]any{"enabled": false})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("env-managed toggle: got %d, want 400", rec.Code)
	}
	rec = doWebJSON(t, h, http.MethodPost, "/api/mcp/token/reset", nil)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("env-managed token reset: got %d, want 400", rec.Code)
	}
}

func itoaPort(p int) string {
	b, _ := json.Marshal(p)
	return string(b)
}
