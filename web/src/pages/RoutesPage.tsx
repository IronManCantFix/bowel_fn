import React, { useMemo, useState } from 'react'
import { api } from '../api/client'
import { routeCssColor } from '../state/format'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import type { RoutePolicy, RouteView } from '../types/bowel'
import { NodePicker } from '../components/NodePicker'
import { RulesPanel } from '../components/RulesPanel'
import {
  applyDraftTo,
  buildStrategyPolicy,
  isDownloadStrategy,
  policyMode,
  withDraftChange,
  type PolicyDraft,
} from './routesHelpers'

export const RoutesPage: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const routes = snapshot?.routes ?? []
  const imported = snapshot?.imported
  const providersWithRouting = (snapshot?.providers ?? []).filter((p) => (p.routing?.groups || 0) > 0)

  const [subView, setSubView] = useState<'groups' | 'rules'>('groups')
  const [selectedId, setSelectedId] = useState<string>(routes[0]?.id || 'default')
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameText, setRenameText] = useState('')
  const [drafts, setDrafts] = useState<Record<string, PolicyDraft>>({})
  const [pickingId, setPickingId] = useState<string | null>(null)

  const selected = useMemo(
    () => routes.find((r) => r.id === selectedId) || routes[0],
    [routes, selectedId],
  )

  const isFixed = (id: string) => id === 'default' || id === 'direct' || id === 'reject'

  const currentStrategy = (policy?: RoutePolicy) => {
    const mode = policyMode(policy)
    return mode
  }

  const strategyWord = (route: RouteView) => {
    if (route.direct) return route.reject ? '拒绝' : '直连'
    const mode = policyMode(route.policy)
    if (mode === 'order') return '顺序选择'
    if (mode === 'fixed') return '固定节点'
    return isDownloadStrategy(route.policy) ? '自动最快 · 下载速度' : '自动最快'
  }

  const changeDraft = (route: RouteView, fn: (cur: RoutePolicy) => void) => {
    setDrafts((prev) => {
      const next = { ...prev }
      const draft = withDraftChange(route.policy ?? {}, prev[route.id], fn)
      if (draft) next[route.id] = draft
      else delete next[route.id]
      return next
    })
  }

  const removeDraft = (routeId: string) => {
    setDrafts((prev) => {
      if (!(routeId in prev)) return prev
      const next = { ...prev }
      delete next[routeId]
      return next
    })
    setPickingId((prev) => (prev === routeId ? null : prev))
  }

  const applyDraft = (route: RouteView) => {
    const draft = drafts[route.id]
    if (!draft) return
    const merged = applyDraftTo(route.policy ?? {}, draft)
    void runAction(() => api.setRoutePolicy(route.id, merged), '已应用更改').then((snap) => {
      if (snap) removeDraft(route.id)
    })
  }

  return (
    <div className="page-wrap">
      {/* Header bar: sub-view & routing source */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="pill-group">
          <button
            type="button"
            className={subView === 'groups' ? 'pill-opt on' : 'pill-opt'}
            onClick={() => setSubView('groups')}
          >
            路由组与节点
          </button>
          <button
            type="button"
            className={subView === 'rules' ? 'pill-opt on' : 'pill-opt'}
            onClick={() => setSubView('rules')}
          >
            规则与规则集 ({snapshot?.ruleCount ?? 0})
          </button>
        </div>

        {providersWithRouting.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span className="muted">路由来源：</span>
            <select
              className="select"
              aria-label="路由来源"
              value={imported ? imported.provider : ''}
              disabled={busy}
              onChange={(e) =>
                void runAction(() => api.setRoutingSource(e.target.value, false), '已切换路由来源')
              }
            >
              <option value="">Bowel 路由组（推荐）</option>
              {providersWithRouting.map((p) => (
                <option key={p.id} value={p.id}>
                  订阅自带：{p.name} ({p.routing.groups} 组)
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Imported Provider Routing Mode */}
      {imported ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <div className="card">
            <div className="card-head">
              <div>
                <div className="kicker">订阅自带路由</div>
                <strong style={{ fontSize: 15 }}>
                  {imported.name}（{imported.groups.length} 个分组 · {imported.rules} 条规则）
                </strong>
              </div>
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                onClick={() => void runAction(() => api.setRoutingSource('', false), '已切回 Bowel 路由组')}
              >
                切回 Bowel 路由
              </button>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {imported.groups.map((g) => (
                <div key={g.name} className="card" style={{ padding: '12px 14px', background: 'var(--sheet)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div>
                      <strong>{g.name}</strong>{' '}
                      <span className="badge">{g.kind}</span>
                    </div>
                    <span className="muted" style={{ fontSize: 12 }}>
                      当前：{g.now || '—'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {g.members.map((m) => (
                      <button
                        key={m.name}
                        type="button"
                        disabled={!g.selectable || busy}
                        className={g.now === m.name ? 'btn sm primary' : 'btn sm'}
                        onClick={() =>
                          void runAction(() => api.selectImportedMember(g.name, m.name), `${g.name} → ${m.name}`)
                        }
                      >
                        <span>{m.name}</span>
                        {m.tested && m.delay > 0 && (
                          <span className="num" style={{ opacity: 0.75 }}>
                            {m.delay}ms
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : subView === 'rules' ? (
        <RulesPanel />
      ) : (
        <div className="routes-layout">
          {/* Left: Route Groups List */}
          <aside className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="kicker">路由组（匹配按从上到下）</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {routes.map((r, idx) => {
                const active = selected?.id === r.id
                const canMove = r.id !== 'default'
                return (
                  <div
                    key={r.id}
                    className={active ? 'route-list-item active' : 'route-list-item'}
                    role="button"
                    tabIndex={0}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => {
                      setSelectedId(r.id)
                      setRenaming(false)
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return
                      if (e.target !== e.currentTarget) return
                      e.preventDefault()
                      setSelectedId(r.id)
                      setRenaming(false)
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span className="route-dot" style={{ background: routeCssColor(r.color, r.id) }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span>{r.name}</span>
                          {drafts[r.id] && (
                            <span className="badge warn" title="这个路由组的节点范围或顺序有更改还没有应用">
                              未应用
                            </span>
                          )}
                        </div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {r.rules} 条规则 · {strategyWord(r)}
                        </div>
                      </div>
                    </div>
                    {canMove && (
                      <div style={{ display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                        {idx > 0 && routes[idx - 1].id !== 'default' && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 22, height: 22, fontSize: 11 }}
                            title="上移"
                            disabled={busy}
                            onClick={() => void runAction(() => api.reorderRoutes(r.id, routes[idx - 1].id))}
                          >
                            ↑
                          </button>
                        )}
                        {idx < routes.length - 1 && routes[idx + 1].id !== 'default' && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 22, height: 22, fontSize: 11 }}
                            title="下移"
                            disabled={busy}
                            onClick={() => void runAction(() => api.reorderRoutes(r.id, routes[idx + 1].id))}
                          >
                            ↓
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!newName.trim()) return
                void runAction(() => api.createRoute(newName.trim()), '已创建路由组').then((res) => {
                  if (res?.id) {
                    setSelectedId(res.id)
                    setNewName('')
                  }
                })
              }}
              style={{ display: 'flex', gap: 6, marginTop: 6, paddingTop: 10, borderTop: '1px solid var(--hair2)' }}
            >
              <input
                className="input"
                style={{ flex: 1, minWidth: 0 }}
                aria-label="新建路由组名"
                placeholder="新建路由组名…"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn sm primary" disabled={busy || !newName.trim()}>
                新建
              </button>
            </form>
          </aside>

          {/* Right: Selected Route Detail & Node Picker */}
          {selected && (
            <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card-head" style={{ marginBottom: 0, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    className="route-dot"
                    style={{ width: 10, height: 10, background: routeCssColor(selected.color, selected.id) }}
                  />
                  {renaming ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!renameText.trim()) return
                        void runAction(() => api.renameRoute(selected.id, renameText.trim()), '已重命名').then(() =>
                          setRenaming(false),
                        )
                      }}
                      style={{ display: 'flex', gap: 6 }}
                    >
                      <input
                        className="input"
                        aria-label="路由组新名称"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        autoFocus
                      />
                      <button type="submit" className="btn sm primary">
                        保存
                      </button>
                      <button type="button" className="btn sm" onClick={() => setRenaming(false)}>
                        取消
                      </button>
                    </form>
                  ) : (
                    <div>
                      <h2 style={{ margin: 0, fontSize: 18 }}>{selected.name}</h2>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {selected.summary || `${selected.rules} 条规则`}
                      </div>
                    </div>
                  )}
                </div>

                {!isFixed(selected.id) && !renaming && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        setRenameText(selected.name)
                        setRenaming(true)
                      }}
                    >
                      重命名
                    </button>
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`确定删除路由组「${selected.name}」吗？其规则将移至默认路由。`)) {
                          void runAction(() => api.deleteRoute(selected.id), '已删除路由组').then((snap) => {
                            if (snap) removeDraft(selected.id)
                          })
                        }
                      }}
                    >
                      删除
                    </button>
                  </div>
                )}
              </div>

              {!selected.direct && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 12,
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-box)',
                    background: 'var(--paper2)',
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>选节点策略</span>
                  <div className="pill-group">
                    {(
                      [
                        ['auto', '自动最快'],
                        ['order', '顺序选择'],
                        ['fixed', '固定节点'],
                      ] as const
                    ).map(([st, label]) => {
                      const cur = currentStrategy(selected.policy)
                      const blockedByDraft = Boolean(drafts[selected.id])
                      return (
                        <button
                          key={st}
                          type="button"
                          className={cur === st ? 'pill-opt on' : 'pill-opt'}
                          disabled={busy || blockedByDraft}
                          title={
                            blockedByDraft
                              ? '请先应用或放弃当前路由组未应用的节点更改'
                              : st === 'order'
                                ? '按顺序使用节点：前面的不通就换下一个，恢复后回到第 1 位'
                                : undefined
                          }
                          onClick={() => {
                            const nextPolicy = buildStrategyPolicy(st, selected.policy, 6, selected.node)
                            void runAction(
                              () => api.setRoutePolicy(selected.id, nextPolicy),
                              `策略已设为${label}`,
                            ).then((snap) => {
                              if (snap) removeDraft(selected.id)
                            })
                          }}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>

                  {selected.id !== 'default' && (
                    <label
                      style={{
                        marginLeft: 'auto',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12.5,
                        cursor: 'pointer',
                      }}
                    >
                      <span>出口锁（无节点时拒绝直连）</span>
                      <button
                        type="button"
                        className={selected.locked ? 'switch on' : 'switch'}
                        disabled={busy || Boolean(drafts[selected.id])}
                        role="switch"
                        aria-checked={!!selected.locked}
                        aria-label="出口锁"
                        title={
                          drafts[selected.id] ? '请先应用或放弃当前路由组未应用的节点更改' : undefined
                        }
                        onClick={() =>
                          void runAction(
                            () => api.setRouteLock(selected.id, !selected.locked),
                            !selected.locked ? '已开启出口锁' : '已关闭出口锁',
                          )
                        }
                      />
                    </label>
                  )}
                </div>
              )}

              {drafts[selected.id] && (
                <div
                  className="card"
                  style={{
                    padding: '10px 12px',
                    background: 'var(--paper2)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 10,
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                    <strong style={{ fontSize: 13 }}>节点的更改还没有应用</strong>
                    <span className="muted" style={{ fontSize: 12 }}>
                      应用时会重新加载一次内核配置，所有经过代理节点的连接会断开一次，其他路由组也一样。
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busy}
                      title="放弃这些更改，回到正在生效的设置"
                      onClick={() => removeDraft(selected.id)}
                    >
                      放弃更改
                    </button>
                    <button
                      type="button"
                      className="btn sm primary"
                      disabled={busy}
                      title="应用这些更改：经过代理节点的连接会断开一次"
                      onClick={() => applyDraft(selected)}
                    >
                      应用更改
                    </button>
                  </div>
                </div>
              )}

              {selected.direct ? (
                <div className="muted" style={{ fontSize: 13 }}>
                  {selected.reject
                    ? '命中该路由组的流量将被内核直接拒绝（REJECT）。'
                    : '命中该路由组的流量将不经过代理节点，直接连接目标地址（DIRECT）。'}
                </div>
              ) : (
                <NodePicker
                  route={selected}
                  draft={drafts[selected.id]}
                  onDraftChange={(fn) => changeDraft(selected, fn)}
                  picking={pickingId === selected.id}
                  onPickingChange={(on) =>
                    setPickingId((prev) => (on ? selected.id : prev === selected.id ? null : prev))
                  }
                  selectDisabled={Boolean(drafts[selected.id])}
                />
              )}
            </section>
          )}
        </div>
      )}
    </div>
  )
}
