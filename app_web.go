package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/user"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/websocket"
)

const (
	webHTTPEnv         = "BOWEL_WEB_HTTP"
	webSocketEnv       = "BOWEL_WEB_SOCKET"
	webSocketModeEnv   = "BOWEL_WEB_SOCKET_MODE"
	webSocketGroupEnv  = "BOWEL_WEB_SOCKET_GROUP"
	webTokenEnv        = "BOWEL_WEB_TOKEN"
	webPrefixEnv       = "BOWEL_WEB_PREFIX"
	webAllowNonLANEnv  = "BOWEL_WEB_ALLOW_NON_LAN"
	defaultWebPrefix   = "/app/bowel"
	defaultSocketMode  = os.FileMode(0o660)
	maxJSONBodyBytes   = 1 << 20 // 1 MiB
)

type webConfig struct {
	HTTPAddr    string
	SocketPath  string
	SocketMode  os.FileMode
	SocketGroup string
	Token       string
	Prefix      string
	AllowNonLAN bool
}

func webConfigFromEnv(getenv func(string) string) webConfig {
	prefix := strings.TrimSpace(getenv(webPrefixEnv))
	if prefix == "" {
		prefix = defaultWebPrefix
	}
	if !strings.HasPrefix(prefix, "/") {
		prefix = "/" + prefix
	}
	prefix = strings.TrimRight(prefix, "/")
	httpAddr := strings.TrimSpace(getenv(webHTTPEnv))
	if httpAddr != "" && !strings.Contains(httpAddr, ":") {
		httpAddr = ":" + httpAddr
	}
	sockMode := defaultSocketMode
	if raw := strings.TrimSpace(getenv(webSocketModeEnv)); raw != "" {
		if parsed, err := strconv.ParseUint(raw, 8, 32); err == nil && parsed > 0 && parsed <= 0o777 {
			sockMode = os.FileMode(parsed)
		}
	}
	allowNonLAN, _ := envBool(getenv(webAllowNonLANEnv))
	return webConfig{
		HTTPAddr:    httpAddr,
		SocketPath:  strings.TrimSpace(getenv(webSocketEnv)),
		SocketMode:  sockMode,
		SocketGroup: strings.TrimSpace(getenv(webSocketGroupEnv)),
		Token:       strings.TrimSpace(getenv(webTokenEnv)),
		Prefix:      prefix,
		AllowNonLAN: allowNonLAN,
	}
}

type unixSockCtxKey struct{}

func withUnixSocket(ctx context.Context) context.Context {
	return context.WithValue(ctx, unixSockCtxKey{}, true)
}

func fromUnixSocket(ctx context.Context) bool {
	v, _ := ctx.Value(unixSockCtxKey{}).(bool)
	return v
}

type wsEnvelope struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

type wsClient struct {
	send chan []byte
}

type webServer struct {
	app *App
	cfg webConfig

	mu      sync.RWMutex
	clients map[*wsClient]struct{}

	srvMu   sync.Mutex
	httpSrv *http.Server
	unixSrv *http.Server
	httpLn  net.Listener
	unixLn  net.Listener

	apiHooks []func(*http.ServeMux)
}

func newWebServer(a *App, cfg webConfig) *webServer {
	if cfg.Prefix == "" {
		cfg.Prefix = defaultWebPrefix
	}
	if !strings.HasPrefix(cfg.Prefix, "/") {
		cfg.Prefix = "/" + cfg.Prefix
	}
	cfg.Prefix = strings.TrimRight(cfg.Prefix, "/")
	return &webServer{
		app:     a,
		cfg:     cfg,
		clients: make(map[*wsClient]struct{}),
	}
}

func (s *webServer) HasClients() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.clients) > 0
}

func (s *webServer) addClient(c *wsClient) {
	s.mu.Lock()
	s.clients[c] = struct{}{}
	s.mu.Unlock()
}

func (s *webServer) removeClient(c *wsClient) {
	s.mu.Lock()
	delete(s.clients, c)
	s.mu.Unlock()
}

func (s *webServer) broadcast(kind string, payload any) {
	s.mu.RLock()
	if len(s.clients) == 0 {
		s.mu.RUnlock()
		return
	}
	b, err := json.Marshal(wsEnvelope{Type: kind, Data: payload})
	if err != nil {
		s.mu.RUnlock()
		return
	}
	for c := range s.clients {
		select {
		case c.send <- b:
		default:
			// Slow consumer: drop oldest pending frame so newer state gets through.
			select {
			case <-c.send:
			default:
			}
			select {
			case c.send <- b:
			default:
			}
		}
	}
	s.mu.RUnlock()
}

func (s *webServer) BroadcastSnapshot(snap Snapshot) { s.broadcast("snapshot", snap) }
func (s *webServer) BroadcastTick(t Tick)            { s.broadcast("tick", t) }

func (s *webServer) Handler() http.Handler {
	mux := http.NewServeMux()
	s.registerAPI(mux)
	mux.Handle("/", s.staticHandler())
	return s.stripPrefix(s.authMiddleware(mux))
}

func (s *webServer) registerAPI(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.Handle("/api/ws", websocket.Server{
		Handshake: checkWSOrigin,
		Handler:   s.handleWS,
	})
	s.registerCoreAPI(mux)
	s.registerRoutesAPI(mux)
	s.registerActivityAPI(mux)
	s.registerProvidersAPI(mux)
	s.registerSettingsAPI(mux)
	s.registerUpdateAPI(mux)
	for _, fn := range s.apiHooks {
		fn(mux)
	}
}

func (s *webServer) handleHealth(w http.ResponseWriter, r *http.Request) {
	userName := strings.TrimSpace(r.Header.Get("X-Trim-Username"))
	if userName == "" {
		userName = strings.TrimSpace(r.Header.Get("X-User-Name"))
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":      true,
		"version": cliVersion(),
		"user":    userName,
		"isAdmin": strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Is-Admin")), "true"),
		"viaUnix": fromUnixSocket(r.Context()),
	})
}

func (s *webServer) handleWS(conn *websocket.Conn) {
	c := &wsClient{send: make(chan []byte, 16)}
	s.addClient(c)
	defer func() {
		s.removeClient(c)
		_ = conn.Close()
	}()

	// Send initial Snapshot + Tick immediately on connect.
	if b, err := json.Marshal(wsEnvelope{Type: "snapshot", Data: s.app.snapshot()}); err == nil {
		_ = websocket.Message.Send(conn, string(b))
	}
	if b, err := json.Marshal(wsEnvelope{Type: "tick", Data: s.app.tick()}); err == nil {
		_ = websocket.Message.Send(conn, string(b))
	}

	done := make(chan struct{})
	go func() {
		defer close(done)
		var discard string
		for {
			if err := websocket.Message.Receive(conn, &discard); err != nil {
				return
			}
		}
	}()

	ping := time.NewTicker(25 * time.Second)
	defer ping.Stop()

	for {
		select {
		case <-done:
			return
		case msg := <-c.send:
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := websocket.Message.Send(conn, string(msg)); err != nil {
				return
			}
		case <-ping.C:
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := websocket.Message.Send(conn, `{"type":"ping"}`); err != nil {
				return
			}
		}
	}
}

func checkWSOrigin(_ *websocket.Config, r *http.Request) error {
	if fromUnixSocket(r.Context()) {
		return nil
	}
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		return nil
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" {
		return errors.New("invalid websocket origin")
	}
	if !strings.EqualFold(u.Host, r.Host) {
		return fmt.Errorf("cross-origin websocket rejected: %s != %s", u.Host, r.Host)
	}
	return nil
}

func (s *webServer) stripPrefix(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		if s.cfg.Prefix != "" && s.cfg.Prefix != "/" {
			if p == s.cfg.Prefix {
				if r.Method == http.MethodGet || r.Method == http.MethodHead {
					target := s.cfg.Prefix + "/"
					if r.URL.RawQuery != "" {
						target += "?" + r.URL.RawQuery
					}
					http.Redirect(w, r, target, http.StatusMovedPermanently)
					return
				}
				r2 := r.Clone(r.Context())
				r2.URL.Path = "/"
				next.ServeHTTP(w, r2)
				return
			}
			if strings.HasPrefix(p, s.cfg.Prefix+"/") {
				r2 := r.Clone(r.Context())
				r2.URL.Path = strings.TrimPrefix(p, s.cfg.Prefix)
				if r2.URL.Path == "" {
					r2.URL.Path = "/"
				}
				next.ServeHTTP(w, r2)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (s *webServer) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if fromUnixSocket(r.Context()) {
			next.ServeHTTP(w, r)
			return
		}
		// Allow static UI assets to load so the browser can render a token prompt on 401 from /api/*.
		if !strings.HasPrefix(r.URL.Path, "/api/") {
			if s.cfg.Token == "" && !s.cfg.AllowNonLAN && !isPrivateRemote(r.RemoteAddr) {
				writeErr(w, http.StatusForbidden, errors.New("access restricted to private network addresses; configure BOWEL_WEB_TOKEN for external access"))
				return
			}
			next.ServeHTTP(w, r)
			return
		}
		if s.cfg.Token != "" {
			got := extractWebToken(r)
			if subtle.ConstantTimeCompare([]byte(got), []byte(s.cfg.Token)) != 1 {
				writeErr(w, http.StatusUnauthorized, errors.New("unauthorized: missing or invalid web token"))
				return
			}
			next.ServeHTTP(w, r)
			return
		}
		if !s.cfg.AllowNonLAN && !isPrivateRemote(r.RemoteAddr) {
			writeErr(w, http.StatusForbidden, errors.New("access restricted to private network addresses; configure BOWEL_WEB_TOKEN for external access"))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func extractWebToken(r *http.Request) string {
	if auth := strings.TrimSpace(r.Header.Get("Authorization")); auth != "" {
		if after, ok := strings.CutPrefix(auth, "Bearer "); ok {
			return strings.TrimSpace(after)
		}
		if after, ok := strings.CutPrefix(auth, "bearer "); ok {
			return strings.TrimSpace(after)
		}
	}
	if q := strings.TrimSpace(r.URL.Query().Get("token")); q != "" {
		return q
	}
	if c, err := r.Cookie("bowel_web_token"); err == nil {
		return strings.TrimSpace(c.Value)
	}
	return ""
}

func isPrivateRemote(remoteAddr string) bool {
	host := remoteAddr
	if h, _, err := net.SplitHostPort(remoteAddr); err == nil {
		host = h
	}
	addr, err := netip.ParseAddr(strings.Trim(host, "[]"))
	if err != nil {
		return false
	}
	addr = addr.Unmap()
	return addr.IsLoopback() || addr.IsPrivate() || addr.IsLinkLocalUnicast()
}

func (s *webServer) staticHandler() http.Handler {
	dist, hasIndex := webDistFS()
	if !hasIndex {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, "/api/") {
				writeErr(w, http.StatusNotFound, errors.New("not found"))
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = io.WriteString(w, `<!doctype html><meta charset="utf-8"><title>Bowel Web UI</title><p>Web UI assets are not built yet. Run <code>npm --prefix web run build</code> and rebuild bowel.</p>`)
		})
	}
	fileServer := http.FileServer(http.FS(dist))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeErr(w, http.StatusNotFound, errors.New("not found"))
			return
		}
		clean := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if clean == "" {
			clean = "index.html"
		}
		if clean != "index.html" {
			if info, err := fs.Stat(dist, clean); err == nil && !info.IsDir() {
				fileServer.ServeHTTP(w, r)
				return
			}
		}
		// Serve index.html with no-cache so upgraded .fpk bundles always load fresh hashed assets.
		b, err := fs.ReadFile(dist, "index.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(b)
	})
}

func (s *webServer) Start() error {
	s.srvMu.Lock()
	defer s.srvMu.Unlock()

	h := s.Handler()
	if s.cfg.SocketPath != "" {
		if err := os.MkdirAll(filepath.Dir(s.cfg.SocketPath), 0o755); err != nil {
			return fmt.Errorf("web unix socket dir: %w", err)
		}
		_ = os.Remove(s.cfg.SocketPath)
		ln, err := net.Listen("unix", s.cfg.SocketPath)
		if err != nil {
			return fmt.Errorf("web unix socket listen %s: %w", s.cfg.SocketPath, err)
		}
		// Restrict socket permissions (default 0660, never world-accessible unless explicitly configured).
		mode := s.cfg.SocketMode
		if mode == 0 {
			mode = defaultSocketMode
		}
		if s.cfg.SocketGroup != "" {
			if grp, err := user.LookupGroup(s.cfg.SocketGroup); err == nil {
				if gid, err := strconv.Atoi(grp.Gid); err == nil {
					_ = os.Chown(s.cfg.SocketPath, -1, gid)
				}
			}
		}
		_ = os.Chmod(s.cfg.SocketPath, mode)
		srv := &http.Server{
			Handler:           h,
			ReadHeaderTimeout: 10 * time.Second,
			ConnContext: func(ctx context.Context, _ net.Conn) context.Context {
				return withUnixSocket(ctx)
			},
		}
		s.unixLn = ln
		s.unixSrv = srv
		go func() {
			if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Printf("web unix: %v", err)
			}
		}()
		log.Printf("web ui: listening on unix:%s (prefix %s)", s.cfg.SocketPath, s.cfg.Prefix)
	}

	if s.cfg.HTTPAddr != "" {
		ln, err := net.Listen("tcp", s.cfg.HTTPAddr)
		if err != nil {
			s.stopLocked()
			return fmt.Errorf("web http listen %s: %w", s.cfg.HTTPAddr, err)
		}
		srv := &http.Server{
			Handler:           h,
			ReadHeaderTimeout: 10 * time.Second,
		}
		s.httpLn = ln
		s.httpSrv = srv
		go func() {
			if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Printf("web http: %v", err)
			}
		}()
		log.Printf("web ui: listening on http://%s", ln.Addr().String())
	}
	return nil
}

func (s *webServer) Stop() {
	s.srvMu.Lock()
	defer s.srvMu.Unlock()
	s.stopLocked()
}

func (s *webServer) stopLocked() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if s.httpSrv != nil {
		_ = s.httpSrv.Shutdown(ctx)
		s.httpSrv = nil
		s.httpLn = nil
	}
	if s.unixSrv != nil {
		_ = s.unixSrv.Shutdown(ctx)
		s.unixSrv = nil
		s.unixLn = nil
	}
	if s.cfg.SocketPath != "" {
		_ = os.Remove(s.cfg.SocketPath)
	}
}

func (a *App) startWeb() {
	cfg := webConfigFromEnv(os.Getenv)
	if cfg.HTTPAddr == "" && cfg.SocketPath == "" {
		return
	}
	ws := newWebServer(a, cfg)
	if err := ws.Start(); err != nil {
		log.Println("web:", err)
		return
	}
	a.mu.Lock()
	a.web = ws
	a.mu.Unlock()
}

func (a *App) stopWeb() {
	a.mu.Lock()
	ws := a.web
	a.web = nil
	a.mu.Unlock()
	if ws != nil {
		ws.Stop()
	}
}

func (a *App) webRef() *webServer {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.web
}

func (a *App) webHasClients() bool {
	if ws := a.webRef(); ws != nil {
		return ws.HasClients()
	}
	return false
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, err error) {
	msg := "unknown error"
	if err != nil {
		msg = err.Error()
	}
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(r *http.Request, dst any) error {
	defer r.Body.Close()
	lim := io.LimitReader(r.Body, maxJSONBodyBytes)
	dec := json.NewDecoder(lim)
	if err := dec.Decode(dst); err != nil {
		return fmt.Errorf("invalid JSON body: %w", err)
	}
	return nil
}
