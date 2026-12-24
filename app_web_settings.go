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
	mux.HandleFunc("POST /api/mcp/http", s.handleMCPHTTPUpdate)
	mux.HandleFunc("POST /api/mcp/token/reset", s.handleMCPTokenReset)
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

	// Reject internal/read-only fields that must not be mutated from Web settings patch.
	disallowed := map[string]bool{
		"nearby":          true,
		"openAtLogin":     true,
		"loginNeedsAdmin": true,
	}
	for k := range patch {
		if disallowed[k] {
			writeErr(w, http.StatusBadRequest, errors.New("field "+k+" cannot be edited via /api/settings"))
			return
		}
	}

	// Merge incoming JSON fields inside updateSettings (holding a.setMu) to avoid TOCTOU lost updates.
	var mergeErr error
	err = s.app.updateSettings(func(st *settings.Settings) {
		baseBytes, merr := json.Marshal(st)
		if merr != nil {
			mergeErr = merr
			return
		}
		var merged map[string]json.RawMessage
		if merr := json.Unmarshal(baseBytes, &merged); merr != nil {
			mergeErr = merr
			return
		}
		for k, v := range patch {
			merged[k] = v
		}
		mergedBytes, merr := json.Marshal(merged)
		if merr != nil {
			mergeErr = merr
			return
		}
		var next settings.Settings
		if merr := json.Unmarshal(mergedBytes, &next); merr != nil {
			mergeErr = merr
			return
		}
		*st = next
	})
	if mergeErr != nil {
		writeErr(w, http.StatusBadRequest, mergeErr)
		return
	}
	if err != nil {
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

func (s *webServer) mcpInfoPayload() map[string]any {
	tok, from, _ := mcpHTTPToken(s.app.dataDir, os.Getenv, false)
	envAddr := mcpHTTPAddr(os.Getenv)
	cfg := readMCPHTTPConfig(s.app.dataDir)
	listen := cfg.Listen
	enabled := cfg.Enabled
	envManaged := envAddr != ""
	if envManaged {
		listen = envAddr
		enabled = true
	}
	return map[string]any{
		"http":         mcpHTTPView(),
		"token":        tok,
		"tokenFromEnv": from == mcpTokenEnv,
		"policy":       s.app.settings.Get().Policy(),
		"config": map[string]any{
			"enabled":    enabled,
			"listen":     listen,
			"envManaged": envManaged,
		},
	}
}

func (s *webServer) handleMCPInfo(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.mcpInfoPayload())
}

func (s *webServer) handleMCPHTTPUpdate(w http.ResponseWriter, r *http.Request) {
	if mcpHTTPAddr(os.Getenv) != "" {
		writeErr(w, http.StatusBadRequest, errors.New("MCP HTTP 当前由环境变量 BOWEL_MCP_HTTP 控制，无法在界面修改"))
		return
	}
	var body struct {
		Enabled bool   `json:"enabled"`
		Listen  string `json:"listen"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	prev := readMCPHTTPConfig(s.app.dataDir)
	next := mcpHTTPConfig{
		Enabled: body.Enabled,
		Listen:  prev.Listen,
	}
	if strings.TrimSpace(body.Listen) != "" {
		norm, err := normalizeMCPHTTPListen(body.Listen)
		if err != nil {
			writeErr(w, http.StatusBadRequest, err)
			return
		}
		next.Listen = norm
	} else if strings.TrimSpace(next.Listen) == "" {
		next.Listen = ":" + mcpHTTPPort
	}

	if err := writeMCPHTTPConfig(s.app.dataDir, next); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	if next.Enabled {
		if err := s.app.startMCPHTTP(nil); err != nil {
			_ = writeMCPHTTPConfig(s.app.dataDir, prev)
			if prev.Enabled {
				_ = s.app.startMCPHTTP(nil)
			} else {
				s.app.stopMCPHTTP()
			}
			writeErr(w, http.StatusBadRequest, err)
			return
		}
	} else {
		s.app.stopMCPHTTP()
	}
	writeJSON(w, http.StatusOK, s.mcpInfoPayload())
}

func (s *webServer) handleMCPTokenReset(w http.ResponseWriter, _ *http.Request) {
	if _, err := regenerateMCPHTTPToken(s.app.dataDir, os.Getenv); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if mcpHTTP.Load() != nil {
		if err := s.app.startMCPHTTP(nil); err != nil {
			writeErr(w, http.StatusInternalServerError, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, s.mcpInfoPayload())
}

func (s *webServer) handleBackupExport(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	if err := decodeJSON(r, &body); err != nil && !errors.Is(err, io.EOF) {
		writeErr(w, http.StatusBadRequest, err)
		return
	}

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
