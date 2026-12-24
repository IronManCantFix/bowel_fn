import React, { useMemo, useState } from 'react'
import { api } from '../api/client'
import { routeCssColor } from '../state/format'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import { NodePicker } from '../components/NodePicker'
import { RulesPanel } from '../components/RulesPanel'
import { buildStrategyPolicy, isDownloadStrategy } from './routesHelpers'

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

  const selected = useMemo(
    () => routes.find((r) => r.id === selectedId) || routes[0],
    [routes, selectedId],
  )

  const isFixed = (id: string) => id === 'default' || id === 'direct' || id === 'reject'

  const currentStrategy = (policy?: { mode?: string; downloadEvery?: number }) => {
    if (isDownloadStrategy(policy)) return 'download'
    if (policy?.mode === 'fixed') return 'fixed'
    if (policy?.mode === 'order') return 'order'
    return 'auto'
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
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{r.name}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {r.rules} 条规则 · {r.direct ? (r.reject ? '拒绝' : '直连') : r.auto ? '自动最快' : '手动/固定'}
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
                          void runAction(() => api.deleteRoute(selected.id), '已删除路由组')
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
                        ['order', '顺序备用'],
                        ['fixed', '固定节点'],
                        ['download', '下载最快'],
                      ] as const
                    ).map(([st, label]) => {
                      const cur = currentStrategy(selected.policy)
                      return (
                        <button
                          key={st}
                          type="button"
                          className={cur === st ? 'pill-opt on' : 'pill-opt'}
                          disabled={busy}
                          onClick={() => {
                            const nextPolicy = buildStrategyPolicy(st, selected.policy)
                            void runAction(() => api.setRoutePolicy(selected.id, nextPolicy), `策略已设为${label}`)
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
                        disabled={busy}
                        role="switch"
                        aria-checked={!!selected.locked}
                        aria-label="出口锁"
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

              {selected.direct ? (
                <div className="muted" style={{ fontSize: 13 }}>
                  {selected.reject
                    ? '命中该路由组的流量将被内核直接拒绝（REJECT）。'
                    : '命中该路由组的流量将不经过代理节点，直接连接目标地址（DIRECT）。'}
                </div>
              ) : (
                <NodePicker route={selected} />
              )}
            </section>
          )}
        </div>
      )}
    </div>
  )
}
