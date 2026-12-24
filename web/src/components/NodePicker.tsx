import React, { useMemo, useState } from 'react'
import { api } from '../api/client'
import { delayTone } from '../state/format'
import { useBowel } from '../state/store'
import type { RouteView } from '../types/bowel'
import { filterAndSortNodes, groupRegions, nodeDelayForRoute } from '../pages/routesHelpers'
import { FlagIcon } from './FlagIcon'

interface NodePickerProps {
  route: RouteView
  onSelectDone?: () => void
}

export const NodePicker: React.FC<NodePickerProps> = ({ route, onSelectDone }) => {
  const { snapshot, runAction, busy } = useBowel()
  const [query, setQuery] = useState('')
  const [providerId, setProviderId] = useState('')
  const [region, setRegion] = useState('')
  const [sort, setSort] = useState<'delay' | 'ping' | 'name'>('delay')

  const nodes = snapshot?.nodes ?? []
  const providers = snapshot?.providers ?? []
  const regions = useMemo(() => groupRegions(nodes), [nodes])
  const filtered = useMemo(
    () => filterAndSortNodes(nodes, route.id, { query, providerId, region, sort }),
    [nodes, route.id, query, providerId, region, sort],
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          className="input"
          style={{ flex: '1 1 180px' }}
          placeholder="搜索节点名、城市或协议…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="select" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
          <option value="">全部订阅 ({nodes.length})</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.nodes})
            </option>
          ))}
        </select>
        <select
          className="select"
          value={sort}
          onChange={(e) => setSort(e.target.value as 'delay' | 'ping' | 'name')}
        >
          <option value="delay">按延迟排序</option>
          <option value="ping">按服务器 Ping</option>
          <option value="name">按名称排序</option>
        </select>
        <button
          type="button"
          className="btn sm"
          disabled={busy}
          onClick={() => void runAction(() => api.testRoute(route.id), `已发起「${route.name}」延迟测速`)}
        >
          测延迟
        </button>
        <button
          type="button"
          className="btn sm"
          disabled={busy || filtered.length === 0}
          onClick={() =>
            void runAction(
              () =>
                api.downloadTest(
                  route.id,
                  filtered.slice(0, 5).map((n) => n.name),
                ),
              '下载测速完成',
            )
          }
        >
          下载测速
        </button>
      </div>

      {regions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className={region === '' ? 'btn sm primary' : 'btn sm'}
            onClick={() => setRegion('')}
          >
            全部地区
          </button>
          {regions.slice(0, 12).map((r) => (
            <button
              key={r.code}
              type="button"
              className={region === r.code ? 'btn sm primary' : 'btn sm'}
              onClick={() => setRegion(region === r.code ? '' : r.code)}
            >
              <FlagIcon code={r.code} />
              <span>{r.code}</span>
              <span className="num" style={{ opacity: 0.7 }}>
                {r.count}
              </span>
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="muted" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>
          暂无符合条件的节点。请先在「订阅」页导入订阅或放宽筛选条件。
        </div>
      ) : (
        <div className="node-grid">
          {filtered.map((n) => {
            const t = nodeDelayForRoute(n, route.id)
            const tone = delayTone(t.delay, t.tested)
            const active = route.node === n.name
            return (
              <div
                key={n.name}
                className={active ? 'node-row active' : 'node-row'}
                onClick={() => {
                  void runAction(() => api.selectNode(route.id, n.name), `已切换至 ${n.display}`).then(() => {
                    onSelectDone?.()
                  })
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <FlagIcon code={n.where?.place?.country} emoji={n.where?.place?.flag} />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: active ? 700 : 600,
                        fontSize: 13,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {n.display}
                    </div>
                    <div className="muted" style={{ fontSize: 11, display: 'flex', gap: 6 }}>
                      <span>{n.type}</span>
                      {n.udp && <span>UDP</span>}
                      {n.where?.place?.city && <span>{n.where.place.city}</span>}
                      {n.download && !n.download.failed && (
                        <span className="num" style={{ color: 'var(--route-dev)' }}>
                          {n.download.mbps.toFixed(1)} Mbps
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <span
                    className={`num delay-tag ${tone}`}
                    title={t.refused ? '目标站点拒绝该出口' : t.error || ''}
                  >
                    {!t.tested ? '未测' : t.delay > 0 ? `${t.delay} ms` : t.refused ? '被拒' : '超时'}
                  </span>
                  {!n.fromConfig && (
                    <button
                      type="button"
                      className="btn sm"
                      title="隐藏此节点"
                      onClick={(e) => {
                        e.stopPropagation()
                        void runAction(() => api.hideNodes([n.name], true), `已隐藏 ${n.display}`)
                      }}
                    >
                      隐藏
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
