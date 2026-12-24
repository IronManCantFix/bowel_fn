import type { Conn, LogLine } from '../types/bowel'

export interface ConnFilter {
  query?: string
  status?: string
  route?: string
}

export interface FoldedLog {
  first: LogLine
  lastSeq: number
  lastTime: string
  count: number
}

export interface ConnOrigin {
  primary: string
  secondary: string
  processPath: string
}

export function formatConnOrigin(c: Conn): ConnOrigin {
  const procPath = (c.process || '').trim()
  const procBase = procPath ? procPath.split(/[\\/]/).filter(Boolean).pop() || procPath : ''
  const appName = (c.app || '').trim()
  const src = (c.source || '').trim()

  const procLabel = appName || procBase
  if (procLabel) {
    const secondary = src && src !== procLabel ? src : ''
    return {
      primary: procLabel,
      secondary,
      processPath: procPath,
    }
  }
  if (src) {
    return {
      primary: src,
      secondary: '',
      processPath: '',
    }
  }
  return {
    primary: '本机',
    secondary: '',
    processPath: '',
  }
}

export function filterConnections(conns: Conn[], filter: ConnFilter): Conn[] {
  const q = (filter.query || '').trim().toLowerCase()
  const status = filter.status || ''
  const route = filter.route || ''

  return conns.filter((c) => {
    if (status && c.status !== status) return false
    if (route && c.route !== route) return false
    if (q) {
      const hay = `${c.host} ${c.ip} ${c.app} ${c.process || ''} ${c.node} ${c.source || ''} ${c.rule} ${c.payload} ${c.error || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function foldConsecutiveLogs(logs: LogLine[]): FoldedLog[] {
  const out: FoldedLog[] = []
  for (const line of logs) {
    const prev = out[out.length - 1]
    if (prev && prev.first.level === line.level && prev.first.text === line.text) {
      prev.count += 1
      prev.lastSeq = line.seq
      prev.lastTime = line.time
    } else {
      out.push({
        first: line,
        lastSeq: line.seq,
        lastTime: line.time,
        count: 1,
      })
    }
  }
  return out
}
