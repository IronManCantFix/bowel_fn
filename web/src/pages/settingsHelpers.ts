export interface SettingsSectionMeta {
  id: string
  title: string
  keywords: string[]
}

export const SETTINGS_SECTIONS: Record<string, SettingsSectionMeta> = {
  proxy: {
    id: 'proxy',
    title: '代理端口与局域网白名单',
    keywords: ['代理', '端口', 'mixedPort', 'allowLan', 'lan', 'cidr', '白名单', 'extraPorts', '额外端口', 'bypass', '绕过'],
  },
  gateway: {
    id: 'gateway',
    title: 'TUN 与旁路由网关',
    keywords: ['tun', '旁路由', '网关', 'gateway', 'dns', '53', 'dhcp', 'ip转发', 'root', 'stack'],
  },
  core: {
    id: 'core',
    title: '内核与维护',
    keywords: ['内核', 'logLevel', '日志', 'testUrl', '测速', 'geo', 'geoip', 'geosite', 'dns', '缓存', 'ipv6', '进程', 'findProcess'],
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
