import { describe, it, expect, vi, afterEach } from 'vitest'
import { copyText } from './clipboard'

describe('copyText', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses navigator.clipboard.writeText when available and succeeds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const ok = await copyText('http://192.168.1.10:7899', {
      clipboard: { writeText },
    })
    expect(ok).toBe(true)
    expect(writeText).toHaveBeenCalledWith('http://192.168.1.10:7899')
  })

  it('falls back to execCommand when clipboard API fails on HTTP origin', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('NotAllowedError'))
    const execCopy = vi.fn().mockReturnValue(true)
    const ok = await copyText('secret-token', {
      clipboard: { writeText },
      execFallback: execCopy,
    })
    expect(ok).toBe(true)
    expect(execCopy).toHaveBeenCalledWith('secret-token')
  })

  it('returns false when both clipboard API and fallback fail', async () => {
    const ok = await copyText('abc', {
      clipboard: undefined,
      execFallback: () => false,
    })
    expect(ok).toBe(false)
  })
})
