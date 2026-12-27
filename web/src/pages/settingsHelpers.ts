export interface SettingsSectionMeta {
  id: string
  title: string
  keywords: string[]
}

export const SETTINGS_SECTIONS: Record<string, SettingsSectionMeta> = {
  proxy: {
    id: 'proxy',
    title: '代理端口与局域网白名单',
    keywords: [
      '代理', '端口', 'mixedPort', 'httpPort', 'socksPort', 'authentication', '认证', 'allowLan', 'lan', 'cidr',
      '白名单', 'extraPorts', '额外端口', 'bypass', '绕过', '入站',
    ],
  },
  gateway: {
    id: 'gateway',
    title: 'TUN 与旁路由网关',
    keywords: ['tun', '旁路由', '网关', 'gateway', 'dns', '53', 'dhcp', 'ip转发', 'root', 'stack'],
  },
  tunadv: {
    id: 'tunadv',
    title: 'TUN 高级选项',
    keywords: [
      'tun', '严格路由', 'strictRoute', '网卡', 'tunDevice', 'mtu', 'tunMtu', '自动选择网卡',
      'autoDetectInterface', '接管系统 DNS', 'tunKeepSystemDns', '端点独立 NAT', 'endpointIndependentNat',
      'blockStun', 'STUN', 'DNS 劫持', 'dnsHijack',
    ],
  },
  core: {
    id: 'core',
    title: '内核与测速',
    keywords: [
      '内核', 'logLevel', '日志', 'testUrl', '测速', '自动测速间隔', 'urlTestInterval', '切换容差',
      'urlTestTolerance', '健康检查间隔', 'healthInterval', 'keepalive', '保活', 'ipv6', '进程',
      'findProcess', '指纹', 'fingerprint', '网卡', 'interface', '统一延迟', 'unifiedDelay', 'TCP 并发',
      'tcpConcurrent', '下载测速文件', 'downloadUrl', 'User-Agent', '订阅', 'subscription', '缓存', 'geo',
    ],
  },
  dns: {
    id: 'dns',
    title: 'DNS 高级设置',
    keywords: [
      'dns', 'dnsMode', 'fake-ip', 'redir-host', 'fakeIpRange', 'fakeIpRangeV6', 'fakeIpFilter',
      'nameservers', 'defaultNameservers', 'fallback', 'proxyNameservers', 'proxyNameserverPolicy',
      'directNameservers', 'nameserverPolicy', 'respectRules', 'hosts', 'useHosts', 'useSystemHosts',
      'preferH3', '域名', '服务器', '缓存', '解析',
    ],
  },
  sniffer: {
    id: 'sniffer',
    title: '嗅探设置',
    keywords: [
      '嗅探', 'sniff', 'sniffHttp', 'sniffTls', 'sniffQuic', 'sniffOverride', 'sniffForceDnsMapping',
      'sniffParsePureIp', 'sniffSkip', '域名', 'SNI', 'Host', '端口',
    ],
  },
  geo: {
    id: 'geo',
    title: 'GeoData 更新',
    keywords: [
      'geo', 'geoip', 'geosite', 'mmdb', 'GeoData', 'geoAutoUpdate', 'geoUpdateInterval', 'geoipUrl',
      'geositeUrl', 'mmdbUrl', '规则库', '更新', '下载地址',
    ],
  },
  controller: {
    id: 'controller',
    title: '外部控制',
    keywords: ['外部控制', 'controller', 'extController', 'extSecret', 'metacubexd', 'yacd', '面板', '密钥'],
  },
  appearance: {
    id: 'appearance',
    title: '外观与语言',
    keywords: ['外观', '皮肤', '浅色', '深色', 'light', 'dark', 'theme', '语言', 'language'],
  },
  mcp: {
    id: 'mcp',
    title: 'MCP HTTP 服务',
    keywords: ['mcp', 'agent', 'token', 'ai', 'http', '策略', 'policy', '7900', 'claude', 'cursor', '远程'],
  },
  backup: {
    id: 'backup',
    title: '配置备份与恢复',
    keywords: ['备份', '导出', '导入', '恢复', 'backup', 'export', 'import', 'undo', '撤销'],
  },
  update: {
    id: 'update',
    title: '版本与自动更新',
    keywords: ['更新', '升级', '版本', 'update', 'release', 'github', 'fpk', '镜像', 'mirror', '加速'],
  },
}

export function matchesSettingsQuery(section: SettingsSectionMeta, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (section.title.toLowerCase().includes(q)) return true
  return section.keywords.some((k) => k.toLowerCase().includes(q))
}

export interface McpConnectInfo {
  url: string
  claudeCmd: string
  jsonConfig: string
}

export function buildMcpConnectInfo(
  rawUrl: string,
  token: string,
  browserHostname = '',
): McpConnectInfo {
  let displayUrl = rawUrl.trim()
  try {
    const u = new URL(displayUrl)
    const host = u.hostname
    const isWildcard = host === '' || host === '0.0.0.0' || host === '::' || host === '[::]'
    if (isWildcard) {
      const target = browserHostname.trim() || 'localhost'
      u.hostname = target.includes(':') && !target.startsWith('[') ? `[${target}]` : target
      displayUrl = u.toString()
    }
  } catch {
    // Keep rawUrl if parsing fails.
  }

  const claudeCmd = token
    ? `claude mcp add --transport http bowel ${displayUrl} --header "Authorization: Bearer ${token}"`
    : ''
  const jsonConfig = token
    ? JSON.stringify(
        {
          mcpServers: {
            bowel: {
              type: 'http',
              url: displayUrl,
              headers: {
                Authorization: `Bearer ${token}`,
              },
            },
          },
        },
        null,
        2,
      )
    : ''

  return { url: displayUrl, claudeCmd, jsonConfig }
}

/**
 * Entries typed as text: separated by commas, semicolons or lines, the
 * empty ones left out. Mirrors settings.SplitList for the lists the
 * advanced settings edit.
 */
export function parseListInput(text: string): string[] {
  return text
    .split(/[\s,，;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

/** The backend stores IPv6 as "off", "auto" or "on"; older files use booleans. */
export function ipv6Choice(value: unknown): 'off' | 'auto' | 'on' {
  if (value === false || value === 'off') return 'off'
  if (value === true || value === 'on') return 'on'
  return 'auto'
}
