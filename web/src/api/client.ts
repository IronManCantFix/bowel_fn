import type {
  Conn,
  Diagnostics,
  LogLine,
  MCPInfo,
  ProviderView,
  RoutePolicy,
  RouteTarget,
  Snapshot,
  Tick,
  UserRule,
  WebUpdateCheck,
} from '../types/bowel'

export interface LocationLike {
  origin: string
  protocol: string
  host: string
  pathname: string
}

const TOKEN_STORAGE_KEY = 'bowel_web_token'

export function getStoredToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function setStoredToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // ignore storage failures in restricted iframes
  }
}

function normalizedBasePath(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/'
  }
  // If path ends with index.html or similar file, strip filename.
  let base = pathname
  if (base.endsWith('.html')) {
    base = base.slice(0, base.lastIndexOf('/') + 1)
  }
  if (!base.endsWith('/')) {
    base += '/'
  }
  return base
}

export function resolveApiUrl(path: string, loc?: LocationLike): string {
  const l = loc ?? window.location
  const clean = path.replace(/^\/+/, '')
  const base = normalizedBasePath(l.pathname)
  return `${l.origin}${base}${clean}`
}

export function resolveWsUrl(path: string, loc?: LocationLike): string {
  const l = loc ?? window.location
  const clean = path.replace(/^\/+/, '')
  const base = normalizedBasePath(l.pathname)
  const proto = l.protocol === 'https:' ? 'wss:' : 'ws:'
  const tok = getStoredToken()
  const qs = tok ? `?token=${encodeURIComponent(tok)}` : ''
  return `${proto}//${l.host}${base}${clean}${qs}`
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const tok = getStoredToken()
  if (tok) {
    headers['Authorization'] = `Bearer ${tok}`
  }
  let init: RequestInit = { method, headers }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init = { ...init, body: JSON.stringify(body) }
  }
  const resp = await fetch(resolveApiUrl(path), init)
  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`
    try {
      const data = (await resp.json()) as { error?: string }
      if (data.error) msg = data.error
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(resp.status, msg)
  }
  return (await resp.json()) as T
}

export const api = {
  getSnapshot: () => request<Snapshot>('GET', 'api/snapshot'),
  getTick: () => request<Tick>('GET', 'api/tick'),
  getDiagnostics: () => request<Diagnostics>('GET', 'api/diagnostics'),
  setMode: (mode: string) => request<Snapshot>('POST', 'api/mode', { mode }),
  setTakeover: (on: boolean) => request<Snapshot>('POST', 'api/takeover', { on }),
  setTun: (on: boolean) => request<Snapshot>('POST', 'api/tun', { on }),
  setLan: (on: boolean) => request<Snapshot>('POST', 'api/lan', { on }),
  setGateway: (on: boolean) => request<Snapshot>('POST', 'api/gateway', { on }),
  setGatewayAuto: (on: boolean) => request<Snapshot>('POST', 'api/gateway/auto', { on }),
  checkDHCP: () => request<{ servers: string[] }>('POST', 'api/gateway/dhcp-check', {}),
  setDeviceRoute: (device: string, route: string) =>
    request<{ snapshot: Snapshot; closed: number }>('POST', 'api/gateway/device-route', { device, route }),

  selectNode: (route: string, node: string) => request<Snapshot>('POST', 'api/routes/select', { route, node }),
  testRoute: (route: string) => request<Snapshot>('POST', 'api/routes/test', { route }),
  setRouteLock: (route: string, locked: boolean) => request<Snapshot>('POST', 'api/routes/lock', { route, locked }),
  createRoute: (name: string) => request<{ id: string; snapshot: Snapshot }>('POST', 'api/routes/create', { name }),
  renameRoute: (route: string, name: string) => request<Snapshot>('POST', 'api/routes/rename', { route, name }),
  deleteRoute: (route: string, to?: string) => request<Snapshot>('POST', 'api/routes/delete', { route, to }),
  reorderRoutes: (id: string, to: string) => request<Snapshot>('POST', 'api/routes/reorder', { id, to }),
  setRoutePolicy: (route: string, policy: RoutePolicy) =>
    request<Snapshot>('POST', 'api/routes/policy', { route, policy }),
  setRouteTargets: (route: string, targets: RouteTarget[]) =>
    request<Snapshot>('POST', 'api/routes/targets', { route, targets }),
  hideNodes: (nodes: string[], hide: boolean) =>
    request<{ snapshot: Snapshot }>('POST', 'api/nodes/hide', { nodes, hide }),
  downloadTest: (route: string, nodes: string[]) =>
    request<Snapshot>('POST', 'api/nodes/download-test', { route, nodes }),
  setRoutingSource: (provider: string, below = false) =>
    request<Snapshot>('POST', 'api/routing/source', { provider, below }),
  selectImportedMember: (group: string, member: string) =>
    request<Snapshot>('POST', 'api/imported/select', { group, member }),

  addRule: (rule: UserRule) => request<{ closed: number; snapshot: Snapshot }>('POST', 'api/rules/add', rule),
  removeRule: (rule: UserRule) => request<{ closed: number; snapshot: Snapshot }>('POST', 'api/rules/remove', rule),
  checkRuleSet: (source: string) =>
    request<{ name: string; count: number; source: string }>('POST', 'api/rulesets/check', { source }),
  importRuleSet: (source: string, group: string) =>
    request<{ id: string; snapshot: Snapshot }>('POST', 'api/rulesets/import', { source, group }),
  updateRuleSet: (id: string) => request<Snapshot>('POST', 'api/rulesets/update', { id }),

  getConnections: () => request<Conn[]>('GET', 'api/connections'),
  closeConnections: (ids: string[], all = false) =>
    request<{ closed: number; all?: boolean }>('POST', 'api/connections/close', { ids, all }),
  getLogs: (after = 0) => request<LogLine[]>('GET', `api/logs?after=${after}`),

  addProvider: (input: string, name = '') => request<ProviderView>('POST', 'api/providers/add', { input, name }),
  uploadProvider: (name: string, content: string) =>
    request<ProviderView>('POST', 'api/providers/upload', { name, content }),
  updateProvider: (id: string) => request<Snapshot>('POST', 'api/providers/update', { id }),
  updateAllProviders: () => request<Snapshot>('POST', 'api/providers/update-all', {}),
  testProvider: (id: string, route = '') => request<Snapshot>('POST', 'api/providers/test', { id, route }),
  toggleProvider: (id: string, enabled: boolean) =>
    request<Snapshot>('POST', 'api/providers/toggle', { id, enabled }),
  renameProvider: (id: string, name: string) => request<Snapshot>('POST', 'api/providers/rename', { id, name }),
  setProviderAutoUpdate: (id: string, minutes: number) =>
    request<Snapshot>('POST', 'api/providers/auto-update', { id, minutes }),
  deleteProvider: (id: string) => request<Snapshot>('POST', 'api/providers/delete', { id }),

  updateSettings: (patch: Record<string, unknown>) => request<Snapshot>('POST', 'api/settings', patch),
  flushDNS: () => request<{ ok: boolean }>('POST', 'api/dns/flush', {}),
  updateGeo: () => request<{ ok: boolean }>('POST', 'api/geo/update', {}),
  getMCP: () => request<MCPInfo>('GET', 'api/mcp'),
  setMCPHTTP: (enabled: boolean, listen?: string) =>
    request<MCPInfo>('POST', 'api/mcp/http', listen !== undefined ? { enabled, listen } : { enabled }),
  resetMCPToken: () => request<MCPInfo>('POST', 'api/mcp/token/reset', {}),
  checkUpdate: () => request<WebUpdateCheck>('GET', 'api/update/check'),
  applyUpdate: (mirror = '') =>
    request<{ ok: boolean; version: string; tag: string; restarting: boolean }>(
      'POST',
      'api/update/apply',
      mirror.trim() ? { mirror: mirror.trim() } : {},
    ),
  undoImport: () => request<Snapshot>('POST', 'api/backup/undo', {}),

  exportBackup: async (password: string): Promise<Blob> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const tok = getStoredToken()
    if (tok) headers['Authorization'] = `Bearer ${tok}`
    const resp = await fetch(resolveApiUrl('api/backup/export'), {
      method: 'POST',
      headers,
      body: JSON.stringify({ password }),
    })
    if (!resp.ok) {
      throw new ApiError(resp.status, `导出失败 (HTTP ${resp.status})`)
    }
    return resp.blob()
  },

  importBackup: async (file: File, password: string, mode: 'replace' | 'merge'): Promise<Snapshot> => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('password', password)
    fd.append('mode', mode)
    const headers: Record<string, string> = {}
    const tok = getStoredToken()
    if (tok) headers['Authorization'] = `Bearer ${tok}`
    const resp = await fetch(resolveApiUrl('api/backup/import'), {
      method: 'POST',
      headers,
      body: fd,
    })
    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`
      try {
        const d = (await resp.json()) as { error?: string }
        if (d.error) msg = d.error
      } catch {
        // ignore
      }
      throw new ApiError(resp.status, msg)
    }
    return (await resp.json()) as Snapshot
  },
}
