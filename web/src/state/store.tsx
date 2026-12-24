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

/** What the backend says about the whole state; it changes rarely. */
interface BowelSnapshotValue {
  snapshot: Snapshot | null
  diagnostics: Diagnostics | null
  updateInfo: WebUpdateCheck | null
  setUpdateInfo: (info: WebUpdateCheck | null) => void
}

/** What flows by itself, every second; it changes all the time. */
interface BowelTickValue {
  tick: Tick | null
  history: TrafficPoint[]
  connected: boolean
}

/** What the reader does; it changes when they do something. */
interface BowelActionsValue {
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

interface BowelContextValue extends BowelSnapshotValue, BowelTickValue, BowelActionsValue {}

const BowelSnapshotContext = createContext<BowelSnapshotValue | null>(null)
const BowelTickContext = createContext<BowelTickValue | null>(null)
const BowelActionsContext = createContext<BowelActionsValue | null>(null)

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
      const snap = await api.getSnapshot()
      setSnapshot(snap)
      setAuthStatus(null)
      return true
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthStatus(err.status)
      }
      return false
    }
  }, [])

  // The diagnostics are a help, not the app: they are fetched on their own,
  // so that one that fails does not hold the snapshot back.
  const refreshDiagnostics = useCallback(async () => {
    try {
      const diag = await api.getDiagnostics()
      setDiagnostics(diag)
      return true
    } catch {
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
    let loadTimer: number | undefined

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

    // The backend may not be listening yet (the service is still starting),
    // so the first load is retried with a growing wait until it answers.
    const load = (attempt: number) => {
      void refresh().then((ok) => {
        if (closed) return
        if (!ok) {
          const wait = Math.min(1000 * 2 ** attempt, 15000)
          loadTimer = window.setTimeout(() => load(attempt + 1), wait)
          return
        }
        connect()
        void refreshDiagnostics()
        diagTimer = window.setInterval(() => {
          if (!closed) void refreshDiagnostics()
        }, 15000)
      })
    }
    load(0)

    return () => {
      closed = true
      window.clearTimeout(timer)
      window.clearTimeout(loadTimer)
      window.clearInterval(diagTimer)
      ws?.close()
    }
  }, [refresh, refreshDiagnostics, authNonce])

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
        const snap = await api.getSnapshot()
        setSnapshot(snap)
        void refreshDiagnostics()
        setAuthStatus(null)
        setAuthNonce((n) => n + 1)
        notify('验证成功')
      } catch (err) {
        setStoredToken(prev)
        notify(err instanceof Error ? err.message : '验证失败', true)
      }
    },
    [notify, refreshDiagnostics],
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

  const refreshBoth = useCallback(async () => {
    await Promise.all([refresh(), refreshDiagnostics()])
  }, [refresh, refreshDiagnostics])

  // The three parts are kept apart, so that a reader of the snapshot does not
  // wake up again for every tick that goes by.
  const snapshotValue = useMemo<BowelSnapshotValue>(
    () => ({
      snapshot,
      diagnostics,
      updateInfo,
      setUpdateInfo,
    }),
    [snapshot, diagnostics, updateInfo, setUpdateInfo],
  )

  const tickValue = useMemo<BowelTickValue>(
    () => ({
      tick,
      history,
      connected,
    }),
    [tick, history, connected],
  )

  const actionsValue = useMemo<BowelActionsValue>(
    () => ({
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
      refresh: refreshBoth,
    }),
    [
      authStatus,
      busy,
      tab,
      theme,
      toggleTheme,
      toast,
      notify,
      submitToken,
      runAction,
      refreshBoth,
    ],
  )

  return (
    <BowelSnapshotContext.Provider value={snapshotValue}>
      <BowelTickContext.Provider value={tickValue}>
        <BowelActionsContext.Provider value={actionsValue}>{children}</BowelActionsContext.Provider>
      </BowelTickContext.Provider>
    </BowelSnapshotContext.Provider>
  )
}

/** The whole state, for the few places that need it all. */
export function useBowel(): BowelContextValue {
  const snapshot = useBowelSnapshot()
  const tick = useBowelTick()
  const actions = useBowelActions()
  return { ...snapshot, ...tick, ...actions }
}

/** The state of the whole application, as the backend last reported it. */
export function useBowelSnapshot(): BowelSnapshotValue {
  const ctx = useContext(BowelSnapshotContext)
  if (!ctx) throw new Error('useBowelSnapshot must be used inside BowelProvider')
  return ctx
}

/** What flows by itself: the traffic now, and whether the stream is up. */
export function useBowelTick(): BowelTickValue {
  const ctx = useContext(BowelTickContext)
  if (!ctx) throw new Error('useBowelTick must be used inside BowelProvider')
  return ctx
}

/** What the reader does. */
export function useBowelActions(): BowelActionsValue {
  const ctx = useContext(BowelActionsContext)
  if (!ctx) throw new Error('useBowelActions must be used inside BowelProvider')
  return ctx
}
