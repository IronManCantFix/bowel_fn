import React, { useCallback, useMemo, useState } from 'react'
import { api } from '../api/client'
import { delayTone } from '../state/format'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import type { NodeView, RoutePolicy, RouteView } from '../types/bowel'
import {
  filterAndSortNodes,
  groupRegions,
  nodeDelayForRoute,
  nodeInScope,
  policyMode,
  policyWithDraft,
  shiftInOrder,
  toggleInList,
  withoutPicks,
  type PolicyDraft,
} from '../pages/routesHelpers'
import { FlagIcon } from './FlagIcon'

interface NodePickerProps {
  route: RouteView
  /** The group's node-range/order changes not applied yet. */
  draft?: PolicyDraft | null
  /** Edits the draft; the page applies or discards it. */
  onDraftChange?: (fn: (cur: RoutePolicy) => void) => void
  /** 自动最快's hand-picking mode: ticking nodes edits the range. */
  picking?: boolean
  onPickingChange?: (picking: boolean) => void
  /** A draft is in the way of switching to another strategy. */
  selectDisabled?: boolean
  onSelectDone?: () => void
}

interface NodeRowProps {
  node: NodeView
  routeId: string
  active: boolean
  picked?: boolean
  picking?: boolean
  adding?: boolean
  hideable?: boolean
  onChoose?: (name: string, display: string) => void
  onHide?: (name: string, display: string) => void
  onTogglePick?: (name: string) => void
  onAddOrder?: (name: string) => void
}

/**
 * One node in the list. It is kept apart, and kept as it is, so that a tick
 * that says nothing about this node does not draw it again.
 */
const NodeRow: React.FC<NodeRowProps> = React.memo(
  ({
    node,
    routeId,
    active,
    picked = false,
    picking = false,
    adding = false,
    hideable = false,
    onChoose,
    onHide,
    onTogglePick,
    onAddOrder,
  }) => {
    const t = nodeDelayForRoute(node, routeId)
    const tone = delayTone(t.delay, t.tested)

    const activate = () => {
      if (picking) {
        onTogglePick?.(node.name)
      } else if (adding) {
        onAddOrder?.(node.name)
      } else {
        onChoose?.(node.name, node.display)
      }
    }
    const clickable = Boolean(picking ? onTogglePick : adding ? onAddOrder : onChoose)

    return (
      <div
        className={active && !picking ? 'node-row active' : picked ? 'node-row picked' : 'node-row'}
        role={picking ? 'checkbox' : 'button'}
        tabIndex={clickable ? 0 : -1}
        aria-checked={picking ? picked : undefined}
        aria-pressed={picking ? undefined : active}
        aria-label={picking ? `${node.display}${picked ? '（已选）' : ''}` : undefined}
        onClick={clickable ? activate : undefined}
        onKeyDown={(e) => {
          if (!clickable) return
          if (e.key !== 'Enter' && e.key !== ' ') return
          if (e.target !== e.currentTarget) return
          e.preventDefault()
          activate()
        }}
        style={clickable ? undefined : { cursor: 'default' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          {picking && (
            <span
              aria-hidden="true"
              style={{
                width: 16,
                height: 16,
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 4,
                border: '1px solid var(--hair)',
                background: picked ? 'var(--ink)' : 'transparent',
                color: 'var(--paper)',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {picked ? '✓' : ''}
            </span>
          )}
          <FlagIcon code={node.where?.place?.country} emoji={node.where?.place?.flag} />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: active || picked ? 700 : 600,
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
          {adding && (
            <span aria-hidden="true" className="muted" style={{ fontSize: 13, fontWeight: 700 }}>
              ＋
            </span>
          )}
          {hideable && !picking && !adding && (
            <button
              type="button"
              className="btn sm"
              title="隐藏此节点"
              onClick={(e) => {
                e.stopPropagation()
                onHide?.(node.name, node.display)
              }}
            >
              隐藏
            </button>
          )}
        </div>
      </div>
    )
  },
)

interface OrderRowProps {
  name: string
  node?: NodeView
  place: number
  total: number
  routeId: string
  current: boolean
  onMove: (name: string, by: number) => void
  onRemove: (name: string) => void
}

const OrderRow: React.FC<OrderRowProps> = ({ name, node, place, total, routeId, current, onMove, onRemove }) => {
  const display = node?.display || name
  const t = node ? nodeDelayForRoute(node, routeId) : null
  const tone = t ? delayTone(t.delay, t.tested) : 'muted'
  return (
    <div
      className={current ? 'node-row active' : 'node-row'}
      role="group"
      aria-label={`第 ${place} 位 ${display}`}
      style={{ cursor: 'default' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <span className="num muted" style={{ width: 18, flexShrink: 0, fontWeight: 700 }}>
          {place}
        </span>
        {node ? <FlagIcon code={node.where?.place?.country} emoji={node.where?.place?.flag} /> : null}
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontWeight: current ? 700 : 600,
              fontSize: 13,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {current && <span aria-label="当前使用">◆ </span>}
            {display}
            {!node && (
              <span className="badge warn" style={{ marginLeft: 6 }}>
                已不在订阅
              </span>
            )}
          </div>
          {node && (
            <div className="muted" style={{ fontSize: 11, display: 'flex', gap: 6 }}>
              <span>{node.type}</span>
              {node.where?.place?.city && <span>{node.where.place.city}</span>}
            </div>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {t && (
          <span className={`num delay-tag ${tone}`} title={t.refused ? '目标站点拒绝该出口' : t.error || ''}>
            {!t.tested ? '未测' : t.delay > 0 ? `${t.delay} ms` : t.refused ? '被拒' : '超时'}
          </span>
        )}
        <button
          type="button"
          className="icon-btn"
          style={{ width: 24, height: 24, fontSize: 12 }}
          aria-label={`上移 ${display}`}
          title="上移"
          disabled={place <= 1}
          onClick={() => onMove(name, -1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 24, height: 24, fontSize: 12 }}
          aria-label={`下移 ${display}`}
          title="下移"
          disabled={place >= total}
          onClick={() => onMove(name, 1)}
        >
          ↓
        </button>
        <button
          type="button"
          className="icon-btn"
          style={{ width: 24, height: 24, fontSize: 12 }}
          aria-label={`移出备用顺序 ${display}`}
          title="移出备用顺序"
          onClick={() => onRemove(name)}
        >
          ×
        </button>
      </div>
    </div>
  )
}

const PICK_NOTE =
  '勾选的节点就是范围，自动最快只在它们之间选；一个都不勾就是地区和来源里的全部。订阅更新后按名字保留。'
const EXCEPT_NOTE =
  '划掉的节点被排除，其余节点仍按地区和来源筛选。订阅更新后按名字保留。'

export const NodePicker: React.FC<NodePickerProps> = ({
  route,
  draft,
  onDraftChange,
  picking = false,
  onPickingChange,
  selectDisabled = false,
  onSelectDone,
}) => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const [query, setQuery] = useState('')
  const [providerId, setProviderId] = useState('')
  const [region, setRegion] = useState('')
  const [sort, setSort] = useState<'delay' | 'ping' | 'name'>('delay')

  const nodes = snapshot?.nodes ?? []
  const providers = snapshot?.providers ?? []
  const saved = route.policy ?? {}
  const policy = policyWithDraft(saved, draft)
  const mode = policyMode(policy)
  const autoPicking = mode === 'auto' && picking
  const downloadEvery = policy.downloadEvery ?? 0

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.name, n])), [nodes])

  const editPolicy = useCallback(
    (fn: (cur: RoutePolicy) => void) => {
      onDraftChange?.(fn)
    },
    [onDraftChange],
  )

  const allRegions = useMemo(() => groupRegions(nodes), [nodes])

  // 自动最快's range regions: the regions there are nodes in, plus any
  // already selected one whose nodes are gone, so it can be unticked.
  const scopeRegions = useMemo(() => {
    const out = allRegions.map((r) => ({ code: r.code, count: r.count }))
    for (const raw of policy.regions ?? []) {
      const code = raw.toUpperCase()
      if (!out.some((r) => r.code === code)) out.push({ code, count: 0 })
    }
    return out
  }, [allRegions, policy.regions])

  const scopeProviders = useMemo(() => {
    const out: { id: string; name: string; count: number }[] = []
    const seen = new Set<string>()
    for (const p of providers) {
      out.push({ id: p.id, name: p.name, count: p.nodes })
      seen.add(p.id)
    }
    for (const n of nodes) {
      if (!n.provider || seen.has(n.provider)) continue
      seen.add(n.provider)
      out.push({ id: n.provider, name: n.provider, count: nodes.filter((x) => x.provider === n.provider).length })
    }
    for (const id of policy.providers ?? []) {
      if (seen.has(id)) continue
      seen.add(id)
      out.push({ id, name: id, count: 0 })
    }
    return out
  }, [providers, nodes, policy.providers])

  const gonePicks = useMemo(
    () => (policy.nodes ?? []).filter((name) => !nodeMap.has(name)),
    [policy.nodes, nodeMap],
  )

  const listedPolicy = autoPicking ? withoutPicks(policy) : policy
  const inRangeNodes = mode === 'auto' ? nodes.filter((n) => nodeInScope(listedPolicy, n)) : nodes

  const filtered = useMemo(
    () =>
      filterAndSortNodes(inRangeNodes, route.id, {
        query,
        providerId: mode === 'auto' ? '' : providerId,
        region: mode === 'auto' ? '' : region,
        sort,
      }),
    [inRangeNodes, route.id, query, providerId, region, sort, mode],
  )

  const order = policy.order ?? []
  const orderedNodes = useMemo(
    () => order.map((name) => ({ name, node: nodeMap.get(name) })),
    [order, nodeMap],
  )
  const addable = mode === 'order' ? filtered.filter((n) => !order.includes(n.name)) : filtered

  const handleSelect = useCallback(
    (name: string, display: string) => {
      if (selectDisabled) return
      void runAction(() => api.selectNode(route.id, name), `已切换至 ${display}`).then(() => {
        onSelectDone?.()
      })
    },
    [runAction, route.id, onSelectDone, selectDisabled],
  )

  const handleHide = useCallback(
    (name: string, display: string) => {
      void runAction(() => api.hideNodes([name], true), `已隐藏 ${display}`)
    },
    [runAction],
  )

  const handleTogglePick = useCallback(
    (name: string) => {
      editPolicy((cur) => {
        const next = toggleInList(cur.nodes, name)
        cur.nodes = next.length > 0 ? next : undefined
        if (!cur.nodes) cur.exceptNodes = false
      })
    },
    [editPolicy],
  )

  const handleAddOrder = useCallback(
    (name: string) => {
      editPolicy((cur) => {
        if (!(cur.order ?? []).includes(name)) cur.order = [...(cur.order ?? []), name]
      })
    },
    [editPolicy],
  )

  const handleRemoveOrder = useCallback(
    (name: string) => {
      editPolicy((cur) => {
        const next = (cur.order ?? []).filter((n) => n !== name)
        cur.order = next.length > 0 ? next : undefined
      })
    },
    [editPolicy],
  )

  const handleMoveOrder = useCallback(
    (name: string, by: number) => {
      editPolicy((cur) => {
        cur.order = shiftInOrder(cur.order, name, by)
      })
    },
    [editPolicy],
  )

  const chooseDelay = () => {
    const next: RoutePolicy = { ...saved, mode: 'auto', downloadEvery: 0 }
    void runAction(() => api.setRoutePolicy(route.id, next), '已改为延迟最低')
  }

  const chooseDownload = (hours: number) => {
    const next: RoutePolicy = { ...saved, mode: 'auto', downloadEvery: hours }
    void runAction(() => api.setRoutePolicy(route.id, next), `已改为下载最快（每 ${hours} 小时）`)
  }

  const listedNames =
    mode === 'order'
      ? [...order, ...filtered.filter((n) => !order.includes(n.name)).map((n) => n.name)]
      : filtered.map((n) => n.name)

  const brokenNote = (() => {
    if (route.direct) return ''
    switch (route.broken) {
      case 'fixed':
        return '固定节点不通。固定节点不会自动切换，请换一个能用的。'
      case 'order':
        return '备用顺序里的节点都不通。加入能用的节点，或换一种策略。'
      case 'scope':
        return '这个范围里没有可用节点，请放宽地区、来源或勾选的节点。范围不会被悄悄放宽。'
      case 'all':
        return '这个路由组的所有节点都不通。'
      default:
        return ''
    }
  })()

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Search, display filters and tests */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          className="input"
          style={{ flex: '1 1 180px' }}
          aria-label="搜索节点"
          placeholder="搜索节点名、城市或协议…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {mode !== 'auto' && (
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
        )}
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
          disabled={busy || listedNames.length === 0}
          onClick={() =>
            void runAction(() => api.downloadTest(route.id, listedNames.slice(0, 5)), '下载测速完成')
          }
        >
          下载测速
        </button>
      </div>

      {mode !== 'auto' && allRegions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className={region === '' ? 'btn sm primary' : 'btn sm'}
            onClick={() => setRegion('')}
          >
            全部地区
          </button>
          {allRegions.slice(0, 12).map((r) => (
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

      {mode === 'auto' && (
        <div
          style={{
            display: 'grid',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--radius-box)',
            background: 'var(--paper2)',
            fontSize: 12.5,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontWeight: 600, minWidth: 36 }}>地区</span>
            <button
              type="button"
              className={(policy.regions?.length ?? 0) === 0 ? 'btn sm primary' : 'btn sm'}
              onClick={() => editPolicy((cur) => { cur.regions = undefined })}
            >
              全部地区
            </button>
            {scopeRegions.map((r) => {
              const on = (policy.regions ?? []).map((x) => x.toUpperCase()).includes(r.code)
              return (
                <button
                  key={r.code}
                  type="button"
                  className={on ? 'btn sm primary' : 'btn sm'}
                  aria-pressed={on}
                  onClick={() =>
                    editPolicy((cur) => {
                      const next = toggleInList((cur.regions ?? []).map((x) => x.toUpperCase()), r.code)
                      cur.regions = next.length > 0 ? next : undefined
                    })
                  }
                >
                  <FlagIcon code={r.code} />
                  <span>{r.code}</span>
                  <span className="num" style={{ opacity: 0.7 }}>
                    {r.count}
                  </span>
                </button>
              )
            })}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontWeight: 600, minWidth: 36 }}>来源</span>
            <button
              type="button"
              className={(policy.providers?.length ?? 0) === 0 ? 'btn sm primary' : 'btn sm'}
              onClick={() =>
                editPolicy((cur) => {
                  cur.providers = undefined
                  cur.exceptProviders = false
                })
              }
            >
              全部来源
            </button>
            {scopeProviders.map((p) => {
              const on = (policy.providers ?? []).includes(p.id)
              return (
                <button
                  key={p.id}
                  type="button"
                  className={on ? 'btn sm primary' : 'btn sm'}
                  aria-pressed={on}
                  onClick={() =>
                    editPolicy((cur) => {
                      const next = toggleInList(cur.providers, p.id)
                      cur.providers = next.length > 0 ? next : undefined
                      if (!cur.providers) cur.exceptProviders = false
                    })
                  }
                >
                  {p.name}
                  <span className="num" style={{ opacity: 0.7 }}>
                    {p.count}
                  </span>
                </button>
              )
            })}
            {(policy.providers?.length ?? 0) > 0 && (
              <span className="pill-group" role="group" aria-label="来源范围">
                <button
                  type="button"
                  className={policy.exceptProviders ? 'pill-opt' : 'pill-opt on'}
                  onClick={() => editPolicy((cur) => { cur.exceptProviders = false })}
                >
                  只用所选
                </button>
                <button
                  type="button"
                  className={policy.exceptProviders ? 'pill-opt on' : 'pill-opt'}
                  onClick={() => editPolicy((cur) => { cur.exceptProviders = true })}
                >
                  排除所选
                </button>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontWeight: 600, minWidth: 36 }}>节点</span>
            <span className="muted">
              {(policy.nodes?.length ?? 0) > 0
                ? policy.exceptNodes
                  ? `已排除 ${policy.nodes!.length} 个`
                  : `已选 ${policy.nodes!.length} 个`
                : autoPicking
                  ? '挑选中'
                  : '全部节点'}
            </span>
            <button
              type="button"
              className={(policy.nodes?.length ?? 0) === 0 && !autoPicking ? 'btn sm primary' : 'btn sm'}
              onClick={() =>
                editPolicy((cur) => {
                  cur.nodes = undefined
                  cur.exceptNodes = false
                })
              }
            >
              全部节点
            </button>
            <button
              type="button"
              className={autoPicking ? 'btn sm primary' : 'btn sm'}
              onClick={() => onPickingChange?.(!autoPicking)}
            >
              {autoPicking ? '完成挑选' : (policy.nodes?.length ?? 0) > 0 ? '在列表里改选…' : '在列表里挑选…'}
            </button>
            {(policy.nodes?.length ?? 0) > 0 && (
              <span className="pill-group" role="group" aria-label="节点范围">
                <button
                  type="button"
                  className={policy.exceptNodes ? 'pill-opt' : 'pill-opt on'}
                  onClick={() => editPolicy((cur) => { cur.exceptNodes = false })}
                >
                  只用所选
                </button>
                <button
                  type="button"
                  className={policy.exceptNodes ? 'pill-opt on' : 'pill-opt'}
                  onClick={() => editPolicy((cur) => { cur.exceptNodes = true })}
                >
                  排除所选
                </button>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontWeight: 600, minWidth: 36 }}>选法</span>
            <span className="pill-group" role="group" aria-label="自动选择方式">
              <button
                type="button"
                className={downloadEvery === 0 ? 'pill-opt on' : 'pill-opt'}
                disabled={busy}
                onClick={chooseDelay}
              >
                延迟最低
              </button>
              <button
                type="button"
                className={downloadEvery > 0 ? 'pill-opt on' : 'pill-opt'}
                disabled={busy}
                onClick={() => chooseDownload(downloadEvery > 0 ? downloadEvery : 6)}
              >
                下载最快
              </button>
            </span>
            {downloadEvery > 0 && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>测速间隔</span>
                <select
                  className="select"
                  aria-label="下载测速间隔"
                  value={downloadEvery}
                  disabled={busy}
                  onChange={(e) => chooseDownload(Number(e.target.value))}
                >
                  <option value={6}>每 6 小时</option>
                  <option value={12}>每 12 小时</option>
                  <option value={24}>每 24 小时</option>
                </select>
              </label>
            )}
          </div>

          {autoPicking && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span className="muted" style={{ flex: 1 }}>
                {policy.exceptNodes ? EXCEPT_NOTE : PICK_NOTE} 点节点勾选或取消，改好后点「应用更改」。
              </span>
              <button type="button" className="btn sm" onClick={() => onPickingChange?.(false)}>
                完成
              </button>
            </div>
          )}

          {downloadEvery > 0 && route.download && (
            <div className="muted">
              上次下载测速：{route.download.node || '无可用节点'}
              {route.download.mbps ? ` · ${route.download.mbps.toFixed(1)} Mbps` : ''}
              {route.download.at ? ` · ${new Date(route.download.at).toLocaleString('zh-CN')}` : ''}
              {route.download.next ? `；下次 ${new Date(route.download.next).toLocaleString('zh-CN')}` : ''}
            </div>
          )}
        </div>
      )}

      {mode === 'order' && (
        <div style={{ display: 'grid', gap: 8 }}>
          <div className="kicker">备用顺序 · {order.length}（不通时用下一个，恢复后回到第 1 位）</div>
          {orderedNodes.length === 0 ? (
            <div className="muted" style={{ fontSize: 12.5 }}>
              还没有顺序，点击下方节点加入。延迟高但还通的时候不会切换。
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {orderedNodes.map(({ name, node }, idx) => (
                <OrderRow
                  key={name}
                  name={name}
                  node={node}
                  place={idx + 1}
                  total={orderedNodes.length}
                  routeId={route.id}
                  current={route.node === name && !route.broken}
                  onMove={handleMoveOrder}
                  onRemove={handleRemoveOrder}
                />
              ))}
            </div>
          )}
          <div className="kicker" style={{ marginTop: 4 }}>
            点击加入顺序
          </div>
        </div>
      )}

      {mode === 'fixed' && (
        <div className="muted" style={{ fontSize: 12.5 }}>
          点击节点固定使用它。固定节点不通时不会自动切换。
        </div>
      )}

      {brokenNote && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 'var(--radius-box)',
            border: '1px solid var(--signal)',
            color: 'var(--signal)',
            fontSize: 12.5,
          }}
        >
          {brokenNote}
        </div>
      )}

      {autoPicking && gonePicks.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <div className="kicker">已不在当前订阅里的勾选（点 × 去掉）</div>
          {gonePicks.map((name) => (
            <div key={name} className="node-row" style={{ cursor: 'default' }}>
              <span style={{ fontSize: 13 }}>{name}</span>
              <button
                type="button"
                className="btn sm"
                aria-label={`去掉 ${name}`}
                onClick={() => handleTogglePick(name)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {mode === 'order' ? (
        <>
          {addable.length === 0 ? (
            <div className="muted" style={{ padding: '16px 0', textAlign: 'center', fontSize: 13 }}>
              {nodes.length === 0
                ? '暂无节点。请先在「订阅」页导入订阅。'
                : '没有可加入顺序的节点（已全部在顺序里或不符合筛选条件）。'}
            </div>
          ) : (
            <div className="node-grid">
              {addable.map((n) => (
                <NodeRow
                  key={n.name}
                  node={n}
                  routeId={route.id}
                  active={false}
                  adding
                  onAddOrder={handleAddOrder}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {autoPicking && (
            <div className="kicker">
              {policy.exceptNodes ? '点击节点改选要排除的节点' : '点击节点勾选范围（可多选）'}
            </div>
          )}
          {addable.length === 0 ? (
            <div className="muted" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>
              {mode === 'auto'
                ? '当前范围内没有节点。请放宽地区、来源或勾选的节点，或在「订阅」页导入订阅。'
                : '暂无符合条件的节点。请先在「订阅」页导入订阅或放宽筛选条件。'}
            </div>
          ) : (
            <div className="node-grid">
              {addable.map((n) => (
                <NodeRow
                  key={n.name}
                  node={n}
                  routeId={route.id}
                  active={!autoPicking && route.node === n.name}
                  picked={autoPicking && (policy.nodes ?? []).includes(n.name)}
                  picking={autoPicking}
                  hideable={!n.fromConfig}
                  onTogglePick={autoPicking ? handleTogglePick : undefined}
                  onChoose={selectDisabled ? undefined : handleSelect}
                  onHide={handleHide}
                />
              ))}
            </div>
          )}
        </>
      )}

      {selectDisabled && mode !== 'order' && (
        <div className="muted" style={{ fontSize: 12 }}>
          当前有未应用的更改。请先应用或放弃，再切换固定节点。
        </div>
      )}
    </div>
  )
}
