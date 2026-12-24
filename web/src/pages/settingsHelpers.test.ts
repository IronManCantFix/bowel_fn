import { describe, it, expect } from 'vitest'
import { matchesSettingsQuery, SETTINGS_SECTIONS } from './settingsHelpers'

describe('settingsHelpers', () => {
  it('matches Chinese and English keywords across sections', () => {
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.gateway, '53')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.gateway, 'DHCP')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.proxy, 'extraPorts')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.mcp, 'token')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.backup, '备份')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.update, '更新')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.update, 'release')).toBe(true)
    expect(matchesSettingsQuery(SETTINGS_SECTIONS.appearance, '53')).toBe(false)
  })
})
