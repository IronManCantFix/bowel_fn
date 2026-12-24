package main

import (
	"net/http"
	"strconv"
	"time"
)

func (s *webServer) registerActivityAPI(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/connections", s.handleConnections)
	mux.HandleFunc("POST /api/connections/close", s.handleConnectionsClose)
	mux.HandleFunc("GET /api/logs", s.handleLogs)
}

func (s *webServer) handleConnections(w http.ResponseWriter, _ *http.Request) {
	s.app.watchedAt.Store(time.Now().Unix())
	list := s.app.connections()
	if list == nil {
		list = []Conn{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *webServer) handleConnectionsClose(w http.ResponseWriter, r *http.Request) {
	var body struct {
		IDs []string `json:"ids"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.closeConns(body.IDs); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"closed": len(body.IDs)})
}

func (s *webServer) handleLogs(w http.ResponseWriter, r *http.Request) {
	s.app.watchedAt.Store(time.Now().Unix())
	var after int64
	if raw := r.URL.Query().Get("after"); raw != "" {
		if n, err := strconv.ParseInt(raw, 10, 64); err == nil && n > 0 {
			after = n
		}
	}
	lines := s.app.logs(after)
	if lines == nil {
		lines = []LogLine{}
	}
	writeJSON(w, http.StatusOK, lines)
}
