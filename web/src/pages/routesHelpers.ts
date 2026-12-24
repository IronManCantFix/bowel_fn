import type { NodeTest, NodeView, RoutePolicy, UserRule } from '../types/bowel'

export const DEFAULT_RULE_KIND: UserRule['kind'] = 'suffix'

export const RULE_KINDS: { value: UserRule['kind']; label: string }[] = [
  { value: 'suffix', label: '域名后缀 (DOMAIN-SUFFIX)' },
  { value: 'domain', label: '精确域名 (DOMAIN)' },
  { value: 'keyword', label: '域名关键字 (KEYWORD)' },
  { value: 'ip', label: 'IP / CIDR' },
]

export function isDownloadStrategy(policy?: RoutePolicy): boolean {
  return (policy?.mode || 'auto') === 'auto' && (policy?.downloadEvery ?? 0) > 0
}

export function buildStrategyPolicy(
  strategy: 'auto' | 'order' | 'fixed' | 'download',
  prev?: RoutePolicy,
  downloadHours = 6,
): RoutePolicy {
  if (strategy === 'download') {
    return {
      ...prev,
      mode: 'auto',
      downloadEvery: prev?.downloadEvery && prev.downloadEvery > 0 ? prev.downloadEvery : downloadHours,
    }
  }
  return {
    ...prev,
    mode: strategy,
    downloadEvery: 0,
  }
}

export interface NodeFilterOptions {
  query?: string
  providerId?: string
  region?: string
  sort?: 'delay' | 'ping' | 'name'
}

export function nodeDelayForRoute(node: NodeView, routeId: string): NodeTest {
  const per = node.routes?.[routeId]
  if (per) {
    return per
  }
  return {
    delay: node.delay,
    tested: node.tested,
    refused: node.refused,
    error: node.error,
    history: node.history,
  }
}

export function filterAndSortNodes(
  nodes: NodeView[],
  routeId: string,
  opts: NodeFilterOptions = {},
): NodeView[] {
  const q = (opts.query || '').trim().toLowerCase()
  const providerId = opts.providerId || ''
  const region = (opts.region || '').toUpperCase()
  const sort = opts.sort || 'delay'

  const filtered = nodes.filter((n) => {
    if (providerId && n.provider !== providerId) return false
    if (region && (n.where?.place?.country || '').toUpperCase() !== region) return false
    if (q) {
      const hay = `${n.display} ${n.name} ${n.type} ${n.where?.place?.city || ''} ${n.where?.place?.country || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return [...filtered].sort((a, b) => {
    if (sort === 'name') {
      return a.display.localeCompare(b.display)
    }
    if (sort === 'ping') {
      const pa = a.ping > 0 ? a.ping : Number.MAX_SAFE_INTEGER
      const pb = b.ping > 0 ? b.ping : Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb
      return a.display.localeCompare(b.display)
    }
    const ta = nodeDelayForRoute(a, routeId)
    const tb = nodeDelayForRoute(b, routeId)
    const rank = (t: NodeTest) => {
      if (t.tested && t.delay > 0) return 0
      if (t.tested) return 1
      return 2
    }
    const ra = rank(ta)
    const rb = rank(tb)
    if (ra !== rb) return ra - rb
    if (ra === 0 && ta.delay !== tb.delay) return ta.delay - tb.delay
    return a.display.localeCompare(b.display)
  })
}

export function groupRegions(nodes: NodeView[]): { code: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const n of nodes) {
    const code = (n.where?.place?.country || '').trim().toUpperCase()
    if (!code) continue
    counts.set(code, (counts.get(code) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
}
