import React from 'react'
import { formatBytes, formatRate, type TrafficPoint } from '../state/format'

interface TrafficChartProps {
  history: TrafficPoint[]
  down: number
  up: number
  todayDown: number
  todayUp: number
  monthDown: number
  active: number
}

export const TrafficChart: React.FC<TrafficChartProps> = ({
  history,
  down,
  up,
  todayDown,
  todayUp,
  monthDown,
  active,
}) => {
  const width = 460
  const height = 110
  const points = history.length > 0 ? history : [{ down: 0, up: 0, ts: 0 }]
  const maxVal = Math.max(
    1024,
    ...points.map((p) => Math.max(p.down, p.up)),
  )

  const buildPath = (key: 'down' | 'up') => {
    if (points.length === 1) {
      return `M 0 ${height - 2} L ${width} ${height - 2}`
    }
    return points
      .map((p, i) => {
        const x = (i / Math.max(1, points.length - 1)) * width
        const y = height - 4 - (p[key] / maxVal) * (height - 14)
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
      })
      .join(' ')
  }

  const downLine = buildPath('down')
  const downArea = `${downLine} L ${width} ${height} L 0 ${height} Z`
  const upLine = buildPath('up')

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <div className="kicker">实时速率 · 90 秒</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, marginTop: 6 }}>
            <span className="num" style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>
              ↓ {formatRate(down)}
            </span>
            <span className="num muted" style={{ fontSize: 14, fontWeight: 600 }}>
              ↑ {formatRate(up)}
            </span>
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12 }} className="num">
          <div>
            <span className="muted">活跃连接 </span>
            <strong>{active}</strong>
          </div>
          <div className="muted" style={{ marginTop: 2 }}>
            峰值 {formatRate(maxVal)}
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        style={{ width: '100%', height: 110, display: 'block' }}
        aria-label="90秒流量速率图"
      >
        <defs>
          <linearGradient id="bowelDownGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--route-default)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--route-default)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="var(--hair2)" strokeDasharray="3 3" />
        <path d={downArea} fill="url(#bowelDownGrad)" />
        <path d={downLine} fill="none" stroke="var(--route-default)" strokeWidth="2" strokeLinejoin="round" />
        <path d={upLine} fill="none" stroke="var(--good)" strokeWidth="1.5" strokeDasharray="4 3" />
      </svg>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
          marginTop: 12,
          paddingTop: 10,
          borderTop: '1px solid var(--hair2)',
          fontSize: 12,
        }}
        className="num"
      >
        <div>
          <div className="muted">今日下行</div>
          <div style={{ fontWeight: 600, marginTop: 2 }}>{formatBytes(todayDown)}</div>
        </div>
        <div>
          <div className="muted">今日上行</div>
          <div style={{ fontWeight: 600, marginTop: 2 }}>{formatBytes(todayUp)}</div>
        </div>
        <div>
          <div className="muted">本月下行</div>
          <div style={{ fontWeight: 600, marginTop: 2 }}>{formatBytes(monthDown)}</div>
        </div>
      </div>
    </div>
  )
}
