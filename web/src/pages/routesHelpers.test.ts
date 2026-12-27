import { describe, it, expect } from 'vitest'
import type { NodeView } from '../types/bowel'
import {
  applyDraftTo,
  buildStrategyPolicy,
  DEFAULT_RULE_KIND,
  draftOnto,
  filterAndSortNodes,
  groupRegions,
  isDownloadStrategy,
  moveInOrder,
  nodeInScope,
  nodeDelayForRoute,
  policyMode,
  RULE_KINDS,
  shiftInOrder,
  toggleInList,
  withDraftChange,
  withoutPicks,
} from './routesHelpers'

const sampleNodes: NodeView[] = [
  {
    name: 'p1:JP-Tokyo-01',
    display: '日本 东京 01',
    provider: 'p1',
    type: 'ss',
    udp: true,
    delay: 120,
    tested: true,
    where: { source: 'probe', place: { country: 'JP', city: 'Tokyo', flag: '🇯🇵', lat: 35, lon: 139 } },
    ping: 45,
    routes: { ai: { delay: 95, tested: true } },
  },
  {
    name: 'p1:HK-01',
    display: '香港 01',
    provider: 'p1',
    type: 'vmess',
    udp: true,
    delay: 0,
    tested: true,
    where: { source: 'name', place: { country: 'HK', city: 'Hong Kong', flag: '🇭🇰', lat: 22, lon: 114 } },
    ping: 30,
  },
  {
    name: 'p2:JP-Osaka-02',
    display: '日本 大阪 02',
    provider: 'p2',
    type: 'trojan',
    udp: true,
    delay: 65,
    tested: true,
    where: { source: 'probe', place: { country: 'JP', city: 'Osaka', flag: '🇯🇵', lat: 34, lon: 135 } },
    ping: 50,
  },
  {
    name: 'p2:US-Untested',
    display: '美国 未测',
    provider: 'p2',
    type: 'vless',
    udp: true,
    delay: 0,
    tested: false,
    where: { source: 'name', place: { country: 'US', city: 'Los Angeles', flag: '🇺🇸', lat: 34, lon: -118 } },
    ping: 0,
  },
]

describe('routesHelpers', () => {
  it('reads per-route test delay when available', () => {
    expect(nodeDelayForRoute(sampleNodes[0], 'ai').delay).toBe(95)
    expect(nodeDelayForRoute(sampleNodes[0], 'default').delay).toBe(120)
  })

  it('sorts tested positive delays ascending ahead of failed and untested nodes', () => {
    const sorted = filterAndSortNodes(sampleNodes, 'default', { sort: 'delay' })
    expect(sorted.map((n) => n.name)).toEqual([
      'p2:JP-Osaka-02',
      'p1:JP-Tokyo-01',
      'p1:HK-01',
      'p2:US-Untested',
    ])
  })

  it('filters by query, providerId, and region', () => {
    const filtered = filterAndSortNodes(sampleNodes, 'default', {
      query: '东京',
      providerId: 'p1',
      region: 'JP',
      sort: 'delay',
    })
    expect(filtered.map((n) => n.name)).toEqual(['p1:JP-Tokyo-01'])
  })

  it('groups regions sorted by node count descending', () => {
    expect(groupRegions(sampleNodes)).toEqual([
      { code: 'JP', count: 2 },
      { code: 'HK', count: 1 },
      { code: 'US', count: 1 },
    ])
  })

  it('uses backend-compatible rule kinds and downloadEvery policy fields', () => {
    expect(DEFAULT_RULE_KIND).toBe('suffix')
    expect(RULE_KINDS.map((k) => k.value)).toEqual(['suffix', 'domain', 'keyword', 'ip'])
    expect(isDownloadStrategy({ mode: 'auto', downloadEvery: 6 })).toBe(true)
    expect(isDownloadStrategy({ mode: 'auto', downloadEvery: 0 })).toBe(false)
    expect(buildStrategyPolicy('download', { mode: 'fixed' }).downloadEvery).toBe(6)
    expect(buildStrategyPolicy('auto', { mode: 'auto', downloadEvery: 6 }).downloadEvery).toBe(0)
  })

  it('seeds an empty backup order with the node in use', () => {
    expect(buildStrategyPolicy('order', { mode: 'auto' }, 6, 'p1:HK-01').order).toEqual(['p1:HK-01'])
    expect(buildStrategyPolicy('order', { mode: 'auto', order: ['x'] }, 6, 'p1:HK-01').order).toEqual(['x'])
    expect(buildStrategyPolicy('fixed', { mode: 'auto' }, 6, 'p1:HK-01').fixed).toBe('p1:HK-01')
  })

  it('reads the strategy mode, treating a download pick as automatic', () => {
    expect(policyMode({ mode: 'auto', downloadEvery: 6 })).toBe('auto')
    expect(policyMode({ mode: 'order' })).toBe('order')
    expect(policyMode({ mode: 'fixed' })).toBe('fixed')
    expect(policyMode({})).toBe('auto')
  })
})

describe('automatic-range helpers', () => {
  it('mirrors the backend nodeInScope filters, including picked and excluded nodes', () => {
    const [jp, hk, osaka] = sampleNodes
    expect(nodeInScope({}, jp)).toBe(true)
    expect(nodeInScope({ regions: ['JP'] }, jp)).toBe(true)
    expect(nodeInScope({ regions: ['JP'] }, hk)).toBe(false)
    expect(nodeInScope({ providers: ['p2'] }, jp)).toBe(false)
    expect(nodeInScope({ providers: ['p2'], exceptProviders: true }, jp)).toBe(true)
    expect(nodeInScope({ nodes: [jp.name] }, jp)).toBe(true)
    expect(nodeInScope({ nodes: [jp.name] }, hk)).toBe(false)
    expect(nodeInScope({ nodes: [jp.name], exceptNodes: true }, jp)).toBe(false)
    expect(nodeInScope({ nodes: [jp.name], exceptNodes: true }, hk)).toBe(true)
    expect(nodeInScope({ regions: ['JP'], nodes: [osaka.name] }, jp)).toBe(false)
  })

  it('lists every node the region and source allow while picking', () => {
    const q = withoutPicks({ regions: ['JP'], nodes: ['gone'], exceptNodes: true })
    expect(q.nodes).toBeUndefined()
    expect(q.exceptNodes).toBe(false)
    expect(sampleNodes.filter((n) => nodeInScope(q, n)).map((n) => n.name)).toEqual([
      'p1:JP-Tokyo-01',
      'p2:JP-Osaka-02',
    ])
  })

  it('toggles a pick in and out', () => {
    expect(toggleInList(undefined, 'a')).toEqual(['a'])
    expect(toggleInList(['a'], 'a')).toEqual([])
  })
})

describe('backup-order helpers', () => {
  it('moves a node to another place as the backend MoveOrder does', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'a', 'c')).toEqual(['b', 'c', 'a'])
    expect(moveInOrder(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(moveInOrder(['a', 'b'], 'a', 'a')).toEqual(['a', 'b'])
  })

  it('shifts a node up and down, stopping at either end', () => {
    expect(shiftInOrder(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(shiftInOrder(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(shiftInOrder(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
    expect(shiftInOrder(['a', 'b', 'c'], 'c', 5)).toEqual(['a', 'b', 'c'])
  })
})

describe('policy drafts', () => {
  it('keeps a draft of changed fields and merges it onto newer saved policy', () => {
    const saved = { mode: 'auto', regions: ['JP'], nodes: ['a'], exceptNodes: false }
    const draft = withDraftChange(saved, undefined, (cur) => {
      cur.nodes = ['a', 'b']
      cur.exceptNodes = true
    })
    expect(draft).not.toBeNull()
    const newer = { mode: 'auto', regions: ['JP'], nodes: ['a'], exceptNodes: false, downloadEvery: 12 }
    const merged = applyDraftTo(newer, draft!)
    expect(merged.nodes).toEqual(['a', 'b'])
    expect(merged.exceptNodes).toBe(true)
    expect(merged.downloadEvery).toBe(12)
    expect(draftOnto(newer, draft!.base, draft!.cur).regions).toEqual(['JP'])
  })

  it('drops a draft when its change is taken back', () => {
    const saved = { mode: 'auto' }
    const draft = withDraftChange(saved, undefined, (cur) => {
      cur.regions = ['JP']
    })
    expect(draft).not.toBeNull()
    expect(
      withDraftChange(saved, draft!, (cur) => {
        cur.regions = []
      }),
    ).toBeNull()
  })

  it('carries a draft over when saved changed elsewhere', () => {
    const base = { mode: 'auto', nodes: ['a'] }
    const oldDraft = withDraftChange(base, undefined, (cur) => {
      cur.order = ['a', 'b']
    })!
    const saved = { mode: 'auto', nodes: ['a'], providers: ['p1'] }
    const next = withDraftChange(saved, oldDraft, (cur) => {
      cur.order = ['a', 'b', 'c']
    })
    expect(next?.base).toEqual(saved)
    expect(next?.cur.providers).toEqual(['p1'])
    expect(next?.cur.order).toEqual(['a', 'b', 'c'])
  })
})
