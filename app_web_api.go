package main

import (
	"errors"
	"net/http"
	"strings"
)

func (s *webServer) registerCoreAPI(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/snapshot", s.handleSnapshot)
	mux.HandleFunc("GET /api/tick", s.handleTick)
	mux.HandleFunc("GET /api/diagnostics", s.handleDiagnostics)
	mux.HandleFunc("POST /api/mode", s.handleMode)
	mux.HandleFunc("POST /api/takeover", s.handleTakeover)
	mux.HandleFunc("POST /api/tun", s.handleTun)
	mux.HandleFunc("POST /api/lan", s.handleLan)
	mux.HandleFunc("POST /api/gateway", s.handleGateway)
	mux.HandleFunc("POST /api/gateway/auto", s.handleGatewayAuto)
	mux.HandleFunc("POST /api/gateway/dhcp-check", s.handleDHCPCheck)
	mux.HandleFunc("POST /api/gateway/device-route", s.handleGatewayDeviceRoute)
}

func (s *webServer) handleSnapshot(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleTick(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.app.tick())
}

func (s *webServer) handleDiagnostics(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, collectDiagnostics(s.app, s.cfg))
}

func (s *webServer) handleMode(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Mode string `json:"mode"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	mode := strings.TrimSpace(body.Mode)
	switch mode {
	case "rule", "global", "direct":
	default:
		writeErr(w, http.StatusBadRequest, errors.New("mode must be rule, global, or direct"))
		return
	}
	if err := s.app.setMode(mode); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleTakeover(w http.ResponseWriter, r *http.Request) {
	var body struct {
		On bool `json:"on"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setTakeover(body.On); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleTun(w http.ResponseWriter, r *http.Request) {
	var body struct {
		On bool `json:"on"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setTun(body.On); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleLan(w http.ResponseWriter, r *http.Request) {
	var body struct {
		On bool `json:"on"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setLan(body.On); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleGateway(w http.ResponseWriter, r *http.Request) {
	var body struct {
		On bool `json:"on"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setGateway(body.On); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleGatewayAuto(w http.ResponseWriter, r *http.Request) {
	var body struct {
		On bool `json:"on"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setGatewayAuto(body.On); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleDHCPCheck(w http.ResponseWriter, _ *http.Request) {
	addrs, err := s.app.checkDHCP()
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	servers := make([]string, len(addrs))
	for i, a := range addrs {
		servers[i] = a.String()
	}
	writeJSON(w, http.StatusOK, map[string]any{"servers": servers})
}

func (s *webServer) handleGatewayDeviceRoute(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Device string `json:"device"`
		Route  string `json:"route"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if strings.TrimSpace(body.Device) == "" {
		writeErr(w, http.StatusBadRequest, errors.New("device is required"))
		return
	}
	ch, err := s.app.planDevice(strings.TrimSpace(body.Device), strings.TrimSpace(body.Route))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	dv, closed, err := s.app.setDeviceRoute(ch)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"device":   dv,
		"closed":   closed,
		"snapshot": s.app.snapshot(),
	})
}
