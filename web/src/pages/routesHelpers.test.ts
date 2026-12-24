import { describe, it, expect } from 'vitest'
import type { NodeView } from '../types/bowel'
import {
  buildStrategyPolicy,
  DEFAULT_RULE_KIND,
  filterAndSortNodes,
  groupRegions,
  isDownloadStrategy,
  nodeDelayForRoute,
  RULE_KINDS,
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
})
