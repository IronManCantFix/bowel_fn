import type { NodeTest, NodeView } from '../types/bowel'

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
