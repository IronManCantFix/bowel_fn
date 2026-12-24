package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"testing"
	"time"
)

func makeTestTarGz(t *testing.T, name string, data []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	gw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gw)
	if err := tw.WriteHeader(&tar.Header{
		Name: name,
		Mode: 0o755,
		Size: int64(len(data)),
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := tw.Write(data); err != nil {
		t.Fatal(err)
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestCompareReleaseVersions(t *testing.T) {
	cases := []struct {
		cur, latest string
		wantNewer   bool
	}{
		{"0.5.11", "0.5.11.1", true},
		{"0.5.11.2", "0.5.11.10", true},
		{"0.5.11", "0.5.12", true},
		{"0.5.11", "v0.5.11", false},
		{"0.5.11.5", "0.5.11.3", false},
		{"dev", "0.5.11", true},
		{"0.5.11", "", false},
	}
	for _, tc := range cases {
		if got := isNewerRelease(tc.cur, tc.latest); got != tc.wantNewer {
			t.Errorf("isNewerRelease(%q, %q) = %v, want %v", tc.cur, tc.latest, got, tc.wantNewer)
		}
	}
}

func TestWebUpdateCheckAndApply(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	newBinary := []byte("#!/bin/sh\necho bowel-9.9.9\n")
	arch := runtime.GOARCH
	plat := "x86"
	if arch == "arm64" {
		plat = "arm"
	}
	assetName := fmt.Sprintf("bowel-linux-%s.tar.gz", arch)
	fpkName := fmt.Sprintf("bowel-9.9.9-%s.fpk", plat)
	tgz := makeTestTarGz(t, "bowel", newBinary)
	sum := sha256.Sum256(tgz)
	goodSums := fmt.Sprintf("%s  %s\n", hex.EncodeToString(sum[:]), assetName)
	badSums := fmt.Sprintf("%s  %s\n", "0000000000000000000000000000000000000000000000000000000000000000", assetName)

	var serveBadSum atomic.Bool
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/repos/IronManCantFix/bowel_fn/releases/latest":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"tag_name":     "v9.9.9",
				"body":         "Release 9.9.9 notes",
				"html_url":     srv.URL + "/releases/tag/v9.9.9",
				"published_at": "2026-12-24T00:00:00Z",
				"assets": []map[string]any{
					{"name": assetName, "browser_download_url": srv.URL + "/dl/" + assetName},
					{"name": fpkName, "browser_download_url": srv.URL + "/dl/" + fpkName},
					{"name": "SHA256SUMS.txt", "browser_download_url": srv.URL + "/dl/SHA256SUMS.txt"},
				},
			})
		case "/dl/" + assetName:
			_, _ = w.Write(tgz)
		case "/dl/SHA256SUMS.txt":
			if serveBadSum.Load() {
				_, _ = w.Write([]byte(badSums))
			} else {
				_, _ = w.Write([]byte(goodSums))
			}
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	savedBase := fnosUpdateAPIBase
	savedExe := fnosUpdateExePath
	savedRestart := fnosUpdateRestart
	fnosUpdateAPIBase = srv.URL
	t.Cleanup(func() {
		fnosUpdateAPIBase = savedBase
		fnosUpdateExePath = savedExe
		fnosUpdateRestart = savedRestart
	})

	// Prepare fake installed bowel binary.
	exeDir := t.TempDir()
	exePath := filepath.Join(exeDir, "bowel")
	origBinary := []byte("old-bowel-binary")
	if err := os.WriteFile(exePath, origBinary, 0o755); err != nil {
		t.Fatal(err)
	}
	fnosUpdateExePath = func() (string, error) { return exePath, nil }

	var restarted atomic.Bool
	fnosUpdateRestart = func(_ *App, target string) {
		if target == exePath {
			restarted.Store(true)
		}
	}

	// 1. GET /api/update/check reports latest release from GitHub.
	rec := doWebJSON(t, h, http.MethodGet, "/api/update/check", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/update/check: %d %s", rec.Code, rec.Body.String())
	}
	var chk WebUpdateCheck
	if err := json.Unmarshal(rec.Body.Bytes(), &chk); err != nil {
		t.Fatal(err)
	}
	if !chk.HasUpdate || chk.Latest != "9.9.9" || !chk.CanSelfUpdate || chk.AssetName != assetName || chk.FPKURL == "" {
		t.Fatalf("unexpected check result: %+v", chk)
	}

	// 2. Bad checksum must fail closed and leave original binary untouched.
	serveBadSum.Store(true)
	rec = doWebJSON(t, h, http.MethodPost, "/api/update/apply", nil)
	if rec.Code == http.StatusOK {
		t.Fatalf("expected failure on SHA-256 mismatch, got 200")
	}
	gotOrig, _ := os.ReadFile(exePath)
	if !bytes.Equal(gotOrig, origBinary) {
		t.Fatalf("original binary modified after checksum failure")
	}
	if restarted.Load() {
		t.Fatalf("restart should not run after checksum failure")
	}

	// 3. Valid checksum replaces binary atomically, writes backup, and triggers restart.
	serveBadSum.Store(false)
	rec = doWebJSON(t, h, http.MethodPost, "/api/update/apply", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST /api/update/apply: %d %s", rec.Code, rec.Body.String())
	}
	gotNew, err := os.ReadFile(exePath)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(gotNew, newBinary) {
		t.Fatalf("updated binary mismatch: got %q", gotNew)
	}
	bakBytes, err := os.ReadFile(exePath + ".bak")
	if err != nil || !bytes.Equal(bakBytes, origBinary) {
		t.Fatalf("expected backup file with original bytes, err=%v", err)
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && !restarted.Load() {
		time.Sleep(20 * time.Millisecond)
	}
	if !restarted.Load() {
		t.Fatalf("expected restart hook to be invoked after update")
	}
}

func TestWebUpdateMirrorRewriteAndValidation(t *testing.T) {
	// Valid mirror prefix rewrites GitHub download URLs cleanly.
	got, err := applyMirrorPrefix("https://mirror.example.com/", "https://github.com/IronManCantFix/bowel_fn/releases/download/v1.0.0/SHA256SUMS.txt")
	if err != nil {
		t.Fatalf("applyMirrorPrefix valid: %v", err)
	}
	want := "https://mirror.example.com/https://github.com/IronManCantFix/bowel_fn/releases/download/v1.0.0/SHA256SUMS.txt"
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}

	// Empty mirror leaves URL unchanged.
	same, err := applyMirrorPrefix("", "https://github.com/a/b")
	if err != nil || same != "https://github.com/a/b" {
		t.Fatalf("empty mirror: got %q, err=%v", same, err)
	}

	// Non-http(s) mirror scheme must be rejected.
	if _, err := applyMirrorPrefix("file:///etc/passwd", "https://github.com/a/b"); err == nil {
		t.Fatalf("expected error for non-http mirror scheme")
	}
}
