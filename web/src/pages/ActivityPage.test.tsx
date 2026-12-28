import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { BowelProvider } from '../state/store'
import { api } from '../api/client'
import { ActivityPage } from './ActivityPage'
import type { Conn, LogLine } from '../types/bowel'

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

function makeConn(id: string, host: string): Conn {
  return {
    id,
    host,
    ip: '10.0.0.1',
    port: 443,
    network: 'tcp',
    rule: 'MATCH',
    payload: '',
    route: 'default',
    node: 'DIRECT',
    status: 'active',
    down: 1024,
    up: 512,
    downRate: 100,
    app: '',
    process: '',
    source: '',
  } as unknown as Conn
}

function makeLog(seq: number, text: string): LogLine {
  return { seq, time: '12:00:00', level: 'info', text, route: '', why: '' } as unknown as LogLine
}

/** A promise the test lets go of when it wants to. */
function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('the activity page while it polls', () => {
  beforeEach(() => {
    FakeSocket.instances = []
    vi.spyOn(api, 'getSnapshot').mockResolvedValue({
      state: 'ok',
      core: { state: 'running', version: 'test' },
      mode: 'rule',
      takeover: {},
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
    vi.useRealTimers()
  })

  it('waits for one reading before asking again', async () => {
    vi.useFakeTimers()
    const first = deferred<Conn[]>()
    const getConnections = vi.spyOn(api, 'getConnections').mockReturnValueOnce(first.promise)
    getConnections.mockResolvedValue([])

    render(
      <BowelProvider>
        <ActivityPage />
      </BowelProvider>,
    )

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(getConnections).toHaveBeenCalledTimes(1)

    // The reading is still in flight; the page must not ask again on its own.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(getConnections).toHaveBeenCalledTimes(1)

    // Once it answers, the next reading is scheduled.
    await act(async () => {
      first.resolve([])
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })
    expect(getConnections).toHaveBeenCalledTimes(2)
  })

  it('keeps the newer connections when an older answer arrives late', async () => {
    vi.useFakeTimers()
    const slow = deferred<Conn[]>()
    const fast = deferred<Conn[]>()
    const getConnections = vi
      .spyOn(api, 'getConnections')
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValue([makeConn('new', 'new.example.com')])

    render(
      <BowelProvider>
        <ActivityPage />
      </BowelProvider>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    // The second reading is not asked for while the first is still in flight,
    // so an older answer can never land on top of a newer one.
    expect(getConnections).toHaveBeenCalledTimes(1)

    await act(async () => {
      slow.resolve([makeConn('old', 'old.example.com')])
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText(/old\.example\.com/)).toBeInTheDocument()

    // The next reading brings the newer list.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })
    expect(screen.getByText(/new\.example\.com/)).toBeInTheDocument()
    expect(screen.queryByText(/old\.example\.com/)).toBeNull()
  })

  it('counts a log line once, even when it arrives twice', async () => {
    vi.useFakeTimers()
    const getLogs = vi.spyOn(api, 'getLogs')
    getLogs.mockResolvedValueOnce([makeLog(1, '第一条'), makeLog(2, '第二条')])
    getLogs.mockResolvedValueOnce([makeLog(2, '第二条'), makeLog(3, '第三条')])

    render(
      <BowelProvider>
        <ActivityPage />
      </BowelProvider>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })

    // The logs tab is what reads them.
    await act(async () => {
      screen.getByRole('button', { name: /内核日志/ }).click()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText('第一条')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(screen.getByText('第三条')).toBeInTheDocument()

    // The line that came twice is shown once.
    expect(screen.getAllByText('第二条')).toHaveLength(1)
  })

  it('never lets the log cursor go backwards', async () => {
    vi.useFakeTimers()
    const getLogs = vi.spyOn(api, 'getLogs')
    getLogs.mockResolvedValueOnce([makeLog(10, '十条')])
    getLogs.mockResolvedValueOnce([makeLog(4, '四条')])
    getLogs.mockResolvedValueOnce([makeLog(12, '十二条')])

    render(
      <BowelProvider>
        <ActivityPage />
      </BowelProvider>,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    await act(async () => {
      screen.getByRole('button', { name: /内核日志/ }).click()
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText('十条')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })

    // The cursor stays at the highest number it has seen.
    expect(getLogs.mock.calls[1][0]).toBe(10)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(getLogs.mock.calls[2][0]).toBe(10)
  })

  it('shows the recent switch and subscription events with their times', async () => {
    vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket)
    vi.spyOn(api, 'getConnections').mockResolvedValue([])
    vi.spyOn(api, 'getLogs').mockResolvedValue([])

    render(
      <BowelProvider>
        <ActivityPage />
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
            {
              time: at(12, 30),
              kind: 'provider',
              name: '订阅 A',
              added: 2,
              removed: 1,
            },
          ],
        },
      })
    })

    await act(async () => {
      screen.getByRole('button', { name: /最近事件/ }).click()
    })

    expect(screen.getByText(/自动切换：新加坡 01 → 东京 01/)).toBeInTheDocument()
    expect(screen.getByText(/订阅「订阅 A」已更新/)).toBeInTheDocument()
    expect(screen.getByText('12:34').tagName).toBe('TIME')
    expect(screen.getByText('12:30').tagName).toBe('TIME')
  })

  it('explains why plugin events are not in the kernel log', async () => {
    vi.spyOn(api, 'getConnections').mockResolvedValue([])
    vi.spyOn(api, 'getLogs').mockResolvedValue([])

    render(
      <BowelProvider>
        <ActivityPage />
      </BowelProvider>,
    )

    await act(async () => {
      screen.getByRole('button', { name: /内核日志/ }).click()
    })

    expect(screen.getByText(/内核日志只包含 mihomo 内核输出/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /查看最近事件/ })).toBeInTheDocument()
  })
})
