import React, { useEffect, useState } from 'react'
import { api } from '../api/client'
import { copyText } from '../state/clipboard'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import type { ExtraPort, MCPInfo } from '../types/bowel'
import { buildMcpConnectInfo, matchesSettingsQuery, SETTINGS_SECTIONS } from './settingsHelpers'

const MIRROR_STORAGE_KEY = 'bowel_update_mirror'

export const SettingsPage: React.FC = () => {
  const { snapshot, diagnostics, updateInfo, setUpdateInfo } = useBowelSnapshot()
  const { runAction, busy, notify, refresh } = useBowelActions()
  const st = snapshot?.settings
  const routes = snapshot?.routes ?? []
  const gw = snapshot?.takeover?.gateway

  const [query, setQuery] = useState('')
  const [mixedPort, setMixedPort] = useState(String(st?.mixedPort ?? 7899))
  const [lanIPs, setLanIPs] = useState((st?.lanAllowedIps ?? []).join('\n'))
  const [bypass, setBypass] = useState((st?.bypass ?? []).join('\n'))
  const [testUrl, setTestUrl] = useState(st?.testUrl ?? '')
  const [logLevel, setLogLevel] = useState(st?.logLevel ?? 'warning')
  const [findProcess, setFindProcess] = useState(st?.findProcess ?? 'off')
  const [tunStack, setTunStack] = useState(st?.tunStack ?? 'system')

  const [epPort, setEpPort] = useState('')
  const [epRoute, setEpRoute] = useState(routes[0]?.id || 'default')
  const [epLan, setEpLan] = useState(true)

  const [mcpInfo, setMcpInfo] = useState<MCPInfo | null>(null)
  const [mcpListen, setMcpListen] = useState(':7900')
  const [mcpBusy, setMcpBusy] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [dhcpServers, setDhcpServers] = useState<string[] | null>(null)

  const [exportPass, setExportPass] = useState('')
  const [importPass, setImportPass] = useState('')
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace')
  const [importFile, setImportFile] = useState<File | null>(null)

  const [updateMirror, setUpdateMirror] = useState(() => {
    try {
      return localStorage.getItem(MIRROR_STORAGE_KEY) || ''
    } catch {
      return ''
    }
  })
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updating, setUpdating] = useState(false)

  const lanIPsKey = (st?.lanAllowedIps ?? []).join('\n')
  const bypassKey = (st?.bypass ?? []).join('\n')

  useEffect(() => {
    if (!st) return
    setMixedPort(String(st.mixedPort))
    setLanIPs(lanIPsKey)
    setBypass(bypassKey)
    setTestUrl(st.testUrl || '')
    setLogLevel(st.logLevel || 'warning')
    setFindProcess(st.findProcess || 'off')
    setTunStack(st.tunStack || 'system')
  }, [st?.mixedPort, lanIPsKey, bypassKey, st?.testUrl, st?.logLevel, st?.findProcess, st?.tunStack])

  useEffect(() => {
    api
      .getMCP()
      .then((info) => {
        setMcpInfo(info)
        if (info.config?.listen) {
          setMcpListen(info.config.listen)
        }
      })
      .catch(() => {})
  }, [])

  const show = (key: keyof typeof SETTINGS_SECTIONS) => matchesSettingsQuery(SETTINGS_SECTIONS[key], query)

  const saveProxy = () => {
    const port = Number(mixedPort)
    const ips = lanIPs
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    const bp = bypass
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    void runAction(
      () => api.updateSettings({ mixedPort: port, lanAllowedIps: ips, bypass: bp }),
      '代理与端口设置已保存',
    )
  }

  const addExtraPort = () => {
    const port = Number(epPort)
    if (!port) return
    const next: ExtraPort[] = [...(st?.extraPorts ?? []), { port, route: epRoute, lan: epLan }]
    void runAction(() => api.updateSettings({ extraPorts: next }), `已添加额外端口 ${port}`).then((res) => {
      if (res) setEpPort('')
    })
  }

  const removeExtraPort = (port: number) => {
    const next = (st?.extraPorts ?? []).filter((e) => e.port !== port)
    void runAction(() => api.updateSettings({ extraPorts: next }), `已移除端口 ${port}`)
  }

  const handleExport = async () => {
    try {
      const blob = await api.exportBackup(exportPass)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'bowel-backup.bowel'
      a.click()
      URL.revokeObjectURL(url)
      notify('配置备份已导出')
    } catch (err) {
      notify(err instanceof Error ? err.message : '导出失败', true)
    }
  }

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!importFile) return
    const res = await runAction(() => api.importBackup(importFile, importPass, importMode), '配置已导入')
    if (res) {
      setImportFile(null)
      setImportPass('')
      await refresh()
    }
  }

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true)
    try {
      const info = await api.checkUpdate()
      setUpdateInfo(info)
      notify(info.hasUpdate ? `发现新版本 ${info.tag}` : `已是最新版本 (${info.current})`)
    } catch (err) {
      notify(err instanceof Error ? err.message : '检查更新失败', true)
    } finally {
      setCheckingUpdate(false)
    }
  }

  const handleMcpUpdate = async (enabled: boolean, listen: string, okMsg: string) => {
    setMcpBusy(true)
    try {
      const info = await api.setMCPHTTP(enabled, listen)
      setMcpInfo(info)
      if (info.config?.listen) {
        setMcpListen(info.config.listen)
      }
      notify(okMsg)
    } catch (err) {
      notify(err instanceof Error ? err.message : '更新 MCP HTTP 设置失败', true)
    } finally {
      setMcpBusy(false)
    }
  }

  const handleResetMcpToken = async () => {
    if (!window.confirm('确定重置 MCP Bearer Token 吗？重置后已有 AI Agent 连接需更新为新令牌。')) return
    setMcpBusy(true)
    try {
      const info = await api.resetMCPToken()
      setMcpInfo(info)
      setShowToken(true)
      notify('MCP Token 已重置')
    } catch (err) {
      notify(err instanceof Error ? err.message : '重置 MCP Token 失败', true)
    } finally {
      setMcpBusy(false)
    }
  }

  const mcpConnect =
    mcpInfo?.http?.on && mcpInfo.http.url
      ? buildMcpConnectInfo(
          mcpInfo.http.url,
          mcpInfo.token || '',
          typeof window !== 'undefined' ? window.location.hostname : '',
        )
      : null

  const handleApplyUpdate = async () => {
    if (!updateInfo) return
    if (!window.confirm(`确定热更新到 ${updateInfo.tag} 吗？更新期间代理将短暂重启数秒。`)) return
    setUpdating(true)
    try {
      const res = await api.applyUpdate(updateMirror)
      setUpdateInfo(null)
      notify(`已更新至 ${res.tag}，正在重启服务并自动刷新页面…`)
      window.setTimeout(() => {
        window.location.reload()
      }, 3500)
    } catch (err) {
      notify(err instanceof Error ? err.message : '自动更新失败', true)
      setUpdating(false)
    }
  }

  return (
    <div className="page-wrap">
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <input
          className="input"
          style={{ flex: 1 }}
          aria-label="搜索设置项"
          placeholder="搜索设置项（端口、53、DHCP、extraPorts、MCP、备份、深色…）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className="muted mono" style={{ fontSize: 12 }}>
          v{snapshot?.version || 'dev'}
        </span>
      </div>

      {/* 1. Proxy & Ports */}
      {show('proxy') && (
        <section className="card" style={{ display: 'grid', gap: 14 }}>
          <div className="kicker">代理端口与局域网白名单</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>混合代理端口（MixedPort）</span>
              <input className="input num" value={mixedPort} onChange={(e) => setMixedPort(e.target.value)} />
            </label>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 18 }}>
              <span style={{ fontSize: 13 }}>允许局域网连接（AllowLan）</span>
              <button
                type="button"
                className={st?.allowLan ? 'switch on' : 'switch'}
                disabled={busy}
                role="switch"
                aria-checked={!!st?.allowLan}
                aria-label="允许局域网连接"
                onClick={() => void runAction(() => api.setLan(!st?.allowLan), '已更新局域网代理')}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>局域网允许网段（CIDR，每行一条）</span>
              <textarea className="textarea mono" rows={4} value={lanIPs} onChange={(e) => setLanIPs(e.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>绕过列表（Bypass，每行一条）</span>
              <textarea className="textarea mono" rows={4} value={bypass} onChange={(e) => setBypass(e.target.value)} />
            </label>
          </div>

          <div>
            <button type="button" className="btn primary" disabled={busy} onClick={saveProxy}>
              保存代理设置
            </button>
          </div>

          {/* ExtraPorts */}
          <div style={{ borderTop: '1px solid var(--hair2)', paddingTop: 12 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>每路由组独立端口（extraPorts）</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, alignItems: 'center' }}>
              <input
                className="input num"
                style={{ width: 110 }}
                aria-label="额外端口号"
                placeholder="端口如 7901"
                value={epPort}
                onChange={(e) => setEpPort(e.target.value)}
              />
            <select
              className="select"
              aria-label="额外端口的路由组"
              value={epRoute}
              onChange={(e) => setEpRoute(e.target.value)}
            >
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    → {r.name}
                  </option>
                ))}
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                <input type="checkbox" checked={epLan} onChange={(e) => setEpLan(e.target.checked)} />
                局域网可连
              </label>
              <button type="button" className="btn sm primary" disabled={busy || !epPort} onClick={addExtraPort}>
                添加端口
              </button>
            </div>
            {(st?.extraPorts?.length ?? 0) > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {st!.extraPorts!.map((ep) => (
                  <span key={ep.port} className="badge mono" style={{ padding: '4px 8px', gap: 8 }}>
                    :{ep.port} → {routes.find((r) => r.id === ep.route)?.name || ep.route} {ep.lan ? '(LAN)' : '(本机)'}
                    <button type="button" onClick={() => removeExtraPort(ep.port)} style={{ color: 'var(--signal)', fontWeight: 700 }}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* 2. TUN & Gateway */}
      {show('gateway') && (
        <section className="card" style={{ display: 'grid', gap: 12 }}>
          <div className="kicker">TUN 与旁路由网关（Gateway / DHCP）</div>

          <div className="entry-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>TUN 透明代理</div>
              <div className="muted" style={{ fontSize: 12 }}>
                协议栈：
                <select
                  className="select"
                  style={{ height: 24, marginLeft: 6, fontSize: 12 }}
                  aria-label="TUN 协议栈"
                  value={tunStack}
                  disabled={busy}
                  onChange={(e) => {
                    setTunStack(e.target.value)
                    void runAction(() => api.updateSettings({ tunStack: e.target.value }), '已更新 TUN 协议栈')
                  }}
                >
                  <option value="system">system</option>
                  <option value="mixed">mixed</option>
                  <option value="gvisor">gvisor</option>
                </select>
              </div>
            </div>
            <button
              type="button"
              className={st?.tun ? 'switch on' : 'switch'}
              disabled={busy}
              role="switch"
              aria-checked={!!st?.tun}
              aria-label="TUN 透明代理"
              onClick={() => void runAction(() => api.setTun(!st?.tun), st?.tun ? '已关闭 TUN' : '已开启 TUN')}
            />
          </div>

          <div className="entry-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>旁路由网关模式</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {gw?.ip ? `本机局域网 IP：${gw.ip}（网卡 ${gw.iface || '—'}，上游路由 ${gw.router || '—'}）` : '开启后将启用 IP 转发并在 53 端口提供 Fake-IP DNS'}
              </div>
            </div>
            <button
              type="button"
              className={st?.gateway ? 'switch on' : 'switch'}
              disabled={busy}
              role="switch"
              aria-checked={!!st?.gateway}
              aria-label="旁路由网关模式"
              onClick={() => void runAction(() => api.setGateway(!st?.gateway), st?.gateway ? '已关闭旁路由网关' : '已开启旁路由网关')}
            />
          </div>

          {/* Checklist */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span className={diagnostics?.isRoot ? 'badge good' : 'badge error'}>
              {diagnostics?.isRoot ? '✓ root 权限' : '× 非 root 权限'}
            </span>
            <span className={diagnostics?.tunDevice ? 'badge good' : 'badge error'}>
              {diagnostics?.tunDevice ? '✓ /dev/net/tun 可用' : '× 缺少 /dev/net/tun'}
            </span>
            <span className={gw?.forwarding ? 'badge good' : 'badge'}>
              {gw?.forwarding ? '✓ IP 转发已开启' : 'IP 转发未开启'}
            </span>
            <span className={gw?.dns ? 'badge good' : diagnostics?.port53Busy ? 'badge error' : 'badge'}>
              {gw?.dns ? '✓ DNS 53 正常应答' : diagnostics?.port53Busy ? '× 53 端口被占用' : 'DNS 53 待启动'}
            </span>
          </div>

          {diagnostics?.port53Busy && (
            <div className="card" style={{ padding: '10px 12px', background: 'var(--paper2)', fontSize: 12 }}>
              <strong style={{ color: 'var(--signal)' }}>检测到 53 端口冲突</strong>
              <div className="mono" style={{ marginTop: 4 }}>
                {diagnostics.port53Detail}
              </div>
              <div className="muted" style={{ marginTop: 4 }}>
                若飞牛宿主机启用了 systemd-resolved 的 stub listener，请关闭 DNSStubListener 或停用占用 53 端口的 DNS 服务后再开启旁路由网关。
              </div>
            </div>
          )}

          {/* DHCP Auto */}
          <div className="entry-row">
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>DHCP 自动下发网关（免手动改终端设置）</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {gw?.auto?.status === 'on'
                  ? `运行中 · 地址池 ${gw.auto.pool || ''} · 已租约 ${gw.auto.leases} 台`
                  : gw?.auto?.detail || '开启前请先关闭主路由器的 DHCP 服务，并点击右侧探测冲突'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                onClick={() =>
                  void runAction(() => api.checkDHCP(), 'DHCP 探测完成').then((res) => {
                    if (res) setDhcpServers(res.servers)
                  })
                }
              >
                探测 DHCP
              </button>
              <button
                type="button"
                className={st?.gatewayAuto ? 'switch on' : 'switch'}
                disabled={busy || !gw?.auto?.supported}
                role="switch"
                aria-checked={!!st?.gatewayAuto}
                aria-label="DHCP 自动下发网关"
                onClick={() =>
                  void runAction(() => api.setGatewayAuto(!st?.gatewayAuto), st?.gatewayAuto ? '已关闭 DHCP' : '已开启 DHCP')
                }
              />
            </div>
          </div>

          {dhcpServers !== null && (
            <div style={{ fontSize: 12 }}>
              {dhcpServers.length === 0 ? (
                <span className="badge good">局域网未发现其他 DHCP 服务器，可安全开启</span>
              ) : (
                <span className="badge warn">
                  检测到其他 DHCP 服务器：{dhcpServers.join(', ')}（请先在主路由器关闭后再启用）
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. Core & DNS */}
      {show('core') && (
        <section className="card" style={{ display: 'grid', gap: 12 }}>
          <div className="kicker">内核参数与维护</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>日志级别</span>
              <select className="select" value={logLevel} onChange={(e) => setLogLevel(e.target.value)}>
                <option value="debug">debug</option>
                <option value="info">info</option>
                <option value="warning">warning</option>
                <option value="error">error</option>
                <option value="silent">silent</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>本机进程识别（findProcess）</span>
              <select className="select" value={findProcess} onChange={(e) => setFindProcess(e.target.value)}>
                <option value="off">关闭（省资源，不查进程）</option>
                <option value="strict">严格匹配（推荐，仅识别 NAS 本机进程）</option>
                <option value="always">始终查找（always）</option>
              </select>
            </label>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>默认测速地址（TestURL）</span>
              <input className="input mono" value={testUrl} onChange={(e) => setTestUrl(e.target.value)} />
            </label>
          </div>
          <div className="muted" style={{ fontSize: 12 }}>
            提示：开启本机进程识别后，「活动」页可显示 NAS 宿主机服务及容器进程名；局域网内其他设备转发来的流量受网络协议限制，仅显示来源 IP/设备名。
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void runAction(() => api.updateSettings({ logLevel, findProcess, testUrl }), '内核参数已保存')}
            >
              保存内核设置
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void runAction(() => api.flushDNS(), 'DNS 缓存已刷新')}
            >
              刷新 DNS 缓存
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void runAction(() => api.updateGeo(), 'GeoIP / GeoSite 已更新')}
            >
              更新 Geo 数据
            </button>
          </div>
        </section>
      )}

      {/* 4. Appearance (Paper Light & Dark only) */}
      {show('appearance') && (
        <section className="card" style={{ display: 'grid', gap: 12 }}>
          <div className="kicker">外观（纸墨浅色 / 深色）</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13 }}>主题模式</span>
              <div className="pill-group">
                {(
                  [
                    ['light', '纸墨浅色'],
                    ['dark', '纸墨深色'],
                    ['system', '跟随系统'],
                  ] as const
                ).map(([ap, label]) => (
                  <button
                    key={ap}
                    type="button"
                    className={(st?.appearance || 'system') === ap ? 'pill-opt on' : 'pill-opt'}
                    disabled={busy}
                    onClick={() => void runAction(() => api.updateSettings({ appearance: ap }), `已切换为${label}`)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 13 }}>后端提示语言</span>
              <select
                className="select"
                aria-label="后端提示语言"
                value={st?.language || 'zh'}
                disabled={busy}
                onChange={(e) => void runAction(() => api.updateSettings({ language: e.target.value }), '语言设置已保存')}
              >
                <option value="zh">简体中文</option>
                <option value="zh-Hant">繁體中文</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
        </section>
      )}

      {/* 5. MCP HTTP */}
      {show('mcp') && (
        <section className="card" style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <div className="kicker">MCP HTTP（AI Agent 远程接入）</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className={
                  mcpInfo?.http?.on ? 'badge good' : mcpInfo?.http?.error ? 'badge error' : 'badge'
                }
              >
                {mcpInfo?.http?.on ? '运行中' : mcpInfo?.http?.error ? '启动失败' : '未开启'}
              </span>
              {mcpInfo?.config?.envManaged ? (
                <span className="badge">由 BOWEL_MCP_HTTP 接管</span>
              ) : (
                <button
                  type="button"
                  className={mcpInfo?.http?.on ? 'btn sm danger' : 'btn sm primary'}
                  disabled={mcpBusy}
                  onClick={() =>
                    void handleMcpUpdate(
                      !mcpInfo?.http?.on,
                      mcpListen,
                      !mcpInfo?.http?.on ? 'MCP HTTP 服务已开启' : 'MCP HTTP 服务已关闭',
                    )
                  }
                >
                  {mcpBusy ? '处理中…' : mcpInfo?.http?.on ? '关闭 MCP HTTP' : '开启 MCP HTTP'}
                </button>
              )}
            </div>
          </div>

          <div className="muted" style={{ fontSize: 12.5 }}>
            开启后，可在局域网或 VPN 中让 Claude Code、Cursor 等 AI Agent 通过 Streamable HTTP + Bearer Token 远程查看和调整 NAS 上的 Bowel 分流配置。
          </div>

          {mcpInfo?.http?.error && (
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid var(--signal)',
                color: 'var(--signal)',
                fontSize: 12.5,
              }}
            >
              启动异常：{mcpInfo.http.error}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>监听地址（端口或 IP:端口）</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input mono"
                  style={{ flex: 1 }}
                  aria-label="MCP 监听地址"
                  placeholder=":7900"
                  value={mcpListen}
                  disabled={mcpBusy || Boolean(mcpInfo?.config?.envManaged)}
                  onChange={(e) => setMcpListen(e.target.value)}
                />
                {!mcpInfo?.config?.envManaged && (
                  <button
                    type="button"
                    className="btn sm"
                    disabled={mcpBusy}
                    onClick={() =>
                      void handleMcpUpdate(
                        Boolean(mcpInfo?.config?.enabled || mcpInfo?.http?.on),
                        mcpListen,
                        mcpInfo?.http?.on ? '监听地址已应用并重启 MCP HTTP' : '监听地址已保存',
                      )
                    }
                  >
                    {mcpInfo?.http?.on ? '应用' : '保存'}
                  </button>
                )}
              </div>
            </label>

            <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
              <span>Agent 变更策略</span>
              <select
                className="select"
                value={st?.mcpPolicy || 'ask'}
                disabled={busy}
                onChange={(e) => void runAction(() => api.updateSettings({ mcpPolicy: e.target.value }), 'MCP 策略已保存')}
              >
                <option value="allow">允许修改 (allow)</option>
                <option value="deny">仅允许读取 (deny)</option>
                <option value="ask">默认拒绝（无窗口模式）</option>
              </select>
            </label>
          </div>

          {(st?.mcpPolicy || 'ask') === 'ask' && (
            <div className="muted" style={{ fontSize: 12 }}>
              提示：NAS 无窗口模式下无法弹出确认框，「默认拒绝」仅允许 AI Agent 读取状态；如需让 Agent 添加规则或切换节点，请将策略改为「允许修改 (allow)」。
            </div>
          )}

          {mcpConnect && (
            <div
              style={{
                display: 'grid',
                gap: 10,
                padding: '12px 14px',
                borderRadius: 6,
                background: 'var(--paper2)',
                border: '1px solid var(--hair2)',
              }}
            >
              <div style={{ display: 'grid', gap: 4 }}>
                <span className="muted" style={{ fontSize: 12 }}>
                  远程接入地址（Streamable HTTP）
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    className="input mono"
                    style={{ flex: 1 }}
                    aria-label="远程接入地址"
                    readOnly
                    value={mcpConnect.url}
                  />
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      void copyText(mcpConnect.url).then((ok) =>
                        notify(ok ? '接入地址已复制' : '复制失败，请手动复制', !ok),
                      )
                    }}
                  >
                    复制
                  </button>
                </div>
              </div>

              {mcpInfo?.token && (
                <div style={{ display: 'grid', gap: 4 }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    Bearer Token{mcpInfo.tokenFromEnv ? '（由环境变量 BOWEL_MCP_TOKEN 提供）' : ''}
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <input
                      className="input mono"
                      style={{ flex: '1 1 200px' }}
                      aria-label="MCP Bearer Token"
                      readOnly
                      type={showToken ? 'text' : 'password'}
                      value={mcpInfo.token}
                    />
                    <button type="button" className="btn sm" onClick={() => setShowToken((v) => !v)}>
                      {showToken ? '隐藏' : '显示'}
                    </button>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        void copyText(mcpInfo.token).then((ok) =>
                          notify(ok ? 'MCP Token 已复制' : '复制失败，请点击「显示」后手动复制', !ok),
                        )
                      }}
                    >
                      复制
                    </button>
                    {!mcpInfo.tokenFromEnv && (
                      <button
                        type="button"
                        className="btn sm danger"
                        disabled={mcpBusy}
                        onClick={() => void handleResetMcpToken()}
                      >
                        重置 Token
                      </button>
                    )}
                  </div>
                </div>
              )}

              {mcpConnect.claudeCmd && (
                <div style={{ display: 'grid', gap: 4 }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    Claude Code 一键接入命令
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      className="input mono"
                      style={{ flex: 1 }}
                      aria-label="Claude Code 接入命令"
                      readOnly
                      value={mcpConnect.claudeCmd}
                    />
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        void copyText(mcpConnect.claudeCmd).then((ok) =>
                          notify(ok ? 'Claude Code 接入命令已复制' : '复制失败，请手动复制', !ok),
                        )
                      }}
                    >
                      复制
                    </button>
                  </div>
                </div>
              )}

              {mcpConnect.jsonConfig && (
                <details style={{ fontSize: 12.5 }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--ink2)' }}>
                    查看通用 MCP JSON 配置（Cursor / Claude Desktop 等）
                  </summary>
                  <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                    <pre
                      className="mono"
                      style={{
                        margin: 0,
                        padding: 10,
                        borderRadius: 6,
                        background: 'var(--card)',
                        border: '1px solid var(--hair2)',
                        fontSize: 11.5,
                        overflowX: 'auto',
                      }}
                    >
                      {mcpConnect.jsonConfig}
                    </pre>
                    <div>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          void copyText(mcpConnect.jsonConfig).then((ok) =>
                            notify(ok ? 'MCP JSON 配置已复制' : '复制失败，请手动复制', !ok),
                          )
                        }}
                      >
                        复制 JSON 配置
                      </button>
                    </div>
                  </div>
                </details>
              )}

              <div className="muted" style={{ fontSize: 11.5 }}>
                安全提示：MCP HTTP 默认使用明文传输令牌，请仅在受信任局域网、Tailscale/VPN 内访问，勿将端口直接暴露到公网。
              </div>
            </div>
          )}
        </section>
      )}

      {/* 6. Backup & Restore */}
      {show('backup') && (
        <section className="card" style={{ display: 'grid', gap: 14 }}>
          <div className="kicker">配置备份与恢复</div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <input
              className="input"
              type="password"
              aria-label="导出密码"
              placeholder="导出密码（可选）"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
            />
            <button type="button" className="btn primary" onClick={() => void handleExport()}>
              导出 .bowel 备份
            </button>
            {snapshot?.canUndoImport && (
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => void runAction(() => api.undoImport(), '已撤销上次导入')}
              >
                撤销上次导入
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => void handleImport(e)}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'center',
              paddingTop: 10,
              borderTop: '1px solid var(--hair2)',
            }}
          >
            <input
              type="file"
              accept=".bowel"
              aria-label="选择备份文件"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
            />
            <input
              className="input"
              type="password"
              aria-label="解密密码"
              placeholder="解密密码（如设置了）"
              value={importPass}
              onChange={(e) => setImportPass(e.target.value)}
            />
            <select
              className="select"
              aria-label="导入模式"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'replace' | 'merge')}
            >
              <option value="replace">覆盖当前配置</option>
              <option value="merge">合并导入</option>
            </select>
            <button type="submit" className="btn" disabled={busy || !importFile}>
              导入备份
            </button>
          </form>
        </section>
      )}

      {/* 7. Version & Auto-Update (GitHub Releases) */}
      {show('update') && (
        <section className="card" style={{ display: 'grid', gap: 12 }}>
          <div className="kicker">版本与自动更新（GitHub Releases）</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 13 }}>
              当前版本：<strong className="mono">v{snapshot?.version || 'dev'}</strong>
              <span className="muted" style={{ marginLeft: 10 }}>
                源仓库：
                <a
                  href="https://github.com/IronManCantFix/bowel_fn/releases"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'inherit', textDecoration: 'underline' }}
                >
                  IronManCantFix/bowel_fn
                </a>
              </span>
            </div>
            <button
              type="button"
              className="btn"
              disabled={checkingUpdate || updating}
              onClick={() => void handleCheckUpdate()}
            >
              {checkingUpdate ? '正在检查…' : '检查更新'}
            </button>
          </div>

          <label style={{ display: 'grid', gap: 6, fontSize: 12.5 }}>
            <span>GitHub 下载加速镜像前缀（可选，未开代理直连较慢时填写，如 https://gh-proxy.com/）</span>
            <input
              className="input mono"
              aria-label="下载加速镜像前缀"
              placeholder="留空则优先走代理、失败自动直连 GitHub"
              value={updateMirror}
              onChange={(e) => {
                const v = e.target.value
                setUpdateMirror(v)
                try {
                  if (v.trim()) localStorage.setItem(MIRROR_STORAGE_KEY, v.trim())
                  else localStorage.removeItem(MIRROR_STORAGE_KEY)
                } catch {
                  // ignore
                }
              }}
            />
          </label>

          {updateInfo && (
            <div className="card" style={{ padding: '12px 14px', background: 'var(--paper2)', display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={updateInfo.hasUpdate ? 'badge warn' : 'badge good'}>
                    {updateInfo.hasUpdate ? `有新版本 ${updateInfo.tag}` : '已是最新'}
                  </span>
                  {updateInfo.publishedAt && (
                    <span className="muted" style={{ fontSize: 12 }}>
                      发布于 {new Date(updateInfo.publishedAt).toLocaleString('zh-CN')}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {updateInfo.hasUpdate && updateInfo.canSelfUpdate && (
                    <button
                      type="button"
                      className="btn sm primary"
                      disabled={updating}
                      onClick={() => void handleApplyUpdate()}
                    >
                      {updating ? '正在更新并重启…' : '一键热更新并重启'}
                    </button>
                  )}
                  {updateInfo.fpkUrl && (
                    <a className="btn sm" href={updateInfo.fpkUrl} target="_blank" rel="noreferrer">
                      下载完整 .fpk
                    </a>
                  )}
                  {updateInfo.releaseUrl && (
                    <a className="btn sm" href={updateInfo.releaseUrl} target="_blank" rel="noreferrer">
                      查看 Release
                    </a>
                  )}
                </div>
              </div>
              {updateInfo.notes && (
                <pre
                  className="mono"
                  style={{
                    margin: 0,
                    fontSize: 12,
                    whiteSpace: 'pre-wrap',
                    maxHeight: 180,
                    overflowY: 'auto',
                    color: 'var(--ink2)',
                  }}
                >
                  {updateInfo.notes}
                </pre>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
