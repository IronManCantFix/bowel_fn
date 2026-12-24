import { describe, it, expect } from 'vitest'
import { buildMcpConnectInfo, matchesSettingsQuery, SETTINGS_SECTIONS } from './settingsHelpers'

describe('settingsHelpers', () => {
  it('matches Chinese and English keywords across sections', () => {
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.gateway, '53')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.gateway, 'DHCP')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.proxy, 'extraPorts')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.mcp, 'token')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.mcp, '7900')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.backup, '备份')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.update, '更新')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.update, 'release')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.appearance, '53')).toBe(false)
  })

  it('builds LAN-ready MCP HTTP endpoint URL and client snippets', () => {
    const info = buildMcpConnectInfo('http://[::]:7900/mcp', 'tok_secret_123456', '192.168.1.10')
    expect(info.url).toBe('http://192.168.1.10:7900/mcp')
    expect(info.claudeCmd).toBe(
      'claude mcp add --transport http bowel http://192.168.1.10:7900/mcp --header "Authorization: Bearer tok_secret_123456"',
    )
    expect(JSON.parse(info.jsonConfig)).toEqual({
      mcpServers: {
        bowel: {
          type: 'http',
          url: 'http://192.168.1.10:7900/mcp',
          headers: { Authorization: 'Bearer tok_secret_123456' },
        },
      },
    })

    // Preserves explicit non-wildcard host like 127.0.0.1.
    const loopback = buildMcpConnectInfo('http://127.0.0.1:7901/mcp', 'tok_secret_123456', '192.168.1.10')
    expect(loopback.url).toBe('http://127.0.0.1:7901/mcp')

    // Wraps IPv6 browser hostnames cleanly.
    const v6 = buildMcpConnectInfo('https://0.0.0.0:7900/mcp', 'tok_secret_123456', 'fd00::10')
    expect(v6.url).toBe('https://[fd00::10]:7900/mcp')
  })
})
