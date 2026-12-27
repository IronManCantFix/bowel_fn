package main

import (
	"encoding/json"
	"net/http"
	"slices"
	"testing"

	"github.com/oboo/moho/internal/routes"
)

func TestWebRoutesCRUDAndRules(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	// GET /api/connections and /api/logs work even with core stopped.
	rec := doWebJSON(t, h, http.MethodGet, "/api/connections", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/connections: %d %s", rec.Code, rec.Body.String())
	}
	var conns []Conn
	if err := json.Unmarshal(rec.Body.Bytes(), &conns); err != nil {
		t.Fatalf("decode connections: %v", err)
	}

	rec = doWebJSON(t, h, http.MethodGet, "/api/logs?after=0", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/logs: %d %s", rec.Code, rec.Body.String())
	}
	var logs []LogLine
	if err := json.Unmarshal(rec.Body.Bytes(), &logs); err != nil {
		t.Fatalf("decode logs: %v", err)
	}

	// Invalid create (empty name) -> 400.
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/create", map[string]string{"name": "   "})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("empty route create: got %d, want 400", rec.Code)
	}

	// Create custom route group.
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/create", map[string]string{"name": "工作"})
	if rec.Code != http.StatusOK {
		t.Fatalf("create route: %d %s", rec.Code, rec.Body.String())
	}
	var created struct {
		ID       string   `json:"id"`
		Snapshot Snapshot `json:"snapshot"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if created.ID == "" || !slices.ContainsFunc(created.Snapshot.Routes, func(r RouteView) bool { return r.ID == created.ID && r.Name == "工作" }) {
		t.Fatalf("created route missing from snapshot: %+v", created.ID)
	}

	// Rename custom route group.
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/rename", map[string]string{"route": created.ID, "name": "办公"})
	if rec.Code != http.StatusOK {
		t.Fatalf("rename route: %d %s", rec.Code, rec.Body.String())
	}
	var snap Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(snap.Routes, func(r RouteView) bool { return r.ID == created.ID && r.Name == "办公" }) {
		t.Fatalf("renamed route not found")
	}

	// Update policy with downloadEvery (download speed selection).
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/policy", map[string]any{
		"route":  created.ID,
		"policy": routes.Policy{
			Mode: routes.ModeAuto, Regions: []string{"JP"}, DownloadEvery: 6,
			Providers: []string{"p1"}, ExceptProviders: true,
			Nodes: []string{"NAS-JP-01", "NAS-US-01"}, ExceptNodes: true,
		},
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("update policy: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(snap.Routes, func(r RouteView) bool {
		return r.ID == created.ID &&
			r.Policy.DownloadEvery == 6 &&
			slices.Equal(r.Policy.Providers, []string{"p1"}) && r.Policy.ExceptProviders &&
			slices.Equal(r.Policy.Nodes, []string{"NAS-JP-01", "NAS-US-01"}) && r.Policy.ExceptNodes
	}) {
		t.Fatalf("expected downloadEvery and the picked/excluded nodes persisted on route")
	}

	// Switching to an ordered backup list keeps the order.
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/policy", map[string]any{
		"route":  created.ID,
		"policy": routes.Policy{Mode: routes.ModeOrder, Order: []string{"NAS-JP-01", "NAS-US-01"}},
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("update policy to order: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(snap.Routes, func(r RouteView) bool {
		return r.ID == created.ID && r.Policy.Mode == routes.ModeOrder &&
			slices.Equal(r.Policy.Order, []string{"NAS-JP-01", "NAS-US-01"})
	}) {
		t.Fatalf("expected order selection persisted on route")
	}

	// Reorder route group.
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/reorder", map[string]any{"id": created.ID, "to": "ai"})
	if rec.Code != http.StatusOK {
		t.Fatalf("reorder route: %d %s", rec.Code, rec.Body.String())
	}

	// Add and remove user rule using suffix kind (and reject invalid "domain-suffix").
	rec = doWebJSON(t, h, http.MethodPost, "/api/rules/add", routes.UserRule{Kind: "domain-suffix", Value: "example.com", Route: "ai"})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid rule kind domain-suffix: got %d, want 400", rec.Code)
	}
	rule := routes.UserRule{Kind: routes.KindSuffix, Value: "example.com", Route: "ai"}
	rec = doWebJSON(t, h, http.MethodPost, "/api/rules/add", rule)
	if rec.Code != http.StatusOK {
		t.Fatalf("add rule: %d %s", rec.Code, rec.Body.String())
	}
	var ruleRes struct {
		Closed   int      `json:"closed"`
		Snapshot Snapshot `json:"snapshot"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &ruleRes); err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(ruleRes.Snapshot.Settings.Rules, func(r routes.UserRule) bool { return r.Value == "example.com" && r.Route == "ai" && r.Kind == routes.KindSuffix }) {
		t.Fatalf("added rule missing from snapshot")
	}

	// Close all connections endpoint with all:true returns explicit all flag.
	rec = doWebJSON(t, h, http.MethodPost, "/api/connections/close", map[string]any{"ids": []string{}, "all": true})
	if rec.Code != http.StatusOK {
		t.Fatalf("close all connections: %d %s", rec.Code, rec.Body.String())
	}
	var closeRes struct {
		Closed int  `json:"closed"`
		All    bool `json:"all"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &closeRes); err != nil {
		t.Fatal(err)
	}
	if !closeRes.All {
		t.Fatalf("expected all=true in close response, got %+v", closeRes)
	}

	rec = doWebJSON(t, h, http.MethodPost, "/api/rules/remove", rule)
	if rec.Code != http.StatusOK {
		t.Fatalf("remove rule: %d %s", rec.Code, rec.Body.String())
	}

	// Delete custom route group.
	rec = doWebJSON(t, h, http.MethodPost, "/api/routes/delete", map[string]string{"route": created.ID})
	if rec.Code != http.StatusOK {
		t.Fatalf("delete route: %d %s", rec.Code, rec.Body.String())
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if slices.ContainsFunc(snap.Routes, func(r RouteView) bool { return r.ID == created.ID }) {
		t.Fatalf("deleted route still in snapshot")
	}
}

func TestWebProvidersUploadAndManage(t *testing.T) {
	a := newTestWebApp(t)
	ws := newWebServer(a, webConfig{Prefix: "/app/bowel"})
	h := ws.Handler()

	// Empty upload rejected with 400.
	rec := doWebJSON(t, h, http.MethodPost, "/api/providers/upload", map[string]string{"name": "test.yaml", "content": ""})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("empty provider upload: got %d, want 400", rec.Code)
	}

	yamlDoc := "proxies:\n  - {name: \"HK-01\", type: direct}\n"
	rec = doWebJSON(t, h, http.MethodPost, "/api/providers/upload", map[string]string{"name": "nas.yaml", "content": yamlDoc})
	if rec.Code != http.StatusOK {
		t.Fatalf("upload provider: %d %s", rec.Code, rec.Body.String())
	}
	var pv ProviderView
	if err := json.Unmarshal(rec.Body.Bytes(), &pv); err != nil {
		t.Fatal(err)
	}
	if pv.ID == "" || pv.Name != "nas" || pv.Kind != "file" {
		t.Fatalf("unexpected provider view: %+v", pv)
	}

	// Toggle, rename, set auto-update, delete.
	rec = doWebJSON(t, h, http.MethodPost, "/api/providers/toggle", map[string]any{"id": pv.ID, "enabled": false})
	if rec.Code != http.StatusOK {
		t.Fatalf("toggle provider: %d %s", rec.Code, rec.Body.String())
	}
	rec = doWebJSON(t, h, http.MethodPost, "/api/providers/rename", map[string]string{"id": pv.ID, "name": "MyNAS"})
	if rec.Code != http.StatusOK {
		t.Fatalf("rename provider: %d %s", rec.Code, rec.Body.String())
	}
	rec = doWebJSON(t, h, http.MethodPost, "/api/providers/auto-update", map[string]any{"id": pv.ID, "minutes": 60})
	if rec.Code != http.StatusOK {
		t.Fatalf("auto-update provider: %d %s", rec.Code, rec.Body.String())
	}
	rec = doWebJSON(t, h, http.MethodPost, "/api/providers/delete", map[string]string{"id": pv.ID})
	if rec.Code != http.StatusOK {
		t.Fatalf("delete provider: %d %s", rec.Code, rec.Body.String())
	}
	var snap Snapshot
	if err := json.Unmarshal(rec.Body.Bytes(), &snap); err != nil {
		t.Fatal(err)
	}
	if len(snap.Providers) != 0 {
		t.Fatalf("expected 0 providers after delete, got %d", len(snap.Providers))
	}
}
