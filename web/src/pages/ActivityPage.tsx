import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { formatBytes, formatRate, routeCssColor } from '../state/format'
import { useBowelActions, useBowelSnapshot, useBowelTick } from '../state/store'
import type { Conn, LogLine } from '../types/bowel'
import { EventLines } from '../components/EventLines'
import { filterConnections, foldConsecutiveLogs, formatConnOrigin } from './activityHelpers'

export const ActivityPage: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { tick } = useBowelTick()
  const { runAction, busy } = useBowelActions()
  const routes = snapshot?.routes ?? []
  const devices = snapshot?.devices ?? []
  const notes = tick?.notes ?? []
  const events = tick?.events ?? []

  const [subTab, setSubTab] = useState<'conns' | 'events' | 'logs' | 'devices'>('conns')
  const [conns, setConns] = useState<Conn[]>([])
  const [connQuery, setConnQuery] = useState('')
  const [connStatus, setConnStatus] = useState('')
  const [connRoute, setConnRoute] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)

  const [logs, setLogs] = useState<LogLine[]>([])
  const [logLevel, setLogLevel] = useState('')
  const [logQuery, setLogQuery] = useState('')
  const lastSeqRef = useRef(0)

  // Poll connections every 1.2s while Connections tab is active and not paused.
  useEffect(() => {
    if (subTab !== 'conns' || paused) return
    let alive = true
    let timer: number | undefined
    const load = () => {
      api
        .getConnections()
        .then((list) => {
          if (alive) setConns(list)
        })
        .catch(() => {})
        .finally(() => {
          // The next reading waits for this one: two requests at once would
          // let an older answer overwrite a newer one.
          if (alive) timer = window.setTimeout(load, 1200)
        })
    }
    load()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [subTab, paused])

  // Poll incremental logs while Logs tab is active and not paused.
  useEffect(() => {
    if (subTab !== 'logs' || paused) return
    let alive = true
    let timer: number | undefined
    const load = () => {
      api
        .getLogs(lastSeqRef.current)
        .then((incoming) => {
          if (!alive || incoming.length === 0) return
          setLogs((prev) => {
            // Lines are kept by their number, so that a line that arrives
            // twice, or out of order, is only counted once.
            const seen = new Map(prev.map((l) => [l.seq, l]))
            for (const line of incoming) seen.set(line.seq, line)
            const next = [...seen.values()].sort((a, b) => a.seq - b.seq)
            return next.length > 500 ? next.slice(next.length - 500) : next
          })
          // The cursor only ever goes forward.
          lastSeqRef.current = Math.max(lastSeqRef.current, incoming[incoming.length - 1].seq)
        })
        .catch(() => {})
        .finally(() => {
          if (alive) timer = window.setTimeout(load, 1500)
        })
    }
    load()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [subTab, paused])

  const filteredConns = useMemo(
    () => filterConnections(conns, { query: connQuery, status: connStatus, route: connRoute }),
    [conns, connQuery, connStatus, connRoute],
  )

  const foldedLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase()
    const list = logs.filter((l) => {
      if (logLevel && l.level !== logLevel) return false
      if (q && !l.text.toLowerCase().includes(q)) return false
      return true
    })
    return foldConsecutiveLogs(list).reverse()
  }, [logs, logLevel, logQuery])

  const routeName = (id: string) => routes.find((r) => r.id === id)?.name || id || '—'
  const routeColor = (id: string) => {
    const r = routes.find((x) => x.id === id)
    return routeCssColor(r?.color || '', id)
  }

  return (
    <div className="page-wrap">
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="pill-group">
          <button
            type="button"
            className={subTab === 'conns' ? 'pill-opt on' : 'pill-opt'}
            onClick={() => setSubTab('conns')}
          >
            实时连接 ({conns.length})
          </button>
          <button
            type="button"
            className={subTab === 'events' ? 'pill-opt on' : 'pill-opt'}
            onClick={() => setSubTab('events')}
          >
            最近事件 ({notes.length + events.length})
          </button>
          <button
            type="button"
            className={subTab === 'logs' ? 'pill-opt on' : 'pill-opt'}
            onClick={() => setSubTab('logs')}
          >
            内核日志 ({logs.length})
          </button>
          <button
            type="button"
            className={subTab === 'devices' ? 'pill-opt on' : 'pill-opt'}
            onClick={() => setSubTab('devices')}
          >
            网关设备 ({devices.length})
          </button>
        </div>

        {(subTab === 'conns' || subTab === 'logs') && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn sm" onClick={() => setPaused((p) => !p)}>
              {paused ? '继续刷新' : '暂停刷新'}
            </button>
            {subTab === 'conns' && (
              <button
                type="button"
                className="btn sm danger"
                disabled={busy}
                onClick={() =>
                  void runAction(() => api.closeConnections([], true), '已关闭全部连接').then(() =>
                    api.getConnections().then(setConns).catch(() => {}),
                  )
                }
              >
                全部断开
              </button>
            )}
            {subTab === 'logs' && (
              <button type="button" className="btn sm" onClick={() => setLogs([])}>
                清空当前视图
              </button>
            )}
          </div>
        )}
      </div>

      {/* Connections Tab */}
      {subTab === 'conns' && (
        <section className="card">
          {snapshot?.settings?.findProcess === 'off' && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                marginBottom: 12,
                borderRadius: 'var(--r-sm)',
                background: 'var(--paper2)',
                border: '1px solid var(--hair2)',
                fontSize: 12,
              }}
            >
              <span className="muted">
                当前未开启本机进程识别（<code>findProcess: off</code>）。开启后可显示 NAS 本机服务/容器进程名；局域网其他设备受限于网络协议仅显示来源 IP。
              </span>
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                onClick={() =>
                  void runAction(() => api.updateSettings({ findProcess: 'strict' }), '已开启本机进程识别（strict）')
                }
              >
                开启本机进程识别
              </button>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            <input
              className="input"
              style={{ flex: '1 1 220px' }}
              aria-label="搜索连接"
              placeholder="搜索域名、IP、进程名、来源设备、节点或规则…"
              value={connQuery}
              onChange={(e) => setConnQuery(e.target.value)}
            />
            <select
              className="select"
              aria-label="按状态筛选"
              value={connStatus}
              onChange={(e) => setConnStatus(e.target.value)}
            >
              <option value="">全部状态</option>
              <option value="active">活跃中</option>
              <option value="failed">失败</option>
              <option value="blocked">已拦截</option>
              <option value="closed">已结束</option>
            </select>
            <select
              className="select"
              aria-label="按路由筛选"
              value={connRoute}
              onChange={(e) => setConnRoute(e.target.value)}
            >
              <option value="">全部路由</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {filteredConns.length === 0 ? (
            <div className="muted" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>
              暂无匹配的连接记录。
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>目标</th>
                    <th>路由 / 节点</th>
                    <th>进程 / 来源</th>
                    <th>状态</th>
                    <th style={{ textAlign: 'right' }}>流量 / 速率</th>
                    <th style={{ width: 64 }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredConns.slice(0, 150).map((c) => {
                    const isOpen = expandedId === c.id
                    const origin = formatConnOrigin(c)
                    return (
                      <React.Fragment key={c.id}>
                        <tr
                          style={{ cursor: 'pointer' }}
                          tabIndex={0}
                          aria-expanded={isOpen}
                          onClick={() => setExpandedId(isOpen ? null : c.id)}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter' && e.key !== ' ') return
                            if (e.target !== e.currentTarget) return
                            e.preventDefault()
                            setExpandedId(isOpen ? null : c.id)
                          }}
                        >
                          <td>
                            <div className="mono" style={{ fontWeight: 600 }}>
                              {c.host || c.ip}:{c.port}
                            </div>
                            <div className="muted" style={{ fontSize: 11 }}>
                              {c.network.toUpperCase()} · {c.rule}
                              {c.payload ? `(${c.payload})` : ''}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className="route-dot" style={{ background: routeColor(c.route) }} />
                              <span>{routeName(c.route)}</span>
                            </div>
                            <div className="muted" style={{ fontSize: 11.5 }}>
                              {c.node || 'DIRECT'}
                            </div>
                          </td>
                          <td className="mono" style={{ fontSize: 12 }} title={origin.processPath || origin.primary}>
                            <div style={{ fontWeight: origin.processPath ? 600 : 400 }}>{origin.primary}</div>
                            {origin.secondary && (
                              <div className="muted" style={{ fontSize: 11 }}>
                                {origin.secondary}
                              </div>
                            )}
                          </td>
                          <td>
                            <span
                              className={
                                c.status === 'active'
                                  ? 'badge good'
                                  : c.status === 'failed' || c.status === 'blocked'
                                    ? 'badge error'
                                    : 'badge'
                              }
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div>↓ {formatBytes(c.down)}</div>
                            <div className="muted" style={{ fontSize: 11 }}>
                              {c.downRate > 0 ? formatRate(c.downRate) : `↑ ${formatBytes(c.up)}`}
                            </div>
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            {c.status === 'active' && (
                              <button
                                type="button"
                                className="btn sm danger"
                                onClick={() => void runAction(() => api.closeConnections([c.id]), '已断开连接')}
                              >
                                断开
                              </button>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={6} style={{ background: 'var(--paper2)', padding: '12px 14px' }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', fontSize: 12 }}>
                                <span className="badge mono">{origin.primary}</span>
                                <span className="muted">→</span>
                                <span className="badge mono">{c.rule}{c.payload ? `: ${c.payload}` : ''}</span>
                                <span className="muted">→</span>
                                <span className="badge">{routeName(c.route)}</span>
                                <span className="muted">→</span>
                                <span className="badge">{(c.chain?.length ? c.chain.join(' → ') : c.node) || 'DIRECT'}</span>
                                <span className="muted">→</span>
                                <span className="badge mono">{c.host || c.ip}:{c.port}</span>
                              </div>
                              {(origin.processPath || origin.secondary) && (
                                <div className="muted mono" style={{ fontSize: 11.5, marginTop: 6 }}>
                                  {origin.processPath && <>进程路径：{origin.processPath}</>}
                                  {origin.processPath && origin.secondary && ' · '}
                                  {origin.secondary && <>来源地址：{origin.secondary}</>}
                                </div>
                              )}
                              {(c.error || c.why) && (
                                <div style={{ color: 'var(--signal)', fontSize: 12, marginTop: 8, fontWeight: 600 }}>
                                  异常原因：{c.error || c.why}
                                </div>
                              )}
                              {c.host && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginTop: 10 }}>
                                  <span className="muted" style={{ fontSize: 12 }}>
                                    一键让 <span className="mono">{c.host}</span> 走：
                                  </span>
                                  {routes.map((r) => (
                                    <button
                                      key={r.id}
                                      type="button"
                                      className="btn sm"
                                      disabled={busy}
                                      onClick={() =>
                                        void runAction(
                                          () => api.addRule({ kind: 'suffix', value: c.host, route: r.id }),
                                          `已添加规则：${c.host} → ${r.name}`,
                                        )
                                      }
                                    >
                                      {r.name}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Recent Events Tab */}
      {subTab === 'events' && (
        <section className="card">
          <div className="card-head">
            <div>
              <div className="kicker">最近事件</div>
              <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                节点切换、订阅更新、模式与接管变化，以及最近的连接事件
              </div>
            </div>
          </div>

          {notes.length === 0 && events.length === 0 ? (
            <div className="muted" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>
              暂无最近事件。
            </div>
          ) : (
            <EventLines notes={notes} events={events} routes={routes} />
          )}
        </section>
      )}

      {/* Logs Tab */}
      {subTab === 'logs' && (
        <section className="card">
          <div
            className="muted"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 12px',
              marginBottom: 14,
              borderRadius: 'var(--r-sm)',
              background: 'var(--paper2)',
              border: '1px solid var(--hair2)',
              fontSize: 12,
            }}
          >
            <span>
              内核日志只包含 mihomo 内核输出，不包含切换节点、更新订阅等插件事件。
            </span>
            <button type="button" className="btn sm" onClick={() => setSubTab('events')}>
              查看最近事件
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            <input
              className="input"
              style={{ flex: '1 1 220px' }}
              aria-label="过滤日志"
              placeholder="过滤日志关键字…"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
            />
            <select
              className="select"
              aria-label="按级别筛选日志"
              value={logLevel}
              onChange={(e) => setLogLevel(e.target.value)}
            >
              <option value="">全部级别</option>
              <option value="error">error</option>
              <option value="warning">warning</option>
              <option value="info">info</option>
              <option value="debug">debug</option>
            </select>
          </div>

          {foldedLogs.length === 0 ? (
            <div className="muted" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>
              暂无内核日志输出。
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 4, maxHeight: 540, overflowY: 'auto' }}>
              {foldedLogs.map((item) => {
                const lvl = item.first.level
                const cls = lvl === 'error' ? 'badge error' : lvl === 'warning' ? 'badge warn' : 'badge'
                return (
                  <div
                    key={item.first.seq}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 8,
                      fontSize: 12,
                      padding: '5px 8px',
                      borderRadius: 'var(--radius-inner)',
                      background: 'var(--sheet)',
                      border: '1px solid var(--hair2)',
                    }}
                  >
                    <span className={cls} style={{ textTransform: 'uppercase', flex: 'none' }}>
                      {lvl}
                    </span>
                    <span className="mono" style={{ wordBreak: 'break-all', flex: 1 }}>
                      {item.first.text}
                    </span>
                    {item.count > 1 && (
                      <span className="badge num" style={{ flex: 'none' }}>
                        ×{item.count}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* Gateway LAN Devices Tab */}
      {subTab === 'devices' && (
        <section className="card">
          <div className="card-head">
            <div>
              <div className="kicker">旁路由局域网设备分流</div>
              <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                为通过本机旁路由上网的局域网设备（电视、游戏机、手机等）单独指定出口路由或直接绕过
              </div>
            </div>
          </div>

          {devices.length === 0 ? (
            <div className="muted" style={{ padding: '24px 0', textAlign: 'center', fontSize: 13 }}>
              当前未检测到局域网设备。请先在「总控」或「设置」中开启旁路由网关模式，并将终端网关与 DNS 指向本机。
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>设备</th>
                    <th>接入方式</th>
                    <th>在线 / 连接</th>
                    <th style={{ textAlign: 'right' }}>流量</th>
                    <th>分流策略</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((d) => {
                    const curVal = d.bypass ? 'bypass' : d.route || 'rules'
                    return (
                      <tr key={d.ip}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{d.name || d.ip}</div>
                          <div className="muted mono" style={{ fontSize: 11.5 }}>
                            {d.ip} {d.mac ? `· ${d.mac}` : ''}
                          </div>
                        </td>
                        <td>
                          <span className="badge">{d.via === 'auto' ? 'DHCP 自动' : '手动指定'}</span>
                        </td>
                        <td>
                          <span className={d.online ? 'badge good' : 'badge'}>{d.online ? '在线' : '离线'}</span>{' '}
                          <span className="num muted" style={{ fontSize: 12 }}>
                            {d.conns} 连接
                          </span>
                        </td>
                        <td className="num" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          ↓ {formatBytes(d.down)} / ↑ {formatBytes(d.up)}
                        </td>
                        <td>
                          <select
                            className="select"
                            aria-label={`${d.name || d.ip} 的分流策略`}
                            value={curVal}
                            disabled={busy}
                            onChange={(e) =>
                              void runAction(
                                () => api.setDeviceRoute(d.ip, e.target.value),
                                `已更新设备 ${d.name || d.ip} 的分流策略`,
                              )
                            }
                          >
                            <option value="rules">遵循默认规则</option>
                            <option value="bypass">绕过代理（直连）</option>
                            {routes
                              .filter((r) => !r.direct)
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  全部走：{r.name}
                                </option>
                              ))}
                          </select>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
