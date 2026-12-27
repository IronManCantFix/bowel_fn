import { describe, it, expect } from 'vitest'
import {
  buildMcpConnectInfo,
  ipv6Choice,
  matchesSettingsQuery,
  parseListInput,
  SETTINGS_SECTIONS,
} from './settingsHelpers'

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
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.core, '自动测速间隔')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.core, '切换容差')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.dns, 'nameservers')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.sniffer, 'sniff')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.geo, 'mmdb')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.controller, 'external')).toBe(false)
  })

  it('parses list entries and the IPv6 field, including older boolean values', () => {
    expect(parseListInput('a\nb, c，d;e')).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(parseListInput('  ')).toEqual([])
    expect(ipv6Choice(false)).toBe('off')
    expect(ipv6Choice('off')).toBe('off')
    expect(ipv6Choice(true)).toBe('on')
    expect(ipv6Choice('on')).toBe('on')
    expect(ipv6Choice('auto')).toBe('auto')
    expect(ipv6Choice(undefined)).toBe('auto')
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
