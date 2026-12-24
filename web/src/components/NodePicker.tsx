import React, { useCallback, useMemo, useState } from 'react'
import { api } from '../api/client'
import { delayTone } from '../state/format'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import type { NodeView, RouteView } from '../types/bowel'
import { filterAndSortNodes, groupRegions, nodeDelayForRoute } from '../pages/routesHelpers'
import { FlagIcon } from './FlagIcon'

interface NodePickerProps {
  route: RouteView
  onSelectDone?: () => void
}

interface NodeRowProps {
  node: NodeView
  routeId: string
  routeNode: string
  onSelect: (name: string, display: string) => void
  onHide: (name: string, display: string) => void
}

/**
 * One node in the list. It is kept apart, and kept as it is, so that a tick
 * that says nothing about this node does not draw it again.
 */
const NodeRow: React.FC<NodeRowProps> = React.memo(({ node, routeId, routeNode, onSelect, onHide }) => {
  const t = nodeDelayForRoute(node, routeId)
  const tone = delayTone(t.delay, t.tested)
  const active = routeNode === node.name

  const choose = () => onSelect(node.name, node.display)

  return (
    <div
      className={active ? 'node-row active' : 'node-row'}
      role="button"
      tabIndex={0}
      aria-pressed={active}
      onClick={choose}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        choose()
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <FlagIcon code={node.where?.place?.country} emoji={node.where?.place?.flag} />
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
            {node.display}
          </div>
          <div className="muted" style={{ fontSize: 11, display: 'flex', gap: 6 }}>
            <span>{node.type}</span>
            {node.udp && <span>UDP</span>}
            {node.where?.place?.city && <span>{node.where.place.city}</span>}
            {node.download && !node.download.failed && (
              <span className="num" style={{ color: 'var(--route-dev)' }}>
                {node.download.mbps.toFixed(1)} Mbps
              </span>
            )}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <span className={`num delay-tag ${tone}`} title={t.refused ? '目标站点拒绝该出口' : t.error || ''}>
          {!t.tested ? '未测' : t.delay > 0 ? `${t.delay} ms` : t.refused ? '被拒' : '超时'}
        </span>
        {!node.fromConfig && (
          <button
            type="button"
            className="btn sm"
            title="隐藏此节点"
            onClick={(e) => {
              e.stopPropagation()
              onHide(node.name, node.display)
            }}
          >
            隐藏
          </button>
        )}
      </div>
    </div>
  )
})

export const NodePicker: React.FC<NodePickerProps> = ({ route, onSelectDone }) => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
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

  const handleSelect = useCallback(
    (name: string, display: string) => {
      void runAction(() => api.selectNode(route.id, name), `已切换至 ${display}`).then(() => {
        onSelectDone?.()
      })
    },
    [runAction, route.id, onSelectDone],
  )

  const handleHide = useCallback(
    (name: string, display: string) => {
      void runAction(() => api.hideNodes([name], true), `已隐藏 ${display}`)
    },
    [runAction],
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          className="input"
          style={{ flex: '1 1 180px' }}
          aria-label="搜索节点"
          placeholder="搜索节点名、城市或协议…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="select"
          aria-label="按订阅筛选"
          value={providerId}
          onChange={(e) => setProviderId(e.target.value)}
        >
          <option value="">全部订阅 ({nodes.length})</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.nodes})
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="排序方式"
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
          {filtered.map((n) => (
            <NodeRow
              key={n.name}
              node={n}
              routeId={route.id}
              routeNode={route.node}
              onSelect={handleSelect}
              onHide={handleHide}
            />
          ))}
        </div>
      )}
    </div>
  )
}
