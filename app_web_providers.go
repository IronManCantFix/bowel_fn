package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const maxProviderUploadBytes = 20 << 20 // 20 MiB

func (s *webServer) registerProvidersAPI(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/providers/add", s.handleProviderAdd)
	mux.HandleFunc("POST /api/providers/upload", s.handleProviderUpload)
	mux.HandleFunc("POST /api/providers/update", s.handleProviderUpdate)
	mux.HandleFunc("POST /api/providers/update-all", s.handleProviderUpdateAll)
	mux.HandleFunc("POST /api/providers/test", s.handleProviderTest)
	mux.HandleFunc("POST /api/providers/toggle", s.handleProviderToggle)
	mux.HandleFunc("POST /api/providers/rename", s.handleProviderRename)
	mux.HandleFunc("POST /api/providers/auto-update", s.handleProviderAutoUpdate)
	mux.HandleFunc("POST /api/providers/delete", s.handleProviderDelete)
}

func (s *webServer) handleProviderAdd(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Input string `json:"input"`
		Name  string `json:"name"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	input := strings.TrimSpace(body.Input)
	if input == "" {
		writeErr(w, http.StatusBadRequest, errors.New("input URL or node links required"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	pv, err := s.app.addProviderNamed(ctx, input, strings.TrimSpace(body.Name))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, pv)
}

func (s *webServer) handleProviderUpload(w http.ResponseWriter, r *http.Request) {
	defer r.Body.Close()
	var body struct {
		Name    string `json:"name"`
		Content string `json:"content"`
	}
	lim := io.LimitReader(r.Body, maxProviderUploadBytes)
	if err := json.NewDecoder(lim).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if strings.TrimSpace(body.Content) == "" {
		writeErr(w, http.StatusBadRequest, errors.New("provider YAML content is empty"))
		return
	}
	name := filepath.Base(strings.TrimSpace(body.Name))
	if name == "" || name == "." || name == "/" {
		name = "uploaded.yaml"
	}
	tmpDir, err := os.MkdirTemp("", "bowel-prov-*")
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	defer os.RemoveAll(tmpDir)
	tmpFile := filepath.Join(tmpDir, name)
	if err := os.WriteFile(tmpFile, []byte(body.Content), 0o600); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	p, err := s.app.providers.AddFile(tmpFile)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	pv, err := s.app.afterProviderAdded(p)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, pv)
}

func (s *webServer) handleProviderUpdate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID string `json:"id"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	if err := s.app.updateProvider(ctx, strings.TrimSpace(body.ID)); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleProviderUpdateAll(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
	defer cancel()
	if err := s.app.updateAll(ctx); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleProviderTest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID    string `json:"id"`
		Route string `json:"route"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()
	var err error
	if strings.TrimSpace(body.Route) != "" {
		err = s.app.testProviderOn(ctx, strings.TrimSpace(body.ID), strings.TrimSpace(body.Route))
	} else {
		err = s.app.testProvider(ctx, strings.TrimSpace(body.ID))
	}
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleProviderToggle(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID      string `json:"id"`
		Enabled bool   `json:"enabled"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setProviderEnabled(strings.TrimSpace(body.ID), body.Enabled); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleProviderRename(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.renameProvider(strings.TrimSpace(body.ID), strings.TrimSpace(body.Name)); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleProviderAutoUpdate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID      string `json:"id"`
		Minutes int    `json:"minutes"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setAutoUpdate(strings.TrimSpace(body.ID), body.Minutes); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleProviderDelete(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID string `json:"id"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.deleteProvider(strings.TrimSpace(body.ID)); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}
