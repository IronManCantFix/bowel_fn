export interface TrafficPoint {
  down: number
  up: number
  ts: number
}

const MAX_TRAFFIC_POINTS = 90

export function appendTrafficPoint(list: TrafficPoint[], pt: TrafficPoint): TrafficPoint[] {
  const next = [...list, pt]
  if (next.length > MAX_TRAFFIC_POINTS) {
    return next.slice(next.length - MAX_TRAFFIC_POINTS)
  }
  return next
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let v = n
  let idx = 0
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024
    idx++
  }
  if (idx === 0) return `${Math.round(v)} B`
  if (idx === 1) return `${v.toFixed(1)} KB`
  return `${v.toFixed(2)} ${units[idx]}`
}

export function formatRate(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s'
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s']
  let v = bytesPerSec
  let idx = 0
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024
    idx++
  }
  if (idx === 0) return `${Math.round(v)} B/s`
  return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[idx]}`
}

export function routeCssColor(routeColor: string, id: string): string {
  if (routeColor?.startsWith('--')) return `var(${routeColor})`
  if (routeColor?.startsWith('#')) return routeColor
  switch (id) {
    case 'default':
      return 'var(--route-default)'
    case 'ai':
      return 'var(--route-ai)'
    case 'media':
      return 'var(--route-media)'
    case 'dev':
      return 'var(--route-dev)'
    case 'direct':
      return 'var(--route-direct)'
    case 'reject':
      return 'var(--signal)'
    default:
      return 'var(--route-default)'
  }
}

export function delayTone(delay: number, tested: boolean): 'good' | 'warn' | 'error' | 'muted' {
  if (!tested) return 'muted'
  if (delay <= 0) return 'error'
  if (delay < 180) return 'good'
  if (delay < 350) return 'warn'
  return 'error'
}
