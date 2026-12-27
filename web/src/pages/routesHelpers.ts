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

export function policyMode(policy?: RoutePolicy): 'auto' | 'order' | 'fixed' {
  if (policy?.mode === 'order') return 'order'
  if (policy?.mode === 'fixed') return 'fixed'
  return 'auto'
}

export function buildStrategyPolicy(
  strategy: 'auto' | 'order' | 'fixed' | 'download',
  prev?: RoutePolicy,
  downloadHours = 6,
  currentNode = '',
): RoutePolicy {
  if (strategy === 'download') {
    return {
      ...prev,
      mode: 'auto',
      downloadEvery: prev?.downloadEvery && prev.downloadEvery > 0 ? prev.downloadEvery : downloadHours,
    }
  }
  const next: RoutePolicy = {
    ...prev,
    mode: strategy,
    downloadEvery: 0,
  }
  // A strategy that has nothing to work with yet starts from the node in
  // use, as the desktop does: 顺序选择 begins with the current node first,
  // 固定节点 with the node already carrying the group's traffic.
  if (strategy === 'order' && (next.order?.length ?? 0) === 0 && currentNode) {
    next.order = [currentNode]
  }
  if (strategy === 'fixed' && !next.fixed && currentNode) {
    next.fixed = currentNode
  }
  return next
}

export function clonePolicy(policy: RoutePolicy): RoutePolicy {
  return {
    ...policy,
    regions: policy.regions ? [...policy.regions] : undefined,
    providers: policy.providers ? [...policy.providers] : undefined,
    nodes: policy.nodes ? [...policy.nodes] : undefined,
    order: policy.order ? [...policy.order] : undefined,
  }
}

function sameSet(a?: string[], b?: string[]): boolean {
  const x = a ?? []
  const y = b ?? []
  if (x.length !== y.length) return false
  return x.every((v) => y.includes(v))
}

function sameOrder(a?: string[], b?: string[]): boolean {
  const x = a ?? []
  const y = b ?? []
  return x.length === y.length && x.every((v, i) => v === y[i])
}

export function toggleInList(list: string[] | undefined, value: string): string[] {
  const next = list ? [...list] : []
  const at = next.indexOf(value)
  if (at >= 0) {
    next.splice(at, 1)
  } else {
    next.push(value)
  }
  return next
}

/**
 * The nodes an automatic group may pick from, mirroring the backend's
 * nodeInScope (app_routing.go): regions, then providers, then hand-picked
 * nodes. None of the three filters means every node.
 */
export function nodeInScope(policy: RoutePolicy, node: NodeView): boolean {
  const country = (node.where?.place?.country || '').toUpperCase()
  const regions = (policy.regions ?? []).map((r) => r.toUpperCase())
  if (regions.length > 0 && !regions.includes(country)) return false
  const providers = policy.providers ?? []
  if (providers.length > 0 && providers.includes(node.provider) === Boolean(policy.exceptProviders)) {
    return false
  }
  const picked = policy.nodes ?? []
  if (picked.length > 0 && picked.includes(node.name) === Boolean(policy.exceptNodes)) {
    return false
  }
  return true
}

/** The automatic group's range without its hand-picked nodes. */
export function withoutPicks(policy: RoutePolicy): RoutePolicy {
  const next = clonePolicy(policy)
  next.nodes = undefined
  next.exceptNodes = false
  return next
}

/** A draft of a group's node range and backup order, not yet applied. */
export interface PolicyDraft {
  base: RoutePolicy
  cur: RoutePolicy
}

/**
 * Applies the changes from base to cur onto saved, touching only the
 * fields the draft changed, as the desktop's draftOnto does.
 */
export function draftOnto(saved: RoutePolicy, base: RoutePolicy, cur: RoutePolicy): RoutePolicy {
  const q = clonePolicy(saved)
  if (!sameSet(base.regions, cur.regions)) {
    q.regions = cur.regions ? [...cur.regions] : undefined
  }
  if (!sameSet(base.providers, cur.providers) || Boolean(base.exceptProviders) !== Boolean(cur.exceptProviders)) {
    q.providers = cur.providers ? [...cur.providers] : undefined
    q.exceptProviders = cur.exceptProviders
  }
  if (!sameSet(base.nodes, cur.nodes) || Boolean(base.exceptNodes) !== Boolean(cur.exceptNodes)) {
    q.nodes = cur.nodes ? [...cur.nodes] : undefined
    q.exceptNodes = cur.exceptNodes
  }
  if (!sameOrder(base.order, cur.order)) {
    q.order = cur.order ? [...cur.order] : undefined
  }
  return q
}

export function draftSame(a: RoutePolicy, b: RoutePolicy): boolean {
  return (
    (a.mode || 'auto') === (b.mode || 'auto') &&
    sameOrder(a.order, b.order) &&
    sameSet(a.regions, b.regions) &&
    sameSet(a.providers, b.providers) &&
    Boolean(a.exceptProviders) === Boolean(b.exceptProviders) &&
    sameSet(a.nodes, b.nodes) &&
    Boolean(a.exceptNodes) === Boolean(b.exceptNodes)
  )
}

export function isDraftStale(saved: RoutePolicy, draft: PolicyDraft): boolean {
  return draftSame(draftOnto(saved, draft.base, draft.cur), saved)
}

/** The group's policy as the page shows it: saved plus a draft's changes. */
export function policyWithDraft(saved: RoutePolicy, draft?: PolicyDraft | null): RoutePolicy {
  return draft ? draftOnto(saved, draft.base, draft.cur) : saved
}

/**
 * Edits a group's draft from the newest saved policy, carrying over the
 * old draft's changes. Returns null when nothing differs from saved.
 */
export function withDraftChange(
  saved: RoutePolicy,
  existing: PolicyDraft | undefined,
  fn: (cur: RoutePolicy) => void,
): PolicyDraft | null {
  const base = clonePolicy(saved)
  const cur = existing ? draftOnto(saved, existing.base, existing.cur) : clonePolicy(saved)
  fn(cur)
  const draft = { base, cur }
  return isDraftStale(saved, draft) ? null : draft
}

/** Applies a draft's changed fields onto the saved policy. */
export function applyDraftTo(saved: RoutePolicy, draft: PolicyDraft): RoutePolicy {
  return draftOnto(saved, draft.base, draft.cur)
}

/** Moves node to to's place in a backup order, as Policy.MoveOrder does. */
export function moveInOrder(order: string[] | undefined, node: string, to: string): string[] {
  const list = order ? [...order] : []
  const from = list.indexOf(node)
  const at = list.indexOf(to)
  if (from < 0 || at < 0 || from === at) return list
  const [item] = list.splice(from, 1)
  list.splice(at, 0, item)
  return list
}

/** Moves node by places in a backup order, stopping at either end. */
export function shiftInOrder(order: string[] | undefined, node: string, by: number): string[] {
  const list = order ? [...order] : []
  const from = list.indexOf(node)
  if (from < 0) return list
  const at = Math.min(Math.max(from + by, 0), list.length - 1)
  return moveInOrder(list, node, list[at])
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
