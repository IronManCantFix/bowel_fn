import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BowelProvider } from '../state/store'
import { api } from '../api/client'
import { HomePage } from './HomePage'

describe('the home page switches', () => {
  beforeEach(() => {
    vi.spyOn(api, 'getSnapshot').mockResolvedValue({
      state: 'ok',
      core: { state: 'running', version: 'test' },
      mode: 'rule',
      takeover: {
        lan: true,
        port: 7899,
        lanAddr: '192.168.1.20',
        tun: { wanted: true, status: 'on', detail: '' },
        gateway: { wanted: false, status: 'off', detail: '', ip: '', devices: 0 },
      },
      routes: [],
      nodes: [],
      providers: [],
      ruleCount: 0,
      version: '0.0.0-test',
      settings: {},
      configPath: '/tmp/test',
    } as never)
    vi.spyOn(api, 'getDiagnostics').mockResolvedValue({} as never)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('says which of them is on', async () => {
    render(
      <BowelProvider>
        <HomePage />
      </BowelProvider>,
    )

    const lan = await screen.findByRole('switch', { name: '局域网代理开关' })
    const tun = screen.getByRole('switch', { name: 'TUN 开关' })
    const gateway = screen.getByRole('switch', { name: '旁路由网关开关' })

    // The state of each switch is there to be read, not only to be seen.
    expect(lan).toHaveAttribute('aria-checked', 'true')
    expect(tun).toHaveAttribute('aria-checked', 'true')
    expect(gateway).toHaveAttribute('aria-checked', 'false')
  })
})
