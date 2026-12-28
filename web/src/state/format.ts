import type { NoteItem } from '../types/bowel'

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

/** The local clock time of a server timestamp, as the native app shows it. */
export function formatEventTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function isNoteBad(n: NoteItem): boolean {
  return n.kind === 'fail' || Boolean(n.bad)
}

export function formatNoteText(n: NoteItem, routeName?: (id: string) => string): string {
  const rt = n.route ? (routeName ? routeName(n.route) : n.route) : ''
  switch (n.kind) {
    case 'fail':
      return `${n.from ? `${n.from} → ` : ''}${n.name || '目标'} 连接失败`
    case 'switch':
      return `${rt || '路由'} 自动切换：${n.from ? `${n.from} → ` : ''}${n.name || ''}${n.bad ? '（原节点不可用）' : ''}`
    case 'node':
      return `${rt || '路由'} 手动切换至 ${n.name || '—'}`
    case 'policy':
      return `${rt || '路由'} 策略已改为 ${n.name || '—'}`
    case 'lock':
      return `${rt || '路由'} ${n.on ? '已开启出口锁' : '已解除出口锁'}`
    case 'mode': {
      const m = n.name === 'global' ? '全局' : n.name === 'direct' ? '直连' : '规则'
      return `代理模式切换为${m}`
    }
    case 'takeover':
      return n.on ? `流量接管已开启（${n.name || 'TUN'}）` : '流量接管已关闭'
    case 'provider':
      if (n.bad) return `订阅「${n.name || ''}」更新失败：${n.from || '未知错误'}`
      return `订阅「${n.name || ''}」已更新（+${n.added ?? 0} / -${n.removed ?? 0} 节点）`
    default:
      return n.name || n.route || n.kind || '状态变更'
  }
}
