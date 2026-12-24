import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { BowelProvider } from '../state/store'
import { api } from '../api/client'
import { ActivityPage } from './ActivityPage'
import type { Conn, LogLine } from '../types/bowel'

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
})
