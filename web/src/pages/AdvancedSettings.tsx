import React, { useEffect, useState } from 'react'
import { api } from '../api/client'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import { ipv6Choice, parseListInput } from './settingsHelpers'

const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
  gap: 12,
}

const fieldStyle: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 12.5 }

function useTextDraft(server: string): [string, React.Dispatch<React.SetStateAction<string>>] {
  const [value, setValue] = useState(server)
  useEffect(() => {
    setValue(server)
  }, [server])
  return [value, setValue]
}

function useBoolDraft(server: boolean): [boolean, React.Dispatch<React.SetStateAction<boolean>>] {
  const [value, setValue] = useState(server)
  useEffect(() => {
    setValue(server)
  }, [server])
  return [value, setValue]
}

function useListDraft(server: string[]): [string, React.Dispatch<React.SetStateAction<string>>] {
  const joined = server.join('\n')
  const [value, setValue] = useState(joined)
  useEffect(() => {
    setValue(joined)
  }, [joined])
  return [value, setValue]
}

interface ToggleFieldProps {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}

const ToggleField: React.FC<ToggleFieldProps> = ({ label, hint, checked, disabled, onChange }) => (
  <div className="entry-row">
    <div style={{ minWidth: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 13 }}>{label}</div>
      {hint && (
        <div className="muted" style={{ fontSize: 12 }}>
          {hint}
        </div>
      )}
    </div>
    <button
      type="button"
      className={checked ? 'switch on' : 'switch'}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  </div>
)

const ListArea: React.FC<{
  label: string
  value: string
  onChange: (value: string) => void
  hint?: string
  rows?: number
}> = ({ label, value, onChange, hint, rows = 3 }) => (
  <label style={fieldStyle}>
    <span>{label}</span>
    <textarea className="textarea mono" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} />
    {hint && (
      <span className="muted" style={{ fontSize: 11.5 }}>
        {hint}
      </span>
    )}
  </label>
)

const Fingerprints: [string, string][] = [
  ['', '不模仿'],
  ['chrome', 'Chrome'],
  ['firefox', 'Firefox'],
  ['safari', 'Safari'],
  ['ios', 'iOS'],
  ['android', 'Android'],
  ['edge', 'Edge'],
  ['random', '随机'],
]

export const KernelSettings: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const st = snapshot?.settings

  const [logLevel, setLogLevel] = useTextDraft(st?.logLevel ?? 'warning')
  const [ipv6, setIpv6] = useTextDraft(ipv6Choice(st?.ipv6))
  const [unifiedDelay, setUnifiedDelay] = useBoolDraft(st?.unifiedDelay ?? true)
  const [tcpConcurrent, setTcpConcurrent] = useBoolDraft(st?.tcpConcurrent ?? true)
  const [findProcess, setFindProcess] = useTextDraft(st?.findProcess ?? 'off')
  const [fingerprint, setFingerprint] = useTextDraft(st?.fingerprint ?? '')
  const [iface, setIface] = useTextDraft(st?.interface ?? '')
  const [keepAlive, setKeepAlive] = useTextDraft(String(st?.keepAliveInterval ?? 15))
  const [disableKeepAlive, setDisableKeepAlive] = useBoolDraft(st?.disableKeepAlive ?? false)

  const [testUrl, setTestUrl] = useTextDraft(st?.testUrl ?? '')
  const [downloadUrl, setDownloadUrl] = useTextDraft(st?.downloadUrl ?? '')
  const [subUserAgent, setSubUserAgent] = useTextDraft(st?.subscriptionUserAgent ?? '')
  const [subViaProxy, setSubViaProxy] = useBoolDraft(st?.subscriptionViaProxy ?? false)
  const [urlTestInterval, setUrlTestInterval] = useTextDraft(String(st?.urlTestInterval ?? 300))
  const [urlTestTolerance, setUrlTestTolerance] = useTextDraft(String(st?.urlTestTolerance ?? 30))
  const [healthInterval, setHealthInterval] = useTextDraft(String(st?.healthInterval ?? 600))

  const saveCore = () => {
    void runAction(
      () =>
        api.updateSettings({
          logLevel,
          ipv6,
          unifiedDelay,
          tcpConcurrent,
          findProcess,
          fingerprint,
          interface: iface.trim(),
          keepAliveInterval: Number(keepAlive),
          disableKeepAlive,
        }),
      '内核设置已保存',
    )
  }

  const saveTesting = () => {
    void runAction(
      () =>
        api.updateSettings({
          testUrl: testUrl.trim(),
          downloadUrl: downloadUrl.trim(),
          subscriptionUserAgent: subUserAgent.trim(),
          subscriptionViaProxy: subViaProxy,
          urlTestInterval: Number(urlTestInterval),
          urlTestTolerance: Number(urlTestTolerance),
          healthInterval: Number(healthInterval),
        }),
      '测速设置已保存',
    )
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 14 }}>
      <div className="kicker">内核设置（与桌面端「设置 › 内核」同步）</div>
      <div className="muted" style={{ fontSize: 12 }}>
        以下选项直接写入设置文件，由 Bowel 原本的内核配置流程生效。
      </div>

      <div style={grid}>
        <label style={fieldStyle}>
          <span>日志级别</span>
          <select className="select" value={logLevel} onChange={(e) => setLogLevel(e.target.value)}>
            <option value="debug">debug</option>
            <option value="info">info</option>
            <option value="warning">warning</option>
            <option value="error">error</option>
            <option value="silent">silent</option>
          </select>
        </label>
        <label style={fieldStyle}>
          <span>IPv6</span>
          <select className="select" value={ipv6} onChange={(e) => setIpv6(e.target.value)}>
            <option value="off">关闭（只用 IPv4）</option>
            <option value="auto">自动（仅当前网络有 IPv6 时启用）</option>
            <option value="on">开启（总是解析并连接 IPv6）</option>
          </select>
        </label>
        <label style={fieldStyle}>
          <span>进程匹配（findProcess）</span>
          <select className="select" value={findProcess} onChange={(e) => setFindProcess(e.target.value)}>
            <option value="off">关闭（省资源，不查进程）</option>
            <option value="strict">严格匹配（推荐，仅识别 NAS 本机进程）</option>
            <option value="always">始终查找（always）</option>
          </select>
        </label>
        <label style={fieldStyle}>
          <span>TLS 指纹</span>
          <select className="select" value={fingerprint} onChange={(e) => setFingerprint(e.target.value)}>
            {Fingerprints.map(([value, text]) => (
              <option key={value || 'none'} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label style={fieldStyle}>
          <span>出站网卡</span>
          <input
            className="input mono"
            placeholder="留空自动，如 eth0"
            value={iface}
            onChange={(e) => setIface(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 11.5 }}>
            流量从哪块网卡出去；留空自动选择。
          </span>
        </label>
        <label style={fieldStyle}>
          <span>TCP 保活间隔（秒）</span>
          <input
            className="input num"
            type="number"
            min={1}
            max={3600}
            value={keepAlive}
            onChange={(e) => setKeepAlive(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 11.5 }}>
            TCP keep-alive 探测的间隔，默认 15 秒。
          </span>
        </label>
      </div>

      <div style={grid}>
        <ToggleField
          label="统一延迟"
          hint="测速时扣掉握手，不同协议的延迟可以直接比较"
          checked={unifiedDelay}
          disabled={busy}
          onChange={setUnifiedDelay}
        />
        <ToggleField
          label="TCP 并发"
          hint="一个域名有多个 IP 时同时连接，用最先连上的"
          checked={tcpConcurrent}
          disabled={busy}
          onChange={setTcpConcurrent}
        />
        <ToggleField
          label="关闭 TCP 保活"
          hint="省电，但空闲连接可能被中间设备断开"
          checked={disableKeepAlive}
          disabled={busy}
          onChange={setDisableKeepAlive}
        />
      </div>

      <div className="muted" style={{ fontSize: 12 }}>
        提示：开启本机进程识别后，「活动」页可显示 NAS 宿主机服务及容器进程名；局域网内其他设备转发来的流量受网络协议限制，仅显示来源 IP/设备名。
      </div>

      <div>
        <button type="button" className="btn primary" disabled={busy} onClick={saveCore}>
          保存内核设置
        </button>
      </div>

      <div style={{ borderTop: '1px solid var(--hair2)', paddingTop: 12, display: 'grid', gap: 12 }}>
        <div style={{ fontWeight: 600, fontSize: 13 }}>测速（自动最快、订阅健康检查）</div>
        <div style={grid}>
          <label style={fieldStyle}>
            <span>测速地址（TestURL）</span>
            <input
              className="input mono"
              value={testUrl}
              onChange={(e) => setTestUrl(e.target.value)}
            />
            <span className="muted" style={{ fontSize: 11.5 }}>
              Provider 健康检查用；「其他流量」没改过测速站点时也是它的主目标。
            </span>
          </label>
          <label style={fieldStyle}>
            <span>下载测速文件</span>
            <input
              className="input mono"
              placeholder="留空用默认"
              value={downloadUrl}
              onChange={(e) => setDownloadUrl(e.target.value)}
            />
            <span className="muted" style={{ fontSize: 11.5 }}>
              「测下载」经节点下载的文件，要够大，能下几秒。
            </span>
          </label>
          <label style={fieldStyle}>
            <span>订阅 User-Agent</span>
            <input
              className="input mono"
              placeholder="clash.meta/v1.19.35"
              value={subUserAgent}
              onChange={(e) => setSubUserAgent(e.target.value)}
            />
            <span className="muted" style={{ fontSize: 11.5 }}>
              下载订阅时发送的客户端标识，有的服务商会按它放行。
            </span>
          </label>
          <label style={fieldStyle}>
            <span>自动测速间隔（秒）</span>
            <input
              className="input num"
              type="number"
              min={10}
              max={86400}
              value={urlTestInterval}
              onChange={(e) => setUrlTestInterval(e.target.value)}
            />
            <span className="muted" style={{ fontSize: 11.5 }}>
              「自动最快」多久测一次所有节点，默认 300 秒。
            </span>
          </label>
          <label style={fieldStyle}>
            <span>切换容差（毫秒）</span>
            <input
              className="input num"
              type="number"
              min={0}
              max={5000}
              value={urlTestTolerance}
              onChange={(e) => setUrlTestTolerance(e.target.value)}
            />
            <span className="muted" style={{ fontSize: 11.5 }}>
              别的节点快过这么多，「自动最快」才换过去，默认 30 毫秒。
            </span>
          </label>
          <label style={fieldStyle}>
            <span>健康检查间隔（秒）</span>
            <input
              className="input num"
              type="number"
              min={10}
              max={86400}
              value={healthInterval}
              onChange={(e) => setHealthInterval(e.target.value)}
            />
            <span className="muted" style={{ fontSize: 11.5 }}>
              Provider 多久检查一次节点是否可用，默认 600 秒。
            </span>
          </label>
        </div>

        <div style={grid}>
          <ToggleField
            label="通过 Bowel 的代理下载订阅"
            hint="没有接管时也经代理下载，去向由当前模式和规则决定"
            checked={subViaProxy}
            disabled={busy}
            onChange={setSubViaProxy}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn primary" disabled={busy} onClick={saveTesting}>
            保存测速设置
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
      </div>
    </section>
  )
}

export const DnsSettings: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const st = snapshot?.settings

  const [dnsOn, setDnsOn] = useBoolDraft(st?.dns ?? false)
  const [dnsMode, setDnsMode] = useTextDraft(st?.dnsMode ?? 'fake-ip')
  const [fakeIpRange, setFakeIpRange] = useTextDraft(st?.fakeIpRange ?? '')
  const [fakeIpRangeV6, setFakeIpRangeV6] = useTextDraft(st?.fakeIpRangeV6 ?? '')
  const [fakeIpFilter, setFakeIpFilter] = useListDraft(st?.fakeIpFilter ?? [])
  const [nameservers, setNameservers] = useListDraft(st?.nameservers ?? [])
  const [defaultNameservers, setDefaultNameservers] = useListDraft(st?.defaultNameservers ?? [])
  const [fallback, setFallback] = useListDraft(st?.fallback ?? [])
  const [proxyNameservers, setProxyNameservers] = useListDraft(st?.proxyNameservers ?? [])
  const [proxyNameserverPolicy, setProxyNameserverPolicy] = useListDraft(st?.proxyNameserverPolicy ?? [])
  const [directNameservers, setDirectNameservers] = useListDraft(st?.directNameservers ?? [])
  const [nameserverPolicy, setNameserverPolicy] = useListDraft(st?.nameserverPolicy ?? [])
  const [respectRules, setRespectRules] = useBoolDraft(st?.respectRules ?? false)
  const [preferH3, setPreferH3] = useBoolDraft(st?.preferH3 ?? false)
  const [useHosts, setUseHosts] = useBoolDraft(st?.useHosts ?? true)
  const [useSystemHosts, setUseSystemHosts] = useBoolDraft(st?.useSystemHosts ?? true)
  const [hosts, setHosts] = useListDraft(st?.hosts ?? [])

  const tunOn = snapshot?.takeover?.tun?.status === 'on'

  const saveDns = () => {
    void runAction(
      () =>
        api.updateSettings({
          dns: dnsOn,
          dnsMode,
          fakeIpRange: fakeIpRange.trim(),
          fakeIpRangeV6: fakeIpRangeV6.trim(),
          fakeIpFilter: parseListInput(fakeIpFilter),
          nameservers: parseListInput(nameservers),
          defaultNameservers: parseListInput(defaultNameservers),
          fallback: parseListInput(fallback),
          proxyNameservers: parseListInput(proxyNameservers),
          proxyNameserverPolicy: parseListInput(proxyNameserverPolicy),
          directNameservers: parseListInput(directNameservers),
          nameserverPolicy: parseListInput(nameserverPolicy),
          respectRules,
          preferH3,
          useHosts,
          useSystemHosts,
          hosts: parseListInput(hosts),
        }),
      'DNS 设置已保存',
    )
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="kicker">DNS 高级设置（与桌面端「设置 › DNS」同步）</div>
      <div className="muted" style={{ fontSize: 12 }}>
        {tunOn ? 'TUN 开着，内置 DNS 总是启用。' : '域名怎么解析成 IP：内置 DNS、Fake-IP、上游服务器与 Hosts。'}
      </div>

      <div style={grid}>
        <ToggleField
          label="内置 DNS"
          hint="不开 TUN 时也由 mihomo 解析域名，而不是系统"
          checked={dnsOn || tunOn}
          disabled={busy || tunOn}
          onChange={setDnsOn}
        />
        <label style={fieldStyle}>
          <span>增强模式</span>
          <select className="select" value={dnsMode} onChange={(e) => setDnsMode(e.target.value)}>
            <option value="fake-ip">fake-ip（更快）</option>
            <option value="redir-host">redir-host（返回真实 IP，兼容性更好）</option>
          </select>
        </label>
        <label style={fieldStyle}>
          <span>Fake-IP 网段</span>
          <input
            className="input mono"
            value={fakeIpRange}
            onChange={(e) => setFakeIpRange(e.target.value)}
          />
        </label>
        <label style={fieldStyle}>
          <span>IPv6 Fake-IP 网段</span>
          <input
            className="input mono"
            placeholder="fdfe:dcba:9877::1/64，留空只用 IPv4"
            value={fakeIpRangeV6}
            onChange={(e) => setFakeIpRangeV6(e.target.value)}
          />
        </label>
      </div>

      <div style={grid}>
        <ListArea
          label="Fake-IP 过滤"
          hint="这些域名拿真实 IP，如 +.lan、time.*.com"
          value={fakeIpFilter}
          onChange={setFakeIpFilter}
          rows={2}
        />
        <ListArea
          label="Hosts"
          hint="域名=IP，如 router.lan=192.168.1.1"
          value={hosts}
          onChange={setHosts}
          rows={2}
        />
      </div>

      <div style={{ borderTop: '1px solid var(--hair2)', paddingTop: 12, fontWeight: 600, fontSize: 13 }}>
        服务器
      </div>
      <div style={grid}>
        <ListArea
          label="上游服务器"
          hint="DoH、DoT 链接或 IP，例如 https://doh.pub/dns-query"
          value={nameservers}
          onChange={setNameservers}
        />
        <ListArea
          label="引导服务器"
          hint="解析上面服务器自己的域名，要写 IP"
          value={defaultNameservers}
          onChange={setDefaultNameservers}
        />
        <ListArea
          label="备用服务器"
          hint="上游结果不可信（如境外 IP）时改问它们；可留空"
          value={fallback}
          onChange={setFallback}
          rows={2}
        />
        <ListArea
          label="节点域名服务器"
          hint="只用来解析节点的地址；可留空"
          value={proxyNameservers}
          onChange={setProxyNameservers}
          rows={2}
        />
        <ListArea
          label="节点域名策略"
          hint="域名=服务器，例如 +.example.com=https://dns.example/dns-query"
          value={proxyNameserverPolicy}
          onChange={setProxyNameserverPolicy}
          rows={2}
        />
        <ListArea
          label="直连域名服务器"
          hint="解析走直连的域名；留空用上游服务器，写 system 用系统 DNS"
          value={directNameservers}
          onChange={setDirectNameservers}
          rows={2}
        />
        <ListArea
          label="域名策略"
          hint="域名=服务器，例如 +.corp.example=10.0.0.53；同一域名可写多条"
          value={nameserverPolicy}
          onChange={setNameserverPolicy}
          rows={2}
        />
      </div>

      <div style={grid}>
        <ToggleField
          label="DNS 遵循分流规则"
          hint="DNS 查询也按规则走代理；要先填节点域名服务器"
          checked={respectRules}
          disabled={busy}
          onChange={setRespectRules}
        />
        <ToggleField
          label="优先 HTTP/3"
          hint="DoH 服务器支持时用 HTTP/3"
          checked={preferH3}
          disabled={busy}
          onChange={setPreferH3}
        />
        <ToggleField
          label="使用 Hosts"
          hint="先查上面的 Hosts"
          checked={useHosts}
          disabled={busy}
          onChange={setUseHosts}
        />
        <ToggleField
          label="使用系统 Hosts"
          hint="也查 /etc/hosts"
          checked={useSystemHosts}
          disabled={busy}
          onChange={setUseSystemHosts}
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn primary" disabled={busy} onClick={saveDns}>
          保存 DNS 设置
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void runAction(() => api.flushDNS(), 'DNS 缓存已刷新')}
        >
          刷新 DNS 缓存
        </button>
      </div>
    </section>
  )
}

export const SnifferSettings: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const st = snapshot?.settings

  const [sniff, setSniff] = useBoolDraft(st?.sniff ?? false)
  const [sniffOverride, setSniffOverride] = useBoolDraft(st?.sniffOverride ?? false)
  const [sniffForceDnsMapping, setSniffForceDnsMapping] = useBoolDraft(st?.sniffForceDnsMapping ?? true)
  const [sniffParsePureIp, setSniffParsePureIp] = useBoolDraft(st?.sniffParsePureIp ?? true)
  const [sniffHttp, setSniffHttp] = useListDraft(st?.sniffHttp ?? [])
  const [sniffTls, setSniffTls] = useListDraft(st?.sniffTls ?? [])
  const [sniffQuic, setSniffQuic] = useListDraft(st?.sniffQuic ?? [])
  const [sniffSkip, setSniffSkip] = useListDraft(st?.sniffSkip ?? [])

  const save = () => {
    void runAction(
      () =>
        api.updateSettings({
          sniff,
          sniffOverride,
          sniffForceDnsMapping,
          sniffParsePureIp,
          sniffHttp: parseListInput(sniffHttp),
          sniffTls: parseListInput(sniffTls),
          sniffQuic: parseListInput(sniffQuic),
          sniffSkip: parseListInput(sniffSkip),
        }),
      '嗅探设置已保存',
    )
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="kicker">嗅探设置（与桌面端「设置 › 嗅探」同步）</div>
      <div className="muted" style={{ fontSize: 12 }}>
        从流量里读出域名，让只有 IP 的连接也能按域名分流。
      </div>
      <div style={grid}>
        <ToggleField
          label="域名嗅探"
          hint="读 HTTP 的 Host、TLS 和 QUIC 的 SNI"
          checked={sniff}
          disabled={busy}
          onChange={setSniff}
        />
        <ToggleField
          label="覆盖目标地址"
          hint="用嗅到的域名连接，而不只用来匹配规则"
          checked={sniffOverride}
          disabled={busy}
          onChange={setSniffOverride}
        />
        <ToggleField
          label="强制 DNS 映射"
          hint="经 DNS 映射来的连接也嗅探"
          checked={sniffForceDnsMapping}
          disabled={busy}
          onChange={setSniffForceDnsMapping}
        />
        <ToggleField
          label="嗅探纯 IP"
          hint="直接连 IP 的连接也嗅探"
          checked={sniffParsePureIp}
          disabled={busy}
          onChange={setSniffParsePureIp}
        />
      </div>
      <div style={grid}>
        <ListArea
          label="HTTP 端口"
          hint="如 80、8080-8880"
          value={sniffHttp}
          onChange={setSniffHttp}
          rows={2}
        />
        <ListArea
          label="TLS 端口"
          hint="如 443、8443"
          value={sniffTls}
          onChange={setSniffTls}
          rows={2}
        />
        <ListArea
          label="QUIC 端口"
          hint="如 443、8443"
          value={sniffQuic}
          onChange={setSniffQuic}
          rows={2}
        />
        <ListArea
          label="跳过嗅探的域名"
          hint="如 +.push.apple.com"
          value={sniffSkip}
          onChange={setSniffSkip}
          rows={2}
        />
      </div>
      <div>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>
          保存嗅探设置
        </button>
      </div>
    </section>
  )
}

export const GeoDataSettings: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const st = snapshot?.settings

  const [geoAutoUpdate, setGeoAutoUpdate] = useBoolDraft(st?.geoAutoUpdate ?? false)
  const [geoUpdateInterval, setGeoUpdateInterval] = useTextDraft(String(st?.geoUpdateInterval ?? 24))
  const [geoipUrl, setGeoipUrl] = useTextDraft(st?.geoipUrl ?? '')
  const [geositeUrl, setGeositeUrl] = useTextDraft(st?.geositeUrl ?? '')
  const [mmdbUrl, setMmdbUrl] = useTextDraft(st?.mmdbUrl ?? '')

  const save = () => {
    void runAction(
      () =>
        api.updateSettings({
          geoAutoUpdate,
          geoUpdateInterval: Number(geoUpdateInterval),
          geoipUrl: geoipUrl.trim(),
          geositeUrl: geositeUrl.trim(),
          mmdbUrl: mmdbUrl.trim(),
        }),
      'GeoData 设置已保存',
    )
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="kicker">GeoData（与桌面端「设置 › GeoData」同步）</div>
      <div className="muted" style={{ fontSize: 12 }}>
        GEOIP、GEOSITE 规则用的地址库。
      </div>
      <div style={grid}>
        <ToggleField
          label="自动更新"
          hint="按下面的间隔重新下载"
          checked={geoAutoUpdate}
          disabled={busy}
          onChange={setGeoAutoUpdate}
        />
        <label style={fieldStyle}>
          <span>更新间隔（小时）</span>
          <input
            className="input num"
            type="number"
            min={1}
            max={720}
            value={geoUpdateInterval}
            onChange={(e) => setGeoUpdateInterval(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 11.5 }}>
            多久下载一次，默认 24 小时。
          </span>
        </label>
      </div>
      <div style={grid}>
        <label style={fieldStyle}>
          <span>GeoIP 下载链接</span>
          <input className="input mono" value={geoipUrl} onChange={(e) => setGeoipUrl(e.target.value)} />
        </label>
        <label style={fieldStyle}>
          <span>GeoSite 下载链接</span>
          <input className="input mono" value={geositeUrl} onChange={(e) => setGeositeUrl(e.target.value)} />
        </label>
        <label style={fieldStyle}>
          <span>MMDB 下载链接</span>
          <input className="input mono" value={mmdbUrl} onChange={(e) => setMmdbUrl(e.target.value)} />
        </label>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>
          保存 GeoData 设置
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void runAction(() => api.updateGeo(), '已开始下载 GeoData，内核完成后自动载入')}
        >
          立即更新
        </button>
      </div>
    </section>
  )
}

export const ControllerSettings: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const st = snapshot?.settings

  const [extController, setExtController] = useTextDraft(st?.extController ?? '')
  const [extSecret, setExtSecret] = useTextDraft(st?.extSecret ?? '')

  const save = () => {
    void runAction(
      () =>
        api.updateSettings({
          extController: extController.trim(),
          extSecret: extSecret.trim(),
        }),
      '外部控制设置已保存',
    )
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="kicker">外部控制（与桌面端「设置 › 外部控制」同步）</div>
      <div className="muted" style={{ fontSize: 12 }}>
        给 metacubexd、yacd 等网页面板一个控制接口；留空关闭。
      </div>
      <div style={grid}>
        <label style={fieldStyle}>
          <span>控制地址</span>
          <input
            className="input mono"
            placeholder="127.0.0.1:9090，留空关闭"
            value={extController}
            onChange={(e) => setExtController(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 11.5 }}>
            0.0.0.0 会让局域网也能控制，请务必设置密钥。
          </span>
        </label>
        <label style={fieldStyle}>
          <span>密钥</span>
          <input
            className="input mono"
            type="password"
            autoComplete="off"
            value={extSecret}
            onChange={(e) => setExtSecret(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 11.5 }}>
            面板连接时要填的密钥。
          </span>
        </label>
      </div>
      <div>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>
          保存外部控制设置
        </button>
      </div>
    </section>
  )
}

export const TunAdvancedSettings: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const st = snapshot?.settings

  const [strictRoute, setStrictRoute] = useBoolDraft(st?.strictRoute ?? false)
  const [autoDetectInterface, setAutoDetectInterface] = useBoolDraft(st?.autoDetectInterface ?? true)
  const [tunDevice, setTunDevice] = useTextDraft(st?.tunDevice ?? '')
  const [tunMtu, setTunMtu] = useTextDraft(String(st?.tunMtu ?? 9000))
  const [takeSystemDns, setTakeSystemDns] = useBoolDraft(!(st?.tunKeepSystemDns ?? false))
  const [endpointIndependentNat, setEndpointIndependentNat] = useBoolDraft(st?.endpointIndependentNat ?? false)
  const [blockStun, setBlockStun] = useBoolDraft(st?.blockStun ?? false)
  const [dnsHijack, setDnsHijack] = useListDraft(st?.dnsHijack ?? [])

  const save = () => {
    void runAction(
      () =>
        api.updateSettings({
          strictRoute,
          autoDetectInterface,
          tunDevice: tunDevice.trim(),
          tunMtu: Number(tunMtu),
          tunKeepSystemDns: !takeSystemDns,
          endpointIndependentNat,
          blockStun,
          dnsHijack: parseListInput(dnsHijack),
        }),
      'TUN 高级设置已保存',
    )
  }

  return (
    <section className="card" style={{ display: 'grid', gap: 12 }}>
      <div className="kicker">TUN 高级选项（与桌面端「设置 › TUN」同步）</div>
      <div style={grid}>
        <ToggleField
          label="严格路由"
          hint="不让流量绕过 TUN；可能影响访问局域网"
          checked={strictRoute}
          disabled={busy}
          onChange={setStrictRoute}
        />
        <ToggleField
          label="自动选择网卡"
          hint="出站跟着系统的默认网卡走"
          checked={autoDetectInterface}
          disabled={busy}
          onChange={setAutoDetectInterface}
        />
        <ToggleField
          label="接管系统 DNS"
          hint="TUN 开着时用防火墙挡住发往其他 DNS 服务器的查询，让查询都进 TUN；会顺带打开严格路由"
          checked={takeSystemDns}
          disabled={busy}
          onChange={setTakeSystemDns}
        />
        <ToggleField
          label="端点独立 NAT"
          hint="改善游戏和语音通话的 UDP；略增开销"
          checked={endpointIndependentNat}
          disabled={busy}
          onChange={setEndpointIndependentNat}
        />
        <ToggleField
          label="拒绝 STUN"
          hint="在规则模式下拒绝常见 STUN 服务器和端口，防止网页借此探测出口地址"
          checked={blockStun}
          disabled={busy}
          onChange={setBlockStun}
        />
      </div>
      <div style={grid}>
        <label style={fieldStyle}>
          <span>TUN 网卡名</span>
          <input
            className="input mono"
            placeholder="留空由系统分配"
            value={tunDevice}
            onChange={(e) => setTunDevice(e.target.value)}
          />
        </label>
        <label style={fieldStyle}>
          <span>MTU</span>
          <input
            className="input num"
            type="number"
            min={576}
            max={65535}
            value={tunMtu}
            onChange={(e) => setTunMtu(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 11.5 }}>
            一个包最大多少字节，默认 9000。
          </span>
        </label>
        <ListArea
          label="DNS 劫持"
          hint="发到这些地址的 DNS 查询交给 mihomo，如 any:53"
          value={dnsHijack}
          onChange={setDnsHijack}
          rows={2}
        />
      </div>
      <div>
        <button type="button" className="btn primary" disabled={busy} onClick={save}>
          保存 TUN 高级设置
        </button>
      </div>
    </section>
  )
}
