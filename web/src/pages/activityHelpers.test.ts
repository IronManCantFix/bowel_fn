import { describe, it, expect } from 'vitest'
import type { Conn, LogLine } from '../types/bowel'
import { filterConnections, foldConsecutiveLogs } from './activityHelpers'

const sampleLogs: LogLine[] = [
  { seq: 1, time: '2026-12-24T01:00:00Z', level: 'info', text: 'dial tcp example.com' },
  { seq: 2, time: '2026-12-24T01:00:01Z', level: 'info', text: 'dial tcp example.com' },
  { seq: 3, time: '2026-12-24T01:00:02Z', level: 'info', text: 'dial tcp example.com' },
  { seq: 4, time: '2026-12-24T01:00:03Z', level: 'error', text: 'timeout' },
  { seq: 5, time: '2026-12-24T01:00:04Z', level: 'info', text: 'dial tcp example.com' },
]

const sampleConns: Conn[] = [
  {
    id: 'c1',
    app: 'curl',
    process: '/usr/bin/curl',
    host: 'api.openai.com',
    ip: '1.2.3.4',
    port: 443,
    network: 'tcp',
    rule: 'DOMAIN-SUFFIX',
    payload: 'openai.com',
    route: 'ai',
    node: 'JP-01',
    down: 100,
    up: 50,
    downRate: 0,
    upRate: 0,
    start: '2026-12-24T01:00:00Z',
    status: 'failed',
    error: 'dial timeout',
    source: '192.168.1.50',
  },
  {
    id: 'c2',
    app: 'browser',
    process: '',
    host: 'youtube.com',
    ip: '8.8.8.8',
    port: 443,
    network: 'tcp',
    rule: 'DOMAIN-SUFFIX',
    payload: 'youtube.com',
    route: 'media',
    node: 'HK-01',
    down: 5000,
    up: 200,
    downRate: 1024,
    upRate: 10,
    start: '2026-12-24T01:00:01Z',
    status: 'active',
    source: '192.168.1.51',
  },
]

describe('activityHelpers', () => {
  it('merges consecutive identical log lines while preserving non-adjacent entries', () => {
    const folded = foldConsecutiveLogs(sampleLogs)
    expect(folded).toHaveLength(3)
    expect(folded[0].count).toBe(3)
    expect(folded[0].lastSeq).toBe(3)
    expect(folded[1].count).toBe(1)
    expect(folded[2].count).toBe(1)
  })

  it('filters connections by status, route, and query substring', () => {
    expect(filterConnections(sampleConns, { status: 'failed' }).map((c) => c.id)).toEqual(['c1'])
    expect(filterConnections(sampleConns, { route: 'ai', query: '192.168.1.50' }).map((c) => c.id)).toEqual(['c1'])
    expect(filterConnections(sampleConns, { query: 'YOUTUBE' }).map((c) => c.id)).toEqual(['c2'])
  })
})
