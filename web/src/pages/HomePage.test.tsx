import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { BowelProvider } from '../state/store'
import { api } from '../api/client'
import { HomePage } from './HomePage'

class FakeSocket {
  static instances: FakeSocket[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  close = vi.fn()
  constructor(public url: string) {
    FakeSocket.instances.push(this)
  }
  emit(frame: unknown) {
    this.onmessage?.({ data: JSON.stringify(frame) })
  }
}

const at = (hour: number, minute: number) => new Date(2026, 5, 1, hour, minute, 0).toISOString()

describe('the home page switches', () => {
  beforeEach(() => {
    FakeSocket.instances = []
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
    vi.unstubAllGlobals()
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

  it('shows when each recent event happened', async () => {
    vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket)

    render(
      <BowelProvider>
        <HomePage />
      </BowelProvider>,
    )

    await waitFor(() => expect(FakeSocket.instances.length).toBe(1))
    const socket = FakeSocket.instances[0]
    await act(async () => {
      socket.emit({
        type: 'tick',
        data: {
          down: 0,
          up: 0,
          active: 0,
          todayDown: 0,
          todayUp: 0,
          monthDown: 0,
          failed: 0,
          notes: [
            {
              time: at(12, 34),
              kind: 'switch',
              route: 'default',
              from: '新加坡 01',
              name: '东京 01',
            },
          ],
          events: [
            {
              time: at(13, 5),
              text: 'Arc → youtube.com',
              route: 'default',
              node: '东京 01',
              failed: false,
            },
          ],
        },
      })
    })

    const noteTime = screen.getByText('12:34')
    const eventTime = screen.getByText('13:05')
    expect(noteTime.tagName).toBe('TIME')
    expect(eventTime.tagName).toBe('TIME')
    expect(noteTime).toHaveAttribute('datetime', at(12, 34))
    expect(screen.getByText('Arc → youtube.com')).toBeInTheDocument()
  })
})
