import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { BowelProvider, useBowelSnapshot, useBowelTick } from './store'
import { api } from '../api/client'
import { makeSnapshot, makeDiagnostics } from '../test/fixtures'

/** A WebSocket that never says anything, so that the tests are about the rest. */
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
}

function Probe() {
  const { snapshot } = useBowelSnapshot()
  const { connected } = useBowelTick()
  return (
    <div>
      <span data-testid="version">{snapshot?.version ?? 'none'}</span>
      <span data-testid="connected">{connected ? 'yes' : 'no'}</span>
    </div>
  )
}

describe('the store when the backend is not there yet', () => {
  beforeEach(() => {
    FakeSocket.instances = []
    vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('keeps trying until the backend answers, and then connects', async () => {
    vi.useFakeTimers()
    const getSnapshot = vi
      .fn()
      .mockRejectedValueOnce(new Error('connection refused'))
      .mockRejectedValueOnce(new Error('connection refused'))
      .mockResolvedValue(makeSnapshot({ version: '1.2.3' }))
    vi.spyOn(api, 'getSnapshot').mockImplementation(getSnapshot)
    vi.spyOn(api, 'getDiagnostics').mockResolvedValue(makeDiagnostics())

    render(
      <BowelProvider>
        <Probe />
      </BowelProvider>,
    )

    // The first attempt failed; the store must not give up on it.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(getSnapshot).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('version')).toHaveTextContent('none')

    // The next attempt is scheduled with a growing wait.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(getSnapshot).toHaveBeenCalledTimes(2)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(screen.getByTestId('version')).toHaveTextContent('1.2.3')

    // With the backend answering, the live stream is opened.
    expect(FakeSocket.instances.length).toBe(1)
  })

  it('shows the state even when the diagnostics fail', async () => {
    vi.spyOn(api, 'getSnapshot').mockResolvedValue(makeSnapshot({ version: '9.9.9' }))
    vi.spyOn(api, 'getDiagnostics').mockRejectedValue(new Error('no diagnostics'))

    render(
      <BowelProvider>
        <Probe />
      </BowelProvider>,
    )

    // The diagnostics are a help; their failure does not hold the app back.
    await waitFor(() => expect(screen.getByTestId('version')).toHaveTextContent('9.9.9'))
  })

  it('does not connect the live stream while the backend is still refusing', async () => {
    vi.useFakeTimers()
    vi.spyOn(api, 'getSnapshot').mockRejectedValue(new Error('connection refused'))
    vi.spyOn(api, 'getDiagnostics').mockResolvedValue(makeDiagnostics())

    render(
      <BowelProvider>
        <Probe />
      </BowelProvider>,
    )

    await vi.waitFor(() => expect(api.getSnapshot).toHaveBeenCalled())
    expect(FakeSocket.instances.length).toBe(0)
  })
})
