import React from 'react'
import { useBowelActions, useBowelSnapshot, useBowelTick } from '../state/store'
import type { PageTab, State } from '../types/bowel'

const TABS: { id: PageTab; label: string }[] = [
  { id: 'home', label: '总控' },
  { id: 'routes', label: '路由' },
  { id: 'activity', label: '活动' },
  { id: 'providers', label: '订阅' },
  { id: 'settings', label: '设置' },
]

function stateLabel(state: State | undefined, short?: string): string {
  if (short) return short
  switch (state) {
    case 'ok':
      return '运行正常'
    case 'degraded':
      return '部分异常'
    case 'error':
      return '代理异常'
    default:
      return '未接管'
  }
}

export const Titlebar: React.FC<{ onOpenIssues: () => void }> = ({ onOpenIssues }) => {
  const { snapshot, diagnostics, updateInfo } = useBowelSnapshot()
  const { connected } = useBowelTick()
  const { tab, setTab, theme, toggleTheme } = useBowelActions()
  const state = snapshot?.state ?? 'off'
  const issueShort = snapshot?.issue?.short
  const hasProviderWarn = snapshot?.providers?.some((p) => p.warn || p.error)
  const hasUpdate = Boolean(updateInfo?.hasUpdate)

  return (
    <>
      <header className="titlebar">
        <div className="brand">
          <span className="brand-mark">B</span>
          <span>Bowel</span>
          <span className="brand-badge">fnOS {diagnostics?.arch || ''}</span>
        </div>

        <nav className="tabs" aria-label="主导航">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={tab === t.id ? 'tab on' : 'tab'}
              onClick={() => setTab(t.id)}
            >
              <span>{t.label}</span>
              {t.id === 'providers' && hasProviderWarn && <i className="dot" />}
              {t.id === 'settings' && hasUpdate && <i className="dot" title={`发现新版本 ${updateInfo?.tag || ''}`} />}
            </button>
          ))}
        </nav>

        <div className="tb-right">
          <button type="button" className="state-pill" onClick={onOpenIssues} title="查看状态与诊断">
            <i className={`state-dot ${connected ? state : 'error'}`} />
            <span>{connected ? stateLabel(state, issueShort) : '重连中'}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            title={theme === 'dark' ? '切换浅色纸墨' : '切换深色纸墨'}
            aria-label="切换明暗主题"
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </div>
      </header>

      <nav className="mobile-nav" aria-label="移动端导航">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'on' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'settings' && hasUpdate ? ' •' : ''}
          </button>
        ))}
      </nav>
    </>
  )
}
