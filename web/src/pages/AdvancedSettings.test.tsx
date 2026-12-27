import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BowelProvider } from '../state/store'
import { api } from '../api/client'
import { KernelSettings } from './AdvancedSettings'

const SETTINGS = {
  language: 'zh',
  accent: 'ink',
  appearance: 'light',
  systemProxy: false,
  tun: false,
  paused: false,
  gateway: false,
  mode: 'rule',
  mixedPort: 7899,
  allowLan: false,
  logLevel: 'warning',
  testUrl: 'https://www.gstatic.com/generate_204',
  urlTestInterval: 300,
  urlTestTolerance: 30,
  healthInterval: 600,
  ipv6: 'auto',
  unifiedDelay: true,
  tcpConcurrent: true,
  findProcess: 'off',
  fingerprint: '',
  interface: '',
  keepAliveInterval: 15,
  disableKeepAlive: false,
  mcpPolicy: 'ask',
}

const SNAPSHOT = {
  state: 'ok',
  core: { state: 'running', version: 'test' },
  mode: 'rule',
  takeover: {},
  routes: [],
  nodes: [],
  providers: [],
  ruleCount: 0,
  version: '0.0.0-test',
  settings: SETTINGS,
  configPath: '/tmp/test',
}

describe('advanced kernel settings', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSnapshot').mockResolvedValue(SNAPSHOT as never)
    vi.spyOn(api, 'getDiagnostics').mockResolvedValue({} as never)
    vi.spyOn(api, 'updateSettings').mockResolvedValue(SNAPSHOT as never)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows and saves the desktop test interval and tolerance', async () => {
    render(
      <BowelProvider>
        <KernelSettings />
      </BowelProvider>,
    )

    const interval = await screen.findByLabelText(/自动测速间隔/)
    expect(interval).toHaveValue(300)
    const tolerance = screen.getByLabelText(/切换容差/)
    expect(tolerance).toHaveValue(30)

    fireEvent.change(interval, { target: { value: '120' } })
    fireEvent.change(tolerance, { target: { value: '45' } })
    fireEvent.click(screen.getByRole('button', { name: '保存测速设置' }))

    await waitFor(() =>
      expect(api.updateSettings).toHaveBeenCalledWith(
        expect.objectContaining({ urlTestInterval: 120, urlTestTolerance: 45 }),
      ),
    )
  })
})
