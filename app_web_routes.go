package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/oboo/moho/internal/routes"
	"github.com/oboo/moho/internal/settings"
)

func (s *webServer) registerRoutesAPI(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/routes/select", s.handleRouteSelect)
	mux.HandleFunc("POST /api/routes/test", s.handleRouteTest)
	mux.HandleFunc("POST /api/routes/lock", s.handleRouteLock)
	mux.HandleFunc("POST /api/routes/create", s.handleRouteCreate)
	mux.HandleFunc("POST /api/routes/rename", s.handleRouteRename)
	mux.HandleFunc("POST /api/routes/delete", s.handleRouteDelete)
	mux.HandleFunc("POST /api/routes/reorder", s.handleRouteReorder)
	mux.HandleFunc("POST /api/routes/policy", s.handleRoutePolicy)
	mux.HandleFunc("POST /api/routes/targets", s.handleRouteTargets)
	mux.HandleFunc("POST /api/nodes/hide", s.handleNodesHide)
	mux.HandleFunc("POST /api/nodes/download-test", s.handleNodesDownloadTest)
	mux.HandleFunc("POST /api/routing/source", s.handleRoutingSource)
	mux.HandleFunc("POST /api/imported/select", s.handleImportedSelect)
	mux.HandleFunc("POST /api/rules/add", s.handleRuleAdd)
	mux.HandleFunc("POST /api/rules/remove", s.handleRuleRemove)
	mux.HandleFunc("POST /api/rulesets/check", s.handleRuleSetCheck)
	mux.HandleFunc("POST /api/rulesets/import", s.handleRuleSetImport)
	mux.HandleFunc("POST /api/rulesets/update", s.handleRuleSetUpdate)
}

func (s *webServer) handleRouteSelect(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route string `json:"route"`
		Node  string `json:"node"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if strings.TrimSpace(body.Route) == "" {
		writeErr(w, http.StatusBadRequest, errors.New("route is required"))
		return
	}
	if err := s.app.selectNode(strings.TrimSpace(body.Route), body.Node); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRouteTest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route string `json:"route"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if strings.TrimSpace(body.Route) == "" {
		writeErr(w, http.StatusBadRequest, errors.New("route is required"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if err := s.app.testRoute(ctx, strings.TrimSpace(body.Route)); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRouteLock(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route  string `json:"route"`
		Locked bool   `json:"locked"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setLocked(strings.TrimSpace(body.Route), body.Locked); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRouteCreate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.ownRouting(); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	name := strings.TrimSpace(body.Name)
	if msg := routes.GroupNameError(s.app.routes(), "", name); msg != "" {
		writeErr(w, http.StatusBadRequest, errors.New(msg))
		return
	}
	var id string
	if err := s.app.updateSettings(func(st *settings.Settings) {
		id = st.Routing.AddGroup(st.Rules, name)
	}); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":       id,
		"snapshot": s.app.snapshot(),
	})
}

func (s *webServer) handleRouteRename(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route string `json:"route"`
		Name  string `json:"name"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	rt, err := s.app.groupOf(strings.TrimSpace(body.Route))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if routes.Fixed(rt.ID) {
		writeErr(w, http.StatusBadRequest, errors.New("fixed route group cannot be renamed"))
		return
	}
	name := strings.TrimSpace(body.Name)
	if msg := routes.GroupNameError(s.app.routes(), rt.ID, name); msg != "" {
		writeErr(w, http.StatusBadRequest, errors.New(msg))
		return
	}
	if err := s.app.updateSettings(func(st *settings.Settings) {
		st.Routing.RenameGroup(rt.ID, name)
	}); err != nil && !s.coreNotRunningErr(err) {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRouteDelete(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route string `json:"route"`
		To    string `json:"to"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	rt, err := s.app.groupOf(strings.TrimSpace(body.Route))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if routes.Fixed(rt.ID) {
		writeErr(w, http.StatusBadRequest, errors.New("fixed route group cannot be deleted"))
		return
	}
	to := strings.TrimSpace(body.To)
	if to == "" {
		to = routes.Default
	}
	if to == rt.ID {
		writeErr(w, http.StatusBadRequest, errors.New("destination route must differ from deleted route"))
		return
	}
	if err := s.app.updateSettings(func(st *settings.Settings) {
		st.Routing.DeleteGroup(st.Rules, rt.ID, to)
	}); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRouteReorder(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID    string   `json:"id"`
		To    string   `json:"to"`
		Order []string `json:"order"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.ownRouting(); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if body.ID != "" && body.To != "" {
		if err := s.app.updateSettings(func(st *settings.Settings) {
			st.Routing.MoveGroup(body.ID, body.To)
		}); err != nil {
			writeErr(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, s.app.snapshot())
		return
	}
	if len(body.Order) > 0 {
		if err := s.app.updateSettings(func(st *settings.Settings) {
			for i, id := range body.Order {
				cur := st.Routing.GroupOrder()
				if i < len(cur) && cur[i] != id {
					st.Routing.MoveGroup(id, cur[i])
				}
			}
		}); err != nil {
			writeErr(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, s.app.snapshot())
		return
	}
	writeErr(w, http.StatusBadRequest, errors.New("id+to or order is required"))
}

func (s *webServer) handleRoutePolicy(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route  string        `json:"route"`
		Policy routes.Policy `json:"policy"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	rt, err := s.app.groupOf(strings.TrimSpace(body.Route))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.updateSettings(func(st *settings.Settings) {
		st.Routing.ChangePolicy(rt.ID, func(q *routes.Policy) {
			*q = body.Policy
		})
	}); err != nil && !s.coreNotRunningErr(err) {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRouteTargets(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route   string          `json:"route"`
		Targets []routes.Target `json:"targets"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setRouteTargets(strings.TrimSpace(body.Route), body.Targets); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleNodesHide(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Nodes []string `json:"nodes"`
		Hide  bool     `json:"hide"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if len(body.Nodes) == 0 {
		writeErr(w, http.StatusBadRequest, errors.New("nodes is required"))
		return
	}
	picked, err := s.app.hideNodes(body.Nodes, body.Hide)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"pickedBy": picked,
		"snapshot": s.app.snapshot(),
	})
}

func (s *webServer) handleNodesDownloadTest(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Route string   `json:"route"`
		Nodes []string `json:"nodes"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	routeID := strings.TrimSpace(body.Route)
	if routeID == "" {
		routeID = routes.Default
	}
	plan := s.app.planBandwidth(routeID, body.Nodes)
	if len(plan.Nodes) == 0 && len(body.Nodes) > 0 {
		plan.Nodes = body.Nodes
		plan.MaxBytes = int64(len(body.Nodes)) * plan.Cap
	}
	if len(plan.Nodes) == 0 {
		writeErr(w, http.StatusBadRequest, errors.New("no testable nodes selected"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	if err := s.app.testBandwidth(ctx, routeID, plan); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRoutingSource(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Provider string `json:"provider"`
		Below    bool   `json:"below"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.setRouting(strings.TrimSpace(body.Provider), body.Below); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleImportedSelect(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Group  string `json:"group"`
		Member string `json:"member"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := s.app.selectMember(strings.TrimSpace(body.Group), body.Member); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}

func (s *webServer) handleRuleAdd(w http.ResponseWriter, r *http.Request) {
	var rule routes.UserRule
	if err := decodeJSON(r, &rule); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	closed, err := s.app.addRule(rule)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"closed":   closed,
		"snapshot": s.app.snapshot(),
	})
}

func (s *webServer) handleRuleRemove(w http.ResponseWriter, r *http.Request) {
	var rule routes.UserRule
	if err := decodeJSON(r, &rule); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	closed, err := s.app.removeRule(rule)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"closed":   closed,
		"snapshot": s.app.snapshot(),
	})
}

func (s *webServer) handleRuleSetCheck(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Source string `json:"source"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	checked, err := s.app.checkRuleSet(ctx, strings.TrimSpace(body.Source))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, checked)
}

func (s *webServer) handleRuleSetImport(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Source string `json:"source"`
		Group  string `json:"group"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	checked, err := s.app.checkRuleSet(ctx, strings.TrimSpace(body.Source))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	id, err := s.app.importRuleSet(checked, strings.TrimSpace(body.Group))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":       id,
		"snapshot": s.app.snapshot(),
	})
}

func (s *webServer) coreNotRunningErr(err error) bool {
	if err == nil {
		return false
	}
	_, cerr := s.app.core.Client()
	return cerr != nil && err.Error() == cerr.Error()
}

func (s *webServer) handleRuleSetUpdate(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ID string `json:"id"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	if err := s.app.updateRuleSet(ctx, strings.TrimSpace(body.ID)); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, s.app.snapshot())
}
