package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/oboo/moho/internal/core"
)

func TestWebSettingsValidationPreservesDisk(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	settingsFile := filepath.Join(a.dataDir, "settings.json")
	beforeDisk, _ := os.ReadFile(settingsFile)
	beforePort := a.settings.Get().MixedPort

	// 1. Out-of-range mixedPort -> 400 and disk untouched.
	rec := doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{"mixedPort": 99999})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid mixedPort: got %d, want 400", rec.Code)
	}

	// 2. Duplicate extraPorts colliding with MixedPort -> 400 and disk untouched.
	rec = doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{
		"extraPorts": []map[string]any{{"port": beforePort, "route": "ai"}},
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("duplicate extraPort: got %d, want 400 (body: %s)", rec.Code, rec.Body.String())
	}

	// 3. Invalid CIDR in lanAllowedIps -> 400 and disk untouched.
	rec = doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{
		"lanAllowedIps": []string{"not-a-cidr"},
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid CIDR: got %d, want 400 (body: %s)", rec.Code, rec.Body.String())
	}

	// 3b. Internal read-only key "nearby" must not be overwritable via POST /api/settings.
	origNearbyID := a.settings.Get().Nearby.ID
	rec = doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{
		"nearby": map[string]any{"id": "hijacked-id"},
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("internal key nearby patch: got %d, want 400", rec.Code)
	}
	if a.settings.Get().Nearby.ID != origNearbyID {
		t.Fatalf("nearby.id was mutated")
	}

	afterBadDisk, _ := os.ReadFile(settingsFile)
	if !bytes.Equal(beforeDisk, afterBadDisk) {
		t.Fatalf("settings.json changed after invalid patches")
	}

	// 4. Valid app-only patch (appearance + language) -> 200 without needing mihomo.
	rec = doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{
		"appearance": "dark",
		"language":   "en",
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("valid app-only patch: %d %s", rec.Code, rec.Body.String())
	}
	var snap Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.Settings.Appearance != "dark" || snap.Settings.Language != "en" {
		t.Fatalf("settings not updated: %+v", snap.Settings)
	}

	// 5. Valid mixedPort patch.
	p, err := core.FreePort()
	if err != nil {
		t.Fatal(err)
	}
	rec = doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{"mixedPort": p})
	if rec.Code != http.StatusOK {
		t.Fatalf("valid mixedPort patch: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.Settings.MixedPort != p {
		t.Fatalf("expected mixedPort=%d, got %d", p, snap.Settings.MixedPort)
	}

	// 6. Advanced kernel settings the desktop exposes are writable too.
	rec = doWebJSON(t, h, http.MethodPost, "/api/settings", map[string]any{
		"urlTestInterval":  120,
		"urlTestTolerance": 45,
		"healthInterval":   300,
		"ipv6":             "auto",
		"unifiedDelay":     false,
		"sniff":            true,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("advanced core patch: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if snap.Settings.URLTestInterval != 120 || snap.Settings.URLTestTolerance != 45 ||
		snap.Settings.HealthInterval != 300 || snap.Settings.UnifiedDelay || !snap.Settings.Sniff {
		t.Fatalf("advanced settings not updated: interval=%d tolerance=%d health=%d unified=%v sniff=%v",
			snap.Settings.URLTestInterval, snap.Settings.URLTestTolerance, snap.Settings.HealthInterval,
			snap.Settings.UnifiedDelay, snap.Settings.Sniff)
	}
}

func doBackupUpload(t *testing.T, h http.Handler, data []byte, password, mode string) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("file", "backup.bowel")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := fw.Write(data); err != nil {
		t.Fatal(err)
	}
	if password != "" {
		_ = mw.WriteField("password", password)
	}
	if mode != "" {
		_ = mw.WriteField("mode", mode)
	}
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/backup/import", &buf)
	req.RemoteAddr = "127.0.0.1:54321"
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestWebBackupExportAndInvalidImport(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	// Export encrypted backup.
	rec := doWebJSON(t, h, http.MethodPost, "/api/backup/export", map[string]string{"password": "pass"})
	if rec.Code != http.StatusOK {
		t.Fatalf("export backup: %d %s", rec.Code, rec.Body.String())
	}
	exported := rec.Body.Bytes()
	if len(exported) == 0 {
		t.Fatalf("expected non-empty backup bytes")
	}

	// Malformed JSON on backup export must return 400 rather than silently exporting unencrypted.
	reqBad := httptest.NewRequest(http.MethodPost, "/api/backup/export", bytes.NewBufferString("{bad-json"))
	reqBad.RemoteAddr = "127.0.0.1:54321"
	reqBad.Header.Set("Content-Type", "application/json")
	recBad := httptest.NewRecorder()
	h.ServeHTTP(recBad, reqBad)
	if recBad.Code != http.StatusBadRequest {
		t.Fatalf("malformed export JSON: got %d, want 400", recBad.Code)
	}

	settingsFile := filepath.Join(a.dataDir, "settings.json")
	beforeImportDisk, _ := os.ReadFile(settingsFile)

	// Corrupted bytes -> 400 and disk unchanged.
	rec = doBackupUpload(t, h, []byte("not-a-valid-backup"), "pass", "replace")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("corrupted backup import: got %d, want 400", rec.Code)
	}

	// Wrong password -> 400 and disk unchanged.
	rec = doBackupUpload(t, h, exported, "wrong-password", "replace")
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("wrong password backup import: got %d, want 400", rec.Code)
	}

	afterFailedImportDisk, _ := os.ReadFile(settingsFile)
	if !bytes.Equal(beforeImportDisk, afterFailedImportDisk) {
		t.Fatalf("settings.json changed after failed backup imports")
	}

	// Valid password import.
	rec = doBackupUpload(t, h, exported, "pass", "replace")
	if rec.Code != http.StatusOK {
		t.Fatalf("valid backup import: %d %s", rec.Code, rec.Body.String())
	}
	var snap Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if !snap.CanUndoImport {
		t.Fatalf("expected CanUndoImport == true after import")
	}
}
