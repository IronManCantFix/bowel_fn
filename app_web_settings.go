package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/oboo/moho/internal/backup"
	"github.com/oboo/moho/internal/configmerge"
	"github.com/oboo/moho/internal/settings"
)

const maxBackupUploadBytes = 20 << 20 // 20 MiB

func (s *webServer) registerSettingsAPI(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/settings", s.handleSettingsUpdate)
	mux.HandleFunc("POST /api/dns/flush", s.handleDNSFlush)
	mux.HandleFunc("POST /api/geo/update", s.handleGeoUpdate)
	mux.HandleFunc("GET /api/mcp", s.handleMCPInfo)
	mux.HandleFunc("POST /api/backup/export", s.handleBackupExport)
	mux.HandleFunc("POST /api/backup/import", s.handleBackupImport)
	mux.HandleFunc("POST /api/backup/undo", s.handleBackupUndo)
}

func (s *webServer) handleSettingsUpdate(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxJSONBodyBytes))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	// Ensure the incoming payload is a JSON object.
	var patch map[string]json.RawMessage
	if err := json.Unmarshal(raw, &patch); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if len(patch) == 0 {
		writeJSON(w, http.StatusOK, s.app.snapshot())
		return
	}

	// Merge incoming JSON fields onto a clone of current settings and validate strictly before saving.
	cur := s.app.settings.Get().Clone()
	baseBytes, err := json.Marshal(cur)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	var merged map[string]json.RawMessage
	if err := json.Unmarshal(baseBytes, &merged); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	for k, v := range patch {
		merged[k] = v
	}
	mergedBytes, err := json.Marshal(merged)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	var next settings.Settings
	if err := json.Unmarshal(mergedBytes, &next); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	next.Tidy()
	if err := next.Validate(); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}

	if err := s.app.updateSettings(func(st *settings.Settings) {
		*st = next
	}); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleDNSFlush(w http.ResponseWriter, _ *http.Request) {
	if err := s.app.flushDNS(); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *webServer) handleGeoUpdate(w http.ResponseWriter, _ *http.Request) {
	if err := s.app.updateGeo(); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *webServer) handleMCPInfo(w http.ResponseWriter, _ *http.Request) {
	tok, _, _ := mcpHTTPToken(s.app.dataDir, os.Getenv, false)
	writeJSON(w, http.StatusOK, map[string]any{
		"http":   mcpHTTPView(),
		"token":  tok,
		"policy": s.app.settings.Get().Policy(),
	})
}

func (s *webServer) handleBackupExport(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	_ = decodeJSON(r, &body)

	tmpDir, err := os.MkdirTemp("", "bowel-web-export-*")
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	defer os.RemoveAll(tmpDir)
	outPath := filepath.Join(tmpDir, "bowel-backup."+backup.Ext)
	if err := s.app.exportConfig(outPath, body.Password); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	b, err := os.ReadFile(outPath)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", `attachment; filename="bowel-backup.`+backup.Ext+`"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(b)
}

func (s *webServer) handleBackupImport(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBackupUploadBytes)
	if err := r.ParseMultipartForm(maxBackupUploadBytes); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, errors.New("backup file field is required"))
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, maxBackupUploadBytes))
	if err != nil || len(data) == 0 {
		writeErr(w, http.StatusBadRequest, errors.New("backup file is empty"))
		return
	}
	password := r.FormValue("password")
	mode := configmerge.Overwrite
	switch strings.ToLower(strings.TrimSpace(r.FormValue("mode"))) {
	case "merge", "compatible":
		mode = configmerge.Compatible
	}

	tmpDir, err := os.MkdirTemp("", "bowel-web-import-*")
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	defer os.RemoveAll(tmpDir)
	inPath := filepath.Join(tmpDir, "upload."+backup.Ext)
	if err := os.WriteFile(inPath, data, 0o600); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	if err := s.app.importConfigMode(inPath, password, mode); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleBackupUndo(w http.ResponseWriter, _ *http.Request) {
	if err := s.app.undoImport(); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}
