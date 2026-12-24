import React, { useMemo, useState } from 'react'
import { api } from '../api/client'
import { copyText } from '../state/clipboard'
import { delayTone, formatNoteText, formatRate, isNoteBad, routeCssColor } from '../state/format'
import { useBowelActions, useBowelSnapshot, useBowelTick } from '../state/store'
import type { RouteView } from '../types/bowel'
import { FlagIcon } from '../components/FlagIcon'
import { Modal } from '../components/Modal'
import { NodePicker } from '../components/NodePicker'
import { TrafficChart } from '../components/TrafficChart'
import { nodeDelayForRoute } from './routesHelpers'

export const HomePage: React.FC = () => {
  const { snapshot, diagnostics } = useBowelSnapshot()
  const { tick, history } = useBowelTick()
  const { runAction, busy, notify, setTab } = useBowelActions()
  const [quickRoute, setQuickRoute] = useState<RouteView | null>(null)

  const routes = snapshot?.routes ?? []
  const nodes = snapshot?.nodes ?? []
  const heroId = snapshot?.settings?.heroRoute || 'default'
  const heroRoute = useMemo(
    () => routes.find((r) => r.id === heroId) || routes.find((r) => !r.direct) || routes[0],
    [routes, heroId],
  )
  const heroNode = useMemo(
    () => nodes.find((n) => n.name === (heroRoute?.node || snapshot?.exit?.node)),
    [nodes, heroRoute, snapshot?.exit?.node],
  )

  const heroTest = heroNode && heroRoute ? nodeDelayForRoute(heroNode, heroRoute.id) : null
  const heroPlace = heroNode?.where?.place || snapshot?.exit?.where?.place
  const heroIP = heroNode?.where?.ip || snapshot?.exit?.where?.ip
  const heroOrg = heroNode?.where?.org || snapshot?.exit?.where?.org
  const heroHistory = heroTest?.history?.slice(-8) ?? []

  const tk = snapshot?.takeover
  const mode = snapshot?.mode || 'rule'
  const lanProxyText = tk?.lanAddr
    ? `${tk.lanAddr}:${tk.port}`
    : `:${tk?.port || snapshot?.settings?.mixedPort || 7899}`

  const events = tick?.events ?? []
  const notes = tick?.notes ?? []

  const copyProxy = async () => {
    const addr = `http://${lanProxyText}`
    const ok = await copyText(addr)
    notify(ok ? `已复制代理地址 ${addr}` : `请手动复制代理地址：${addr}`, !ok)
  }

  return (
    <div className="page-wrap">
      <div className="home-top-grid">
        {/* Hero Exit Card */}
        <section className="card hero-card">
          <div className="card-head" style={{ marginBottom: 6 }}>
            <div className="kicker">当前出口 · {heroRoute?.name || '其他流量'}</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {heroNode?.where?.source && (
                <span className={heroNode.where.source === 'probe' ? 'badge good' : 'badge'}>
                  {heroNode.where.source === 'probe' ? '实测出口' : '名称推断'}
                </span>
              )}
              {heroRoute && !heroRoute.direct && (
                <button
                  type="button"
                  className="btn sm"
                  disabled={busy}
                  onClick={() => void runAction(() => api.testRoute(heroRoute.id), '已触发延迟测速')}
                >
                  测速
                </button>
              )}
            </div>
          </div>

          <div className="hero-headline">
            <FlagIcon code={heroPlace?.country} emoji={heroPlace?.flag} large />
            <span>{heroPlace?.city || heroPlace?.country || (heroNode ? heroNode.display : '未选择节点')}</span>
          </div>

          <div className="hero-deck">
            {heroNode ? (
              <>
                节点 <strong>{heroNode.display}</strong>
                {heroIP && (
                  <>
                    {' '}
                    · <span className="mono">{heroIP}</span>
                  </>
                )}
                {heroOrg && <> · {heroOrg}</>}
              </>
            ) : (
              <span>尚未添加订阅节点，请先前往「订阅」页导入订阅链接或配置文件。</span>
            )}
          </div>

          <div className="hero-metrics">
            <div className="num">
              <span className={`hero-delay ${delayTone(heroTest?.delay || 0, !!heroTest?.tested)}`}>
                {heroTest?.tested && heroTest.delay > 0 ? heroTest.delay : '—'}
              </span>
              <span className="muted" style={{ fontSize: 13, marginLeft: 4 }}>
                ms
              </span>
            </div>

            {heroHistory.length > 0 && (
              <div className="stability-bars" title="近期延迟波动">
                {heroHistory.map((d, i) => {
                  const pct = d > 0 ? Math.min(100, Math.max(18, Math.round((d / 400) * 100))) : 100
                  return (
                    <i
                      key={i}
                      style={{
                        height: `${pct}%`,
                        background: d <= 0 ? 'var(--signal)' : d < 180 ? 'var(--good)' : 'var(--warn)',
                      }}
                    />
                  )
                })}
              </div>
            )}

            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              {heroRoute && !heroRoute.direct && (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => setQuickRoute(heroRoute)}
                >
                  切换节点
                </button>
              )}
              {nodes.length === 0 && (
                <button type="button" className="btn accent" onClick={() => setTab('providers')}>
                  添加订阅
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Mode & Entry / Gateway Card */}
        <section className="card">
          <div className="card-head">
            <div className="kicker">分流模式与 NAS 入口</div>
            <div className="pill-group" role="tablist" aria-label="代理模式">
              {(
                [
                  ['rule', '规则'],
                  ['global', '全局'],
                  ['direct', '直连'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  className={mode === m ? 'pill-opt on' : 'pill-opt'}
                  disabled={busy}
                  onClick={() => void runAction(() => api.setMode(m), `已切换为${label}模式`)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="entry-list">
            <div className="entry-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>混合代理端口（HTTP / SOCKS5）</div>
                <div className="muted mono" style={{ fontSize: 12 }}>
                  {lanProxyText} · {tk?.lan ? '局域网已开放' : '仅本机'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button type="button" className="btn sm" onClick={() => void copyProxy()}>
                  复制
                </button>
                <button
                  type="button"
                  className={tk?.lan ? 'switch on' : 'switch'}
                  disabled={busy}
                  aria-label="局域网代理开关"
                  role="switch"
                  aria-checked={!!tk?.lan}
                  onClick={() => void runAction(() => api.setLan(!tk?.lan), tk?.lan ? '已关闭局域网代理' : '已开启局域网代理')}
                />
              </div>
            </div>

            <div className="entry-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>TUN 透明接管</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {tk?.tun?.status === 'on'
                    ? '已接管宿主机流量'
                    : tk?.tun?.detail || (diagnostics?.tunDevice ? '/dev/net/tun 就绪' : '未检测到 /dev/net/tun')}
                </div>
              </div>
              <button
                type="button"
                className={tk?.tun?.wanted ? 'switch on' : 'switch'}
                disabled={busy}
                aria-label="TUN 开关"
                role="switch"
                aria-checked={!!tk?.tun?.wanted}
                onClick={() => void runAction(() => api.setTun(!tk?.tun?.wanted), !tk?.tun?.wanted ? '已开启 TUN' : '已关闭 TUN')}
              />
            </div>

            <div className="entry-row">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>旁路由网关（LAN 网关 + DNS）</span>
                  {diagnostics?.port53Busy && <span className="badge error">53 端口冲突</span>}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {tk?.gateway?.status === 'on'
                    ? `运行中 · ${tk.gateway.ip || ''} · ${tk.gateway.devices} 台设备`
                    : tk?.gateway?.detail || '开启后局域网设备可将网关与 DNS 指向本机'}
                </div>
              </div>
                <button
                  type="button"
                  className={tk?.gateway?.wanted ? 'switch on' : 'switch'}
                  disabled={busy}
                  aria-label="旁路由网关开关"
                  role="switch"
                  aria-checked={!!tk?.gateway?.wanted}
                  onClick={() =>
                  void runAction(
                    () => api.setGateway(!tk?.gateway?.wanted),
                    !tk?.gateway?.wanted ? '已开启旁路由网关' : '已关闭旁路由网关',
                  )
                }
              />
            </div>
          </div>
        </section>
      </div>

      {/* Traffic + Routes + Recent Events */}
      <div className="home-mid-grid">
        <TrafficChart
          history={history}
          down={tick?.down || 0}
          up={tick?.up || 0}
          todayDown={tick?.todayDown || 0}
          todayUp={tick?.todayUp || 0}
          monthDown={tick?.monthDown || 0}
          active={tick?.active || 0}
        />

        <section className="card">
          <div className="card-head">
            <div className="kicker">路由组一览</div>
            <button type="button" className="btn sm" onClick={() => setTab('routes')}>
              管理全部
            </button>
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {routes.map((r) => {
              const rate = tick?.byRoute?.[r.id] || 0
              const color = routeCssColor(r.color, r.id)
              const nodeDisp = nodes.find((n) => n.name === r.node)?.display || r.node
              return (
                <div key={r.id} className="route-mini-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span className="route-dot" style={{ background: color }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {r.name}
                        {r.locked && <span className="badge warn" style={{ marginLeft: 6 }}>出口锁</span>}
                        {r.broken && <span className="badge error" style={{ marginLeft: 6 }}>不可用</span>}
                      </div>
                      <div
                        className="muted"
                        style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {r.direct ? (r.reject ? '拒绝连接' : '直接连接') : nodeDisp || '自动选择'}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="num muted" style={{ fontSize: 12 }}>
                      {rate > 0 ? formatRate(rate) : `${Math.round((r.share || 0) * 100)}%`}
                    </span>
                    {!r.direct && (
                      <button type="button" className="btn sm" onClick={() => setQuickRoute(r)}>
                        切节点
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* Recent Events */}
      <section className="card">
        <div className="card-head">
          <div className="kicker">最近事件</div>
          <button type="button" className="btn sm" onClick={() => setTab('activity')}>
            查看实时连接与日志
          </button>
        </div>
        {notes.length === 0 && events.length === 0 ? (
          <div className="muted" style={{ fontSize: 13 }}>
            暂无近期事件。流量经过 Bowel 后将在此实时呈现。
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {notes.slice(0, 8).map((n, i) => (
              <div key={`n-${i}`} className="event-line">
                <span className={isNoteBad(n) ? 'badge error' : 'badge'}>{n.kind || '事件'}</span>
                <span>{formatNoteText(n, (id) => routes.find((r) => r.id === id)?.name || id)}</span>
              </div>
            ))}
            {events.slice(0, 8).map((ev, i) => (
              <div key={`e-${i}`} className="event-line">
                <span className={ev.failed ? 'badge error' : 'badge good'}>{ev.failed ? '失败' : ev.route || '连接'}</span>
                <span className="mono" style={{ fontSize: 12 }}>{ev.text}</span>
                {ev.node && <span className="muted" style={{ marginLeft: 'auto', fontSize: 12 }}>{ev.node}</span>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Quick Node Picker Modal */}
      {quickRoute && (
        <Modal
          open
          onClose={() => setQuickRoute(null)}
          title={`切换「${quickRoute.name}」出口节点`}
          width="min(760px, 100%)"
        >
          <div>
            <div className="modal-head">
              <h3 className="modal-title">切换「{quickRoute.name}」出口节点</h3>
              <button type="button" className="btn sm" onClick={() => setQuickRoute(null)}>
                关闭
              </button>
            </div>
            <NodePicker route={quickRoute} onSelectDone={() => setQuickRoute(null)} />
          </div>
        </Modal>
      )}
    </div>
  )
}
