# Bowel fnOS Native `.fpk` Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Package Bowel's existing Go backend (`bowel daemon` + `mihomo`) with an embedded Paper-theme Web UI into native, zero-Docker fnOS `.fpk` plugins for both `x86` (`amd64` v1) and `arm` (`arm64`).

**Architecture:** Add a lightweight Go HTTP/WebSocket server (`app_web*.go`) hooked into `App.emit()`, `App.onTick()`, and `App.pollEvery()` using zero new Go dependencies (`net/http` + existing `golang.org/x/net/websocket`). Build a React + TypeScript + Vite frontend in `web/` that replicates Bowel's Paper design tokens and 5 core views, embed `web/dist` into `bowel`, and assemble dual-arch `.fpk` packages from `fnos/template/` via `scripts/build-fnos.sh`.

**Tech Stack:** Go 1.27 (`CGO_ENABLED=0`, `net/http`, `golang.org/x/net/websocket`, `embed`), React 19, TypeScript, Vite, Vitest, Bash (`fnpack` + tar.gz fallback).

**Spec:** [docs/superpowers/specs/2026-12-24-fnos-plugin-design.md](../specs/2026-12-24-fnos-plugin-design.md)

## Global Constraints

- Zero Docker runtime dependency; single `.fpk` per architecture (`x86` with `MIHOMO_VARIANT=v1` and `arm` with `arm64`).
- Zero new Go module dependencies in `go.mod` (use stdlib `net/http` and already-required `golang.org/x/net/websocket`).
- Keep all existing desktop/mobile/Docker builds and `go test ./...` passing without requiring `web/dist` to be prebuilt (default `go:embed` placeholder or safe fallback).
- Every frontend asset, REST call, and WebSocket connection MUST use relative paths so both `/` (standalone port `:7898`) and `/app/bowel/` (fnOS gateway iframe via `app.sock`) work identically.
- `.fpk` JSON config files (`config/privilege`, `config/resource`, `app/ui/config`) MUST be strict JSON with zero comments; `config/privilege` MUST use `{"defaults":{"run-as":"root"}}`.
- Every `.fpk` MUST bundle `LICENSE`, `PACKAGING-EXCEPTION.md`, and `mihomo` GPL-3.0 notices under `app/licenses/`.
- Visual fidelity MUST copy the exact Paper light/dark CSS tokens verbatim from `docs/design/index.html` (`--paper: #f6f4ef` / `#171615`, `--accent: #7a9e00` / `#ddfb4c`, `--route-*`, etc.) and use `tabular-nums` for metrics.

## Review Focus

- **RF1 (Auth & Network Boundary):** Requests via standalone TCP port with missing/wrong `BOWEL_WEB_TOKEN` (when configured) or from non-private IPs (when no token is configured) MUST return HTTP `401`/`403` JSON error, while requests arriving over the fnOS Unix Domain Socket (`app.sock`) MUST be trusted and pass gateway headers (`X-User-Name`, `X-Is-Admin`). -> Pinned in Task 1.
- **RF2 (Prefix & Relative Path Parity):** Serving static files, `api/*` endpoints, and WebSocket `api/ws` under both `/` and `/app/bowel/` MUST succeed identically; frontend WS URL builder MUST derive `ws://`/`wss://` relative to `window.location` path prefix. -> Pinned in Task 1 and Task 4.
- **RF3 (Idle CPU Conservation & Immediate Sync):** With zero WebSocket clients connected, `pollEvery()` MUST return `5s` and `emit()` MUST skip snapshot hashing; upon WebSocket connect, the client MUST immediately receive initial `snapshot` + `tick` messages and switch polling to `1s`, reverting to `5s` on disconnect. -> Pinned in Task 1.
- **RF4 (Port 53 Conflict Diagnostics):** When UDP or TCP port 53 is occupied by another listener (e.g. `systemd-resolved`), `GET api/diagnostics` MUST report `port53Busy: true` with conflict details without crashing or breaking non-gateway features. -> Pinned in Task 2.
- **RF5 (Safe Mutation & Backup Validation):** Invalid partial `POST api/settings` payloads (out-of-range port, duplicate `extraPorts`, invalid CIDR) and corrupted/wrong-password `POST api/backup/import` uploads MUST return HTTP `400` with `{ "error": "..." }` and leave saved `settings.json` untouched. -> Pinned in Task 3.

---

### Task 1: Go Embedded Web Server, Dual Listener, Auth/Prefix Middleware & Live WebSocket Hub

**Files:**
- Create: `webembed.go`
- Create: `web/dist/.gitkeep`
- Create: `app_web.go`
- Create: `app_web_test.go`
- Modify: `app.go` (add `web *webServer` field on `App`, hook `emit()`, `onTick()`, `pollEvery()`)
- Modify: `app_daemon.go` (start web server in `startHeadless()` when `BOWEL_WEB_HTTP` or `BOWEL_WEB_SOCKET` is set)
- Modify: `app_quit.go` (stop web server in `shutdown()`)

**Interfaces:**
- Consumes: `App.snapshot() Snapshot`, `App.tick() Tick`, `App.emit()`, `App.onTick()`, `App.pollEvery() time.Duration`, `golang.org/x/net/websocket`.
- Produces:
  - `type webServer struct` with `newWebServer(a *App, cfg webConfig) *webServer`, `(*webServer).Handler() http.Handler`, `(*webServer).Start() error`, `(*webServer).Stop()`, `(*webServer).HasClients() bool`, `(*webServer).BroadcastSnapshot(s Snapshot)`, `(*webServer).BroadcastTick(t Tick)`
  - `type webConfig struct { HTTPAddr, SocketPath, Token, Prefix string; AllowNonLAN bool }`
  - `webConfigFromEnv(getenv func(string) string) webConfig` reading `BOWEL_WEB_HTTP`, `BOWEL_WEB_SOCKET`, `BOWEL_WEB_TOKEN`, `BOWEL_WEB_PREFIX` (default `"/app/bowel"`)
  - Helper functions in `app_web.go`: `writeJSON(w http.ResponseWriter, status int, v any)`, `writeErr(w http.ResponseWriter, status int, err error)`, `decodeJSON(r *http.Request, dst any) error`
  - Registration hook `(*webServer).registerAPI(mux *http.ServeMux)` extended by Tasks 2 and 3.

- [ ] **Step 1: Write failing tests in `app_web_test.go`**

```go
package main

// Tests to write:
// 1. TestWebPrefixAndAuth:
//    - Request over TCP from public IP (RemoteAddr "203.0.113.5:12345") with no token -> 403 JSON error.
//    - Request over TCP from private IP ("192.168.1.10:12345") with Token="secret123" and missing header -> 401.
//    - Request over TCP with "Authorization: Bearer secret123" -> 200 on both "/api/health" and "/app/bowel/api/health".
//    - Request tagged as Unix socket (via context key from ConnContext) without token and with X-User-Name="admin" -> 200 on "/app/bowel/api/health".
// 2. TestWebSocketHubAndIdlePolling:
//    - New test App with webServer started on httptest.NewServer.
//    - Before WS connect: a.webHasClients() == false and a.pollEvery() == 5*time.Second.
//    - Connect via websocket.Dial to "/app/bowel/api/ws": immediately receives frame type=="snapshot" and frame type=="tick".
//    - While connected: a.webHasClients() == true and a.pollEvery() == time.Second.
//    - Calling ws.BroadcastSnapshot(...) and ws.BroadcastTick(...) delivers updated JSON frames.
//    - Close WS client -> a.webHasClients() returns false within 500ms and a.pollEvery() == 5*time.Second.
// 3. TestWebUnixSocketListener:
//    - Start webServer with SocketPath in t.TempDir() + "/app.sock" and empty HTTPAddr.
//    - Dial Unix socket with http.Client custom DialContext, GET "http://unix/app/bowel/api/health" -> 200.
//    - Stop() removes the socket file cleanly.
```

- [ ] **Step 2: Run tests to verify failure**

Run: `go test -run "TestWeb" -v .`
Expected: FAIL (`undefined: webServer`, `undefined: webConfig`)

- [ ] **Step 3: Create `webembed.go` and placeholder `web/dist/.gitkeep`**

Create `web/dist/.gitkeep` (empty file) and `webembed.go` using `//go:embed all:web/dist` returning an `fs.FS` rooted at `web/dist`, plus a fallback HTML notice when `index.html` is absent (for dev/test builds before `npm run build`).

- [ ] **Step 4: Implement `app_web.go` and wire hooks in `app.go`, `app_daemon.go`, `app_quit.go`**

In `app_web.go`:
- Implement `webConfigFromEnv`, `webServer`, `webHub` (mutex-protected set of active `*wsClient` channels with non-blocking drop-oldest / buffered send so slow browsers never stall `App.emit()`).
- Implement `stripPrefix` middleware handling both `/` and `cfg.Prefix` (e.g. `/app/bowel` and `/app/bowel/`).
- Implement `authMiddleware` checking `fromUnixSocket(r.Context())` first (trusting fnOS gateway), otherwise enforcing `cfg.Token` (via `Authorization: Bearer`, `?token=`, or `bowel_web_token` cookie) when set, or private/loopback IP check (`netip.Addr.IsPrivate() || IsLoopback() || IsLinkLocalUnicast()`) when no token is set.
- Implement `GET api/health` returning `{"ok":true,"version":...,"user":...}` and `GET api/ws` via `golang.org/x/net/websocket.Server` (setting `Handshake: nil` to accept same-origin and gateway-proxied origins safely while already gated by `authMiddleware`).
- Serve static files from `webDistFS()` with SPA fallback to `index.html` for non-`/api/` paths.
- In `app.go`: add `web *webServer` to `App`; add `func (a *App) webHasClients() bool`; update `emit()` to check `shown := a.ui != nil || a.tray != nil || a.webHasClients()` and call `a.web.BroadcastSnapshot(s)`; update `onTick()` to call `a.web.BroadcastTick(t)`; update `pollEvery()` to return `time.Second` when `a.webHasClients()`.
- In `app_daemon.go`: start `a.startWeb()` in `startHeadless()`.
- In `app_quit.go`: call `a.stopWeb()` in `shutdown()`.

- [ ] **Step 5: Run tests to verify pass**

Run: `go test -run "TestWeb" -v . && go test -run "TestDaemon|TestContainer" .`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add webembed.go web/dist/.gitkeep app_web.go app_web_test.go app.go app_daemon.go app_quit.go
git commit -m "feat(web): add embedded HTTP/WS server with fnOS socket and prefix support"
```

---

### Task 2: Go Web API — State, NAS Diagnostics (Port 53 / TUN / Root), Mode, Takeover & Gateway

**Files:**
- Create: `app_web_diag.go`
- Create: `app_web_api.go`
- Create: `app_web_api_test.go`
- Modify: `app_web.go` (invoke `registerCoreAPI(mux)` inside `registerAPI`)

**Interfaces:**
- Consumes: `webServer`, `writeJSON`, `writeErr`, `decodeJSON` from Task 1; `App.snapshot()`, `App.tick()`, `App.setMode(string)`, `App.setTakeover(bool)`, `App.setTun(bool)`, `App.setLan(bool)`, `App.setGateway(bool)`, `App.setGatewayAuto(bool)`, `App.checkDHCP()`, `App.planDevice(string, string)`, `App.setDeviceRoute(deviceChange)`.
- Produces:
  - `type Diagnostics struct { IsRoot bool; TunDevice bool; TunPath string; Port53Busy bool; Port53Detail string; WebHTTP string; WebSocket string; MCP map[string]any; Arch string; OS string }`
  - `checkPort53(addr string) (busy bool, detail string)` (injectable probe func `probePort53` for deterministic testing)
  - Endpoints:
    - `GET api/snapshot` -> `Snapshot`
    - `GET api/tick` -> `Tick`
    - `GET api/diagnostics` -> `Diagnostics`
    - `POST api/mode` (`{"mode":"rule"|"global"|"direct"}`) -> `Snapshot`
    - `POST api/takeover` (`{"on":bool}`) -> `Snapshot`
    - `POST api/tun` (`{"on":bool}`) -> `Snapshot`
    - `POST api/lan` (`{"on":bool}`) -> `Snapshot`
    - `POST api/gateway` (`{"on":bool}`) -> `Snapshot`
    - `POST api/gateway/auto` (`{"on":bool}`) -> `Snapshot`
    - `POST api/gateway/dhcp-check` -> `{"servers":[]string}`
    - `POST api/gateway/device-route` (`{"device":string,"route":string}`) -> `{"device":DeviceView,"closed":int}`

- [ ] **Step 1: Write failing tests in `app_web_api_test.go`**

```go
package main

// Tests to write:
// 1. TestWebDiagnosticsPort53Conflict (RF4):
//    - Bind an ephemeral local UDP/TCP listener or override port53ProbeAddr to a busy local port.
//    - GET /api/diagnostics -> 200, Diagnostics.Port53Busy == true and Port53Detail != "".
//    - Close listener -> GET /api/diagnostics -> Port53Busy == false.
// 2. TestWebCoreEndpoints:
//    - GET /api/snapshot -> 200 valid JSON with Mode and Version.
//    - GET /api/tick -> 200 valid JSON.
//    - POST /api/mode with {"mode":"global"} -> 200 and Snapshot.Mode == "global".
//    - POST /api/mode with {"mode":"invalid"} -> 400 JSON error.
//    - POST /api/lan with {"on":true} -> 200 and Snapshot.Takeover.Lan == true.
//    - POST /api/gateway/device-route with unknown device -> 400 JSON error.
```

- [ ] **Step 2: Run tests to verify failure**

Run: `go test -run "TestWebDiagnostics|TestWebCoreEndpoints" -v .`
Expected: FAIL

- [ ] **Step 3: Implement `app_web_diag.go` and `app_web_api.go`**

In `app_web_diag.go`:
- Implement `collectDiagnostics(a *App) Diagnostics`: checks `os.Geteuid() == 0`, `os.Stat("/dev/net/tun")`, attempts non-destructive UDP/TCP listen check on `:53` (skipped/marked owned when `a.gatewayOn(s)` is already serving DNS) plus Linux `/proc/net/udp` / `ss` / `systemd-resolved` hint when port 53 is in use, plus `mcpHTTPView()`, `runtime.GOOS`, `runtime.GOARCH`.
In `app_web_api.go`:
- Register all endpoints listed in Interfaces, returning updated `Snapshot` (or structured response) on success and `400`/`500` JSON errors on failure.

- [ ] **Step 4: Run tests to verify pass**

Run: `go test -run "TestWeb" -v .`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app_web.go app_web_diag.go app_web_api.go app_web_api_test.go
git commit -m "feat(web): add core status, NAS diagnostics, mode and gateway APIs"
```

---

### Task 3: Go Web API — Routes, Nodes, Rules, Activity, Providers, Settings & Backup

**Files:**
- Create: `app_web_routes.go`
- Create: `app_web_activity.go`
- Create: `app_web_providers.go`
- Create: `app_web_settings.go`
- Create: `app_web_routes_test.go`
- Create: `app_web_settings_test.go`
- Modify: `app_web.go` (invoke `registerRoutesAPI`, `registerActivityAPI`, `registerProvidersAPI`, `registerSettingsAPI`)

**Interfaces:**
- Consumes: `webServer`, `writeJSON`, `writeErr`, `decodeJSON` from Task 1; existing `*App` methods in `app.go`, `app_routing.go`, `app_rulesets.go`, `app_bandwidth.go`, `app_imported.go`, `app_backup.go`, `app_mcp_groups.go`, `app_mcp_http.go`.
- Produces HTTP endpoints:
  - Routes & Rules (`app_web_routes.go`):
    - `POST api/routes/select` (`{"route":string,"node":string}`)
    - `POST api/routes/test` (`{"route":string}`)
    - `POST api/routes/lock` (`{"route":string,"locked":bool}`)
    - `POST api/routes/create` (`{"name":string,"color":string}`)
    - `POST api/routes/rename` (`{"route":string,"name":string}`)
    - `POST api/routes/delete` (`{"route":string}`)
    - `POST api/routes/reorder` (`{"order":[]string}`)
    - `POST api/routes/policy` (`{"route":string,"policy":routes.Policy}`)
    - `POST api/routes/targets` (`{"route":string,"targets":[]routes.Target}`)
    - `POST api/nodes/hide` (`{"nodes":[]string,"hide":bool}`)
    - `POST api/nodes/download-test` (`{"route":string,"nodes":[]string}`)
    - `POST api/routing/source` (`{"provider":string,"below":bool}`)
    - `POST api/imported/select` (`{"group":string,"member":string}`)
    - `POST api/rules/add` (`routes.UserRule`) -> `{"closed":int,"snapshot":Snapshot}`
    - `POST api/rules/remove` (`routes.UserRule`) -> `{"closed":int,"snapshot":Snapshot}`
    - `POST api/rulesets/check` (`{"source":string}`) -> `*ruleset.Checked`
    - `POST api/rulesets/import` (`{"source":string,"group":string}`) -> `{"id":string,"snapshot":Snapshot}`
    - `POST api/rulesets/update` (`{"id":string}`) -> `Snapshot`
  - Activity (`app_web_activity.go`):
    - `GET api/connections` -> `[]Conn`
    - `POST api/connections/close` (`{"ids":[]string}`) -> `{"closed":int}`
    - `GET api/logs` (query `after=<int64>`) -> `[]LogLine`
  - Providers (`app_web_providers.go`):
    - `POST api/providers/add` (`{"input":string,"name":string}`) -> `ProviderView`
    - `POST api/providers/upload` (`{"name":string,"content":string}`) -> `ProviderView`
    - `POST api/providers/update` (`{"id":string}`) -> `Snapshot`
    - `POST api/providers/update-all` -> `Snapshot`
    - `POST api/providers/test` (`{"id":string,"route":string}`) -> `Snapshot`
    - `POST api/providers/toggle` (`{"id":string,"enabled":bool}`) -> `Snapshot`
    - `POST api/providers/rename` (`{"id":string,"name":string}`) -> `Snapshot`
    - `POST api/providers/auto-update` (`{"id":string,"minutes":int}`) -> `Snapshot`
    - `POST api/providers/delete` (`{"id":string}`) -> `Snapshot`
  - Settings, Maintenance & Backup (`app_web_settings.go`):
    - `POST api/settings` (JSON merge patch onto `settings.Settings`, validated via `next.Validate()` before saving) -> `Snapshot`
    - `POST api/dns/flush` -> `{"ok":true}`
    - `POST api/geo/update` -> `{"ok":true}`
    - `GET api/mcp` -> `{"http":map[string]any,"token":string,"policy":string}`
    - `POST api/backup/export` (`{"password":string}`) -> `application/octet-stream` downloadable `.bowel` file
    - `POST api/backup/import` (multipart/form-data `file`, `password`, `mode`=`replace|merge`) -> `Snapshot`
    - `POST api/backup/undo` -> `Snapshot`

- [ ] **Step 1: Write failing tests in `app_web_routes_test.go` and `app_web_settings_test.go`**

```go
// app_web_routes_test.go:
// - TestWebRoutesCRUDAndRules:
//   - Create custom route group -> appears in Snapshot.Routes.
//   - Rename, reorder, update policy, delete custom route group -> reflected in Snapshot.
//   - Add user rule (domain "example.com" -> route "ai") and remove it -> Snapshot.Settings.Rules updates.
//   - GET /api/connections and GET /api/logs?after=0 -> 200 JSON arrays.
// - TestWebProvidersUploadAndManage:
//   - POST /api/providers/upload with minimal valid Clash YAML containing 1 proxy -> 200 ProviderView with Nodes==1.
//   - Toggle enabled=false, rename, set auto-update=60, delete -> verified in Snapshot.Providers.

// app_web_settings_test.go (RF5):
// - TestWebSettingsValidationPreservesDisk:
//   - POST /api/settings with {"mixedPort": 99999} -> 400 JSON error; settings.json on disk unchanged.
//   - POST /api/settings with duplicate extraPorts [{"port":7899,"route":"ai"}] -> 400 JSON error; unchanged.
//   - POST /api/settings with {"lanAllowedIps": ["not-a-cidr"]} -> 400 JSON error; unchanged.
//   - POST /api/settings with valid {"mixedPort": 7909, "appearance": "dark"} -> 200 Snapshot with updated values.
// - TestWebBackupExportAndInvalidImport (RF5):
//   - POST /api/backup/export with password "pass" -> 200 non-empty binary payload.
//   - POST /api/backup/import with corrupted bytes -> 400 JSON error; settings unchanged.
//   - POST /api/backup/import with exported bytes and wrong password -> 400 JSON error; settings unchanged.
//   - POST /api/backup/import with exported bytes and "pass" -> 200 Snapshot with CanUndoImport == true.
```

- [ ] **Step 2: Run tests to verify failure**

Run: `go test -run "TestWebRoutes|TestWebProviders|TestWebSettings|TestWebBackup" -v .`
Expected: FAIL

- [ ] **Step 3: Implement `app_web_routes.go`, `app_web_activity.go`, `app_web_providers.go`, `app_web_settings.go`**

- For `POST api/settings`: decode raw JSON object onto a copy of `a.settings.Get()` (filtering out read-only/internal keys), call `next.Validate()` BEFORE `a.updateSettings(...)`, returning `400` on validation failure.
- For `POST api/providers/upload`: write uploaded YAML bytes to a temporary file inside `a.dataDir` (cleaned up on defer) or call `a.providers.AddFileBytes` / `a.afterProviderAdded`, reusing Bowel's validation.
- For `POST api/backup/export` & `import`: use temp files inside `os.MkdirTemp("", "bowel-web-backup-*")` with `a.exportConfig` and `a.importConfigMode`, always cleaning up temp files.
- Limit request body sizes (`http.MaxBytesReader`: 1 MiB for JSON, 20 MiB for YAML/backup uploads).

- [ ] **Step 4: Run tests to verify pass**

Run: `go test -run "TestWeb" -v .`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add app_web.go app_web_routes.go app_web_activity.go app_web_providers.go app_web_settings.go app_web_routes_test.go app_web_settings_test.go
git commit -m "feat(web): add routes, activity, providers, settings and backup APIs"
```

---

### Task 4: Web Frontend Scaffold, Paper Design Tokens, Relative API/WS Client & App Shell

**Files:**
- Create: `web/package.json`
- Create: `web/tsconfig.json`
- Create: `web/vite.config.ts`
- Create: `web/index.html`
- Create: `web/src/styles/tokens.css`
- Create: `web/src/styles/base.css`
- Create: `web/src/types/bowel.ts`
- Create: `web/src/api/client.ts`
- Create: `web/src/api/client.test.ts`
- Create: `web/src/state/store.tsx`
- Create: `web/src/state/store.test.ts`
- Create: `web/src/components/Titlebar.tsx`
- Create: `web/src/components/IssueModal.tsx`
- Create: `web/src/components/Toast.tsx`
- Create: `web/src/components/FlagIcon.tsx`
- Create: `web/src/App.tsx`
- Create: `web/src/main.tsx`

**Interfaces:**
- Consumes: All REST & WS endpoints defined in Tasks 1–3.
- Produces:
  - `resolveApiUrl(path: string, loc?: LocationLike): string` and `resolveWsUrl(path: string, loc?: LocationLike): string` (relative to directory base so `/app/bowel/` -> `/app/bowel/api/ws` and `/` -> `/api/ws`).
  - `api` typed client (`getSnapshot`, `getDiagnostics`, `setMode`, `setTakeover`, `setTun`, `setLan`, `setGateway`, `setGatewayAuto`, `checkDHCP`, `setDeviceRoute`, `selectNode`, `testRoute`, `setRouteLock`, `createRoute`, `renameRoute`, `deleteRoute`, `reorderRoutes`, `setRoutePolicy`, `hideNodes`, `downloadTest`, `setRoutingSource`, `selectImportedMember`, `addRule`, `removeRule`, `checkRuleSet`, `importRuleSet`, `updateRuleSet`, `getConnections`, `closeConnections`, `getLogs`, `addProvider`, `uploadProvider`, `updateProvider`, `updateAllProviders`, `testProvider`, `toggleProvider`, `renameProvider`, `setProviderAutoUpdate`, `deleteProvider`, `updateSettings`, `flushDNS`, `updateGeo`, `getMCP`, `exportBackup`, `importBackup`, `undoImport`).
  - `useBowel()` React context hook exposing `{ snapshot, tick, diagnostics, history, connected, authRequired, setToken, toast, notify, runAction, refresh }`.
  - `web/vite.config.ts` with `base: './'` (strictly relative asset URLs) and `build.outDir: 'dist'`.

- [ ] **Step 1: Initialize `web/` project config and copy exact Paper tokens**

Create `web/package.json` (React 19, Vite 6, TypeScript 5, Vitest), `web/vite.config.ts` (`base: './'`, dev proxy to `127.0.0.1:7898`), `web/tsconfig.json`, and `web/src/styles/tokens.css` copying the exact `:root`, `[data-theme="light"]`, `[data-theme="dark"]`, `--accent`, and `--route-*` values from `docs/design/index.html`.
Run `npm --prefix web install` (or `pnpm --dir web install`).

- [ ] **Step 2: Write failing unit tests in `web/src/api/client.test.ts` and `web/src/state/store.test.ts`**

```ts
// client.test.ts (RF2):
// - resolveApiUrl('api/snapshot', { origin: 'http://nas:5666', pathname: '/app/bowel/' }) === 'http://nas:5666/app/bowel/api/snapshot'
// - resolveApiUrl('api/snapshot', { origin: 'http://nas:5666', pathname: '/app/bowel' }) === 'http://nas:5666/app/bowel/api/snapshot'
// - resolveApiUrl('api/snapshot', { origin: 'http://nas:7898', pathname: '/' }) === 'http://nas:7898/api/snapshot'
// - resolveWsUrl('api/ws', { protocol: 'https:', host: 'nas.example', pathname: '/app/bowel/' }) === 'wss://nas.example/app/bowel/api/ws'
// - resolveWsUrl('api/ws', { protocol: 'http:', host: '192.168.1.2:7898', pathname: '/' }) === 'ws://192.168.1.2:7898/api/ws'

// store.test.ts:
// - appendTrafficPoint caps ring buffer at 90 samples and preserves down/up order.
// - formatRate(1536) === '1.5 KB/s', formatBytes(1073741824) === '1.00 GB'.
```

- [ ] **Step 3: Run tests to verify failure**

Run: `npm --prefix web test -- --run`
Expected: FAIL

- [ ] **Step 4: Implement `types/bowel.ts`, `api/client.ts`, `state/store.tsx`, `Titlebar.tsx`, `IssueModal.tsx`, `Toast.tsx`, `FlagIcon.tsx`, `App.tsx`**

- `FlagIcon.tsx` loads SVGs cleanly (copy/import `assets/flags/*.svg` via Vite glob or static asset map with emoji fallback).
- `Titlebar.tsx` replicates Bowel's 50px top bar: left Bowel mark + NAS badge, centered segmented ink-pill tabs (`今日` / `路由` / `活动` / `订阅` / `设置`), right live health pill (`state-mini` with green/amber/red/grey dot, clickable to open `IssueModal`) + theme toggle; responsive bottom tab bar on narrow viewports (`<720px`).
- `App.tsx` applies `data-theme` (`light`/`dark`/system media query) and custom `--accent` from `snapshot.settings`, plus a clean Token prompt overlay if the backend returns `401` on standalone TCP port.

- [ ] **Step 5: Run tests and production build**

Run: `npm --prefix web test -- --run && npm --prefix web run build`
Expected: PASS, `web/dist/index.html` generated with relative `./assets/...` links.

- [ ] **Step 6: Commit**

```bash
git add web/
git commit -m "feat(web-ui): scaffold React Paper design system, API/WS client and app shell"
```

---

### Task 5: Web Frontend — 今日 (Home Dashboard) & 路由 (Routes, Node Picker, Rules & Rule Sets)

**Files:**
- Create: `web/src/pages/HomePage.tsx`
- Create: `web/src/pages/RoutesPage.tsx`
- Create: `web/src/components/TrafficChart.tsx`
- Create: `web/src/components/NodePicker.tsx`
- Create: `web/src/components/RulesPanel.tsx`
- Create: `web/src/pages/routesHelpers.ts`
- Create: `web/src/pages/routesHelpers.test.ts`
- Modify: `web/src/App.tsx` (mount `HomePage` and `RoutesPage`)

**Interfaces:**
- Consumes: `useBowel()` and `api` from Task 4.
- Produces:
  - `HomePage`: Breaking issue banner (`Snapshot.Issue`), Hero Exit card (active hero route flag, country/city/IP/ASN, delay & stability bars, quick node drawer, latency test), Mode & Entry/Gateway card (Rule/Global/Direct pills, proxy port + LAN copy button, TUN toggle, Gateway toggle, Port 53 conflict warning badge from `Diagnostics`), 90s SVG `TrafficChart` (down/up rates, today/month totals, active connections), Route Overview list with share bars and inline quick node switch, Recent Events stream (`Tick.Notes` / `Tick.Events`).
  - `RoutesPage`: Bowel Routes vs Imported Provider Config switcher; Route Groups list (create, rename, delete, reorder up/down, strategy selector: `auto` / `order` / `fixed` / `download`, exit lock toggle, latency test); `NodePicker` drawer/panel (search, provider filter, region chips, sort by delay/ping/name, hide/unhide, download speed test); `RulesPanel` (custom user rules add/remove + rule sets check/import/update).
  - Pure helper module `routesHelpers.ts`: `filterAndSortNodes(nodes, routeId, opts)`, `groupRegions(nodes)`.

- [ ] **Step 1: Write failing unit tests in `web/src/pages/routesHelpers.test.ts`**

```ts
// routesHelpers.test.ts:
// - filterAndSortNodes filters by query, providerId, and region country code; sorts tested delays ascending before failed (delay===0) and untested nodes.
// - groupRegions aggregates unique country codes with counts sorted descending.
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npm --prefix web test -- --run`
Expected: FAIL

- [ ] **Step 3: Implement `routesHelpers.ts`, `TrafficChart.tsx`, `NodePicker.tsx`, `RulesPanel.tsx`, `HomePage.tsx`, `RoutesPage.tsx`**

Match `prototype/index.html`, `prototype/groups.html`, and `docs/design/index.html` visual hierarchy, spacing, typography (`tabular-nums`), and Paper card hairlines (`1px solid var(--hair)`).

- [ ] **Step 4: Run tests, typecheck and build**

Run: `npm --prefix web test -- --run && npm --prefix web run typecheck && npm --prefix web run build`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add web/src/
git commit -m "feat(web-ui): implement Home dashboard and Routes/Nodes/Rules pages"
```

---

### Task 6: Web Frontend — 活动 (Activity), 订阅 (Providers) & 设置 (Settings)

**Files:**
- Create: `web/src/pages/ActivityPage.tsx`
- Create: `web/src/pages/activityHelpers.ts`
- Create: `web/src/pages/activityHelpers.test.ts`
- Create: `web/src/pages/ProvidersPage.tsx`
- Create: `web/src/pages/SettingsPage.tsx`
- Create: `web/src/pages/settingsHelpers.ts`
- Create: `web/src/pages/settingsHelpers.test.ts`
- Modify: `web/src/App.tsx` (mount `ActivityPage`, `ProvidersPage`, `SettingsPage`)

**Interfaces:**
- Consumes: `useBowel()` and `api` from Task 4.
- Produces:
  - `activityHelpers.ts`: `filterConnections(conns, { query, status, route })`, `foldConsecutiveLogs(logs)` (merges identical consecutive `level+text` entries with `count`).
  - `ActivityPage`: Sub-tabs (`连接` / `日志` / `网关设备`):
    - Connections: live 1s refresh while visible, filter bar, close one / close all, expandable row showing chain (`source -> rule -> route -> chain -> host:port`, red error/why block when failed/blocked) and one-click "让它走…" rule creation modal/menu.
    - Logs: incremental `after` polling, level filter (`all`/`error`/`warning`/`info`/`debug`), consecutive-line folding badge (`×N`), pause/resume.
    - Gateway Devices: `Snapshot.Devices` table showing IP/MAC/name/via(`auto`|`manual`)/online/traffic and per-device route selector (`默认规则` / `绕过` / `<route>`).
  - `ProvidersPage`: Add Provider modal (Subscription URL / Node links / YAML file upload), Provider cards with enabled toggle, node count, usage/expiry progress bar & warning badge, refresh single/all, latency test, rename, auto-update interval, use-imported-routing toggle, delete with confirmation.
  - `SettingsPage` + `settingsHelpers.ts`: Live search filter across sections:
    - Proxy & Ports (`mixedPort`, `allowLan`, `lanAllowedIps`, `extraPorts` editor, `bypass`);
    - TUN & Gateway (`tun`, `tunStack`, `gateway`, live checklist: Root / `/dev/net/tun` / Forwarding / DNS 53 / Port 53 conflict guide, `gatewayAuto` DHCP + conflict probe button);
    - Core & DNS (`logLevel`, `testUrl`, Flush DNS, Update Geo);
    - Appearance (`language`, `appearance`, `accent`);
    - MCP HTTP (URL, Token reveal/copy, `mcpPolicy` `allow`/`deny`);
    - Backup & Restore (Export encrypted `.bowel` download, Import file upload with replace/merge + password, Undo Import).
    - Desktop-only settings (system proxy, tray, hotkeys, dev tools, auto-update) explicitly excluded.

- [ ] **Step 1: Write failing unit tests in `activityHelpers.test.ts` and `settingsHelpers.test.ts`**

```ts
// activityHelpers.test.ts:
// - foldConsecutiveLogs merges 3 consecutive identical lines into 1 entry with count===3, leaving non-adjacent duplicates separate.
// - filterConnections filters by status ("failed"), route ("ai"), and host/app/source substring case-insensitively.

// settingsHelpers.test.ts:
// - matchesSettingsQuery matches Chinese & English section keywords (e.g. "53", "dhcp", "extraPorts", "mcp", "备份").
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npm --prefix web test -- --run`
Expected: FAIL

- [ ] **Step 3: Implement `activityHelpers.ts`, `ActivityPage.tsx`, `ProvidersPage.tsx`, `settingsHelpers.ts`, `SettingsPage.tsx`, and wire into `App.tsx`**

- [ ] **Step 4: Run tests, typecheck and build**

Run: `npm --prefix web test -- --run && npm --prefix web run typecheck && npm --prefix web run build`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add web/src/
git commit -m "feat(web-ui): implement Activity, Providers and Settings pages"
```

---

### Task 7: fnOS `.fpk` Template, Lifecycle Scripts & Dual-Arch (`x86` + `arm`) Build Pipeline

**Files:**
- Create: `fnos/template/manifest`
- Create: `fnos/template/config/privilege`
- Create: `fnos/template/config/resource`
- Create: `fnos/template/cmd/main`
- Create: `fnos/template/app/ui/config`
- Create: `fnos/template/ICON.PNG`
- Create: `fnos/template/ICON_256.PNG`
- Create: `fnos/template/app/ui/images/icon_64.png`
- Create: `fnos/template/app/ui/images/icon_256.png`
- Create: `scripts/build-fnos.sh`
- Create: `fnos_package_test.go`

**Interfaces:**
- Consumes: `web/dist` (built by `npm --prefix web run build`), `scripts/fetch-core.sh`, `resources/icon.png`, `LICENSE`, `PACKAGING-EXCEPTION.md`, `mygo.json` version.
- Produces:
  - Strict fnOS `.fpk` template in `fnos/template/`:
    - `manifest`: `appname = bowel`, `version = __VERSION__`, `display_name = Bowel`, `desc = 原生 mihomo 代理与旁路由网关（内置 Web 控制台）`, `arch` / `platform = __PLATFORM__`, `source = thirdparty`, `maintainer = Bowel Community`, `desktop_uidir = ui`, `desktop_appname = bowel`, `service_port = 7898`
    - `config/privilege`: `{"defaults":{"run-as":"root"}}`
    - `config/resource`: `{}`
    - `app/ui/config`: `iframe` entry pointing to `gatewayPrefix: "/app/bowel"`, `gatewaySocket: "app.sock"`, `url: "/app/bowel"`, `allUsers: false` (admin-only by default for proxy/gateway safety)
    - `cmd/main`: POSIX sh/bash script implementing `start`, `stop`, `status` with PID file `${TRIM_PKGVAR}/bowel.pid`, log file `${TRIM_PKGVAR}/bowel.log`, environment exports (`BOWEL_DATA_DIR=${TRIM_PKGVAR}`, `MOHO_CORE=${TRIM_APPDEST}/bin/mihomo`, `BOWEL_CONTAINER=1`, `BOWEL_WEB_SOCKET=${TRIM_APPDEST}/app.sock`, `BOWEL_WEB_HTTP=:7898`, `BOWEL_MCP_HTTP=:7900`), clean stale socket removal before start, graceful `SIGTERM` wait + fallback `SIGKILL` on stop, `kill -0` + socket check on `status`.
  - `scripts/build-fnos.sh --arch [amd64|arm64|all]`:
    - Builds `web/` -> `web/dist`.
    - For `amd64`: `MIHOMO_VARIANT=v1`, `GOOS=linux GOARCH=amd64 CGO_ENABLED=0`, `platform=x86` -> `build/fnos/bowel-<ver>-x86.fpk`.
    - For `arm64`: `GOOS=linux GOARCH=arm64 CGO_ENABLED=0`, `platform=arm` -> `build/fnos/bowel-<ver>-arm.fpk`.
    - Copies `LICENSE`, `PACKAGING-EXCEPTION.md`, and `mihomo` GPL-3.0 notices + `geo/` into `app/`.
    - Uses `fnpack build --nosign` if installed, else builds `.fpk` (`app.tgz` + top-level `manifest`, `ICON.PNG`, `ICON_256.PNG`, `config/`, `cmd/`, `INFO`) and logs a clear notice about signing with `fnpack`.

- [ ] **Step 1: Write failing validation test in `fnos_package_test.go`**

```go
package main

// Tests to write:
// 1. TestFnosTemplateValid:
//    - Parses fnos/template/config/privilege, fnos/template/config/resource, fnos/template/app/ui/config as strict JSON (no comments, valid keys).
//    - Asserts privilege defaults.run-as == "root".
//    - Asserts ui/config has type=="iframe", gatewayPrefix=="/app/bowel", gatewaySocket=="app.sock".
//    - Asserts fnos/template/cmd/main is executable (mode & 0111 != 0) and passes `sh -n`.
//    - Asserts ICON.PNG and ICON_256.PNG exist and are valid PNGs (64/128 and 256).
//    - Asserts scripts/build-fnos.sh is executable and passes `bash -n`.
```

- [ ] **Step 2: Run test to verify failure**

Run: `go test -run "TestFnosTemplateValid" -v .`
Expected: FAIL (missing files)

- [ ] **Step 3: Create `fnos/template/` files, generate PNG icons from `resources/icon.png`, and write `scripts/build-fnos.sh`**

Use `sips` (on macOS) or Go image resize to generate crisp `ICON.PNG` (128x128), `ICON_256.PNG` (256x256), `app/ui/images/icon_64.png` (64x64), and `app/ui/images/icon_256.png` (256x256) directly from `resources/icon.png`.
Make sure `chmod +x fnos/template/cmd/main scripts/build-fnos.sh`.

- [ ] **Step 4: Run test to verify pass**

Run: `go test -run "TestFnosTemplateValid" -v .`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add fnos/ scripts/build-fnos.sh fnos_package_test.go
git commit -m "feat(fnos): add .fpk package template, lifecycle script and dual-arch build script"
```

---

### Task 8: End-to-End Local Smoke Test & Dual-Arch `.fpk` Build Verification

**Files:**
- Verify all files from Tasks 1–7 (no new product files unless fixing bugs found in verification).

- [ ] **Step 1: Build frontend and run all Go & frontend test suites**

Run: `npm --prefix web test -- --run && npm --prefix web run typecheck && npm --prefix web run build && go test ./...`
Expected: All frontend tests, typecheck, build, and Go tests PASS.

- [ ] **Step 2: Run dual-arch `.fpk` build (`x86` and `arm`)**

Run: `./scripts/build-fnos.sh --arch all`
Expected: Produces `build/fnos/bowel-<version>-x86.fpk` and `build/fnos/bowel-<version>-arm.fpk`.

- [ ] **Step 3: Inspect both `.fpk` archives for structure, ELF architectures, executable bits & licenses**

Run verification shell check unpacking both `.fpk` archives into a temp dir:
- Confirm `bowel` and `mihomo` ELF headers match `x86-64` (for `x86.fpk`) and `ARM aarch64` (for `arm.fpk`).
- Confirm `manifest` has `platform = x86` and `platform = arm` respectively.
- Confirm `cmd/main`, `app/bin/bowel`, `app/bin/mihomo` are executable.
- Confirm `app/licenses/bowel/LICENSE`, `app/licenses/bowel/PACKAGING-EXCEPTION.md`, and `mihomo` notices exist.

- [ ] **Step 4: Local live daemon smoke test**

Run local binary with temp `BOWEL_DATA_DIR`, `BOWEL_CONTAINER=1`, `BOWEL_WEB_HTTP=127.0.0.1:17898`, `BOWEL_WEB_SOCKET=<tmp>/app.sock`:
- Verify `GET http://127.0.0.1:17898/` and `GET http://127.0.0.1:17898/app/bowel/` both return `200` HTML containing the built React app.
- Verify `GET /api/snapshot`, `GET /api/diagnostics`, and Unix socket `app.sock` request all return `200` JSON.
- Cleanly stop daemon via `SIGTERM` and confirm socket cleanup.

- [ ] **Step 5: Final commit if any polish fixes were applied**

```bash
git status
```
Expected: Clean working tree with all tests green.
