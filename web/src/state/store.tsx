import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, api, getStoredToken, resolveWsUrl, setStoredToken } from '../api/client'
import type { Diagnostics, PageTab, Snapshot, Tick, WebUpdateCheck } from '../types/bowel'
import { appendTrafficPoint, type TrafficPoint } from './format'

const UPDATE_CACHE_KEY = 'bowel_update_check_cache_v1'
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

function readCachedUpdate(currentVersion?: string): WebUpdateCheck | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts?: number; info?: WebUpdateCheck }
    if (!parsed.ts || !parsed.info) return null
    if (Date.now() - parsed.ts > UPDATE_CACHE_TTL_MS) return null
    if (currentVersion && parsed.info.current && parsed.info.current !== currentVersion) return null
    return parsed.info
  } catch {
    return null
  }
}

function writeCachedUpdate(info: WebUpdateCheck | null): void {
  try {
    if (!info) {
      localStorage.removeItem(UPDATE_CACHE_KEY)
      return
    }
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify({ ts: Date.now(), info }))
  } catch {
    // ignore storage failures
  }
}

export interface ToastState {
  message: string
  error?: boolean
}

interface BowelContextValue {
  snapshot: Snapshot | null
  tick: Tick | null
  diagnostics: Diagnostics | null
  updateInfo: WebUpdateCheck | null
  setUpdateInfo: (info: WebUpdateCheck | null) => void
  history: TrafficPoint[]
  connected: boolean
  authStatus: 401 | 403 | null
  authRequired: boolean
  busy: boolean
  tab: PageTab
  setTab: (tab: PageTab) => void
  theme: 'light' | 'dark'
  toggleTheme: () => void
  toast: ToastState | null
  notify: (message: string, isError?: boolean) => void
  submitToken: (token: string) => Promise<void>
  runAction: <T>(fn: () => Promise<T>, okMessage?: string) => Promise<T | undefined>
  refresh: () => Promise<void>
}

const BowelContext = createContext<BowelContextValue | null>(null)

function resolveTheme(appearance?: string): 'light' | 'dark' {
  if (appearance === 'dark') return 'dark'
  if (appearance === 'light') return 'light'
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

export const BowelProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [tick, setTick] = useState<Tick | null>(null)
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null)
  const [updateInfo, setUpdateInfoState] = useState<WebUpdateCheck | null>(() => readCachedUpdate())
  const [history, setHistory] = useState<TrafficPoint[]>([])
  const updateCheckedRef = useRef(false)

  const setUpdateInfo = useCallback((info: WebUpdateCheck | null) => {
    setUpdateInfoState(info)
    writeCachedUpdate(info)
  }, [])
  const [connected, setConnected] = useState(false)
  const [authStatus, setAuthStatus] = useState<401 | 403 | null>(null)
  const [authNonce, setAuthNonce] = useState(0)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<PageTab>('home')
  const [localTheme, setLocalTheme] = useState<'light' | 'dark' | null>(null)
  const [toast, setToast] = useState<ToastState | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const theme = useMemo<'light' | 'dark'>(
    () => localTheme ?? resolveTheme(snapshot?.settings?.appearance),
    [localTheme, snapshot?.settings?.appearance],
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, error: isError })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), isError ? 4200 : 2400)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [snap, diag] = await Promise.all([api.getSnapshot(), api.getDiagnostics()])
      setSnapshot(snap)
      setDiagnostics(diag)
      setAuthStatus(null)
      return true
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthStatus(err.status)
      }
      return false
    }
  }, [])

  // Initial load + WebSocket live stream with exponential backoff reconnect.
  useEffect(() => {
    let closed = false
    let ws: WebSocket | null = null
    let retryMs = 1000
    let timer: number | undefined
    let diagTimer: number | undefined

    const connect = () => {
      if (closed) return
      try {
        ws = new WebSocket(resolveWsUrl('api/ws'))
      } catch {
        timer = window.setTimeout(connect, retryMs)
        return
      }
      ws.onopen = () => {
        setConnected(true)
        setAuthStatus(null)
        retryMs = 1000
      }
      ws.onmessage = (ev) => {
        try {
          const frame = JSON.parse(ev.data as string) as { type: string; data?: unknown }
          if (frame.type === 'snapshot' && frame.data) {
            setSnapshot(frame.data as Snapshot)
          } else if (frame.type === 'tick' && frame.data) {
            const t = frame.data as Tick
            setTick(t)
            setHistory((prev) => appendTrafficPoint(prev, { down: t.down || 0, up: t.up || 0, ts: Date.now() }))
          }
        } catch {
          // ignore malformed frames
        }
      }
      ws.onclose = () => {
        setConnected(false)
        if (!closed) {
          timer = window.setTimeout(connect, retryMs)
          retryMs = Math.min(retryMs * 2, 10000)
        }
      }
      ws.onerror = () => {
        ws?.close()
      }
    }

    void refresh().then((ok) => {
      if (closed || !ok) return
      connect()
      diagTimer = window.setInterval(() => {
        if (!closed) {
          api.getDiagnostics().then(setDiagnostics).catch(() => {})
        }
      }, 15000)
    })

    return () => {
      closed = true
      window.clearTimeout(timer)
      window.clearInterval(diagTimer)
      ws?.close()
    }
  }, [refresh, authNonce])

  // Silent throttled update check once connected so the Titlebar can show an update badge.
  useEffect(() => {
    const ver = snapshot?.version
    if (!ver || updateCheckedRef.current) return
    updateCheckedRef.current = true
    const cached = readCachedUpdate(ver)
    if (cached) {
      setUpdateInfoState(cached)
      return
    }
    let alive = true
    api
      .checkUpdate()
      .then((info) => {
        if (alive) setUpdateInfo(info)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [snapshot?.version, setUpdateInfo])

  const submitToken = useCallback(
    async (token: string) => {
      const prev = getStoredToken()
      setStoredToken(token.trim())
      try {
        const [snap, diag] = await Promise.all([api.getSnapshot(), api.getDiagnostics()])
        setSnapshot(snap)
        setDiagnostics(diag)
        setAuthStatus(null)
        setAuthNonce((n) => n + 1)
        notify('验证成功')
      } catch (err) {
        setStoredToken(prev)
        notify(err instanceof Error ? err.message : '验证失败', true)
      }
    },
    [notify],
  )

  const runAction = useCallback(
    async <T,>(fn: () => Promise<T>, okMessage?: string): Promise<T | undefined> => {
      setBusy(true)
      try {
        const res = await fn()
        if (res && typeof res === 'object') {
          if ('routes' in res && 'settings' in res) {
            setSnapshot(res as unknown as Snapshot)
          } else if ('snapshot' in res && (res as { snapshot?: Snapshot }).snapshot) {
            setSnapshot((res as { snapshot: Snapshot }).snapshot)
          }
        }
        if (okMessage) notify(okMessage)
        return res
      } catch (err) {
        notify(err instanceof Error ? err.message : '操作失败', true)
        return undefined
      } finally {
        setBusy(false)
      }
    },
    [notify],
  )

  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setLocalTheme(next)
    api.updateSettings({ appearance: next }).then(setSnapshot).catch(() => {})
  }, [theme])

  const value: BowelContextValue = {
    snapshot,
    tick,
    diagnostics,
    updateInfo,
    setUpdateInfo,
    history,
    connected,
    authStatus,
    authRequired: authStatus !== null,
    busy,
    tab,
    setTab,
    theme,
    toggleTheme,
    toast,
    notify,
    submitToken,
    runAction,
    refresh: async () => {
      await refresh()
    },
  }

  return <BowelContext.Provider value={value}>{children}</BowelContext.Provider>
}

export function useBowel(): BowelContextValue {
  const ctx = useContext(BowelContext)
  if (!ctx) throw new Error('useBowel must be used inside BowelProvider')
  return ctx
}
