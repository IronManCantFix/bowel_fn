import React, { useState } from 'react'
import { IssueModal } from './components/IssueModal'
import { Modal } from './components/Modal'
import { Titlebar } from './components/Titlebar'
import { Toast } from './components/Toast'
import { ActivityPage } from './pages/ActivityPage'
import { HomePage } from './pages/HomePage'
import { ProvidersPage } from './pages/ProvidersPage'
import { RoutesPage } from './pages/RoutesPage'
import { SettingsPage } from './pages/SettingsPage'
import {
  issueKey,
  loadDismissedIssues,
  loadHideIssueBanner,
  saveDismissedIssues,
  saveHideIssueBanner,
  shouldShowIssueBanner,
} from './state/issueBanner'
import { BowelProvider, useBowelActions, useBowelSnapshot } from './state/store'

const TokenGate: React.FC = () => {
  const { authStatus, submitToken } = useBowelActions()
  const [val, setVal] = useState('')
  if (!authStatus) return null
  return (
    <Modal open onClose={() => undefined} title={authStatus === 403 ? '仅限局域网访问' : '访问验证'} width="min(420px, 100%)">
      <div>
        <div className="modal-head">
          <h3 className="modal-title">{authStatus === 403 ? '仅限局域网访问' : '访问验证'}</h3>
        </div>
        {authStatus === 403 ? (
          <p className="muted" style={{ fontSize: 13, margin: 0, lineHeight: 1.6 }}>
            当前通过公网或非私网地址访问独立端口，且服务端未配置 <code className="mono">BOWEL_WEB_TOKEN</code>。请通过飞牛桌面入口访问，或在插件环境变量中配置{' '}
            <code className="mono">BOWEL_WEB_TOKEN</code> 后重试。
          </p>
        ) : (
          <>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              当前独立端口已开启访问保护，请输入 <code className="mono">BOWEL_WEB_TOKEN</code> 后继续。
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submitToken(val)
              }}
              style={{ display: 'flex', gap: 8 }}
            >
              <input
                className="input"
                style={{ flex: 1 }}
                type="password"
                aria-label="访问 Token"
                placeholder="输入访问 Token"
                value={val}
                onChange={(e) => setVal(e.target.value)}
              />
              <button type="submit" className="btn primary">
                登录
              </button>
            </form>
          </>
        )}
      </div>
    </Modal>
  )
}

const Shell: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { tab, setTab } = useBowelActions()
  const [issuesOpen, setIssuesOpen] = useState(false)
  const [dismissedIssues, setDismissedIssues] = useState<string[]>(() => loadDismissedIssues())
  const [hideBanner, setHideBanner] = useState<boolean>(() => loadHideIssueBanner())

  const issue = snapshot?.issue
  const showBanner = shouldShowIssueBanner(issue, hideBanner, dismissedIssues)

  const handleDismissCurrent = () => {
    if (!issue) return
    const k = issueKey(issue)
    setDismissedIssues((prev) => {
      if (prev.includes(k)) return prev
      const next = [...prev, k]
      saveDismissedIssues(next)
      return next
    })
  }

  const handleToggleHideBanner = (nextHide: boolean) => {
    setHideBanner(nextHide)
    saveHideIssueBanner(nextHide)
  }

  const handleRestoreDismissed = () => {
    setDismissedIssues([])
    saveDismissedIssues([])
  }

  return (
    <div className="app-shell">
      <Titlebar onOpenIssues={() => setIssuesOpen(true)} />

      {showBanner && issue && (
        <div className={issue.level === 'warn' ? 'breaking warn' : 'breaking'}>
          <span className="breaking-tag">{issue.level === 'warn' ? '提醒' : '故障'}</span>
          <span>{issue.text}</span>
          <button
            type="button"
            className="breaking-act"
            onClick={() => {
              if (issue.action === 'providers') setTab('providers')
              else if (issue.action === 'activity') setTab('activity')
              else setIssuesOpen(true)
            }}
          >
            {issue.label || '查看详情'}
          </button>
          <button
            type="button"
            className="breaking-close"
            title="关闭此提醒（可在右上角状态栏随时查看）"
            aria-label="关闭此提醒"
            onClick={handleDismissCurrent}
          >
            ×
          </button>
        </div>
      )}

      <main className="main-content">
        {tab === 'home' && <HomePage />}
        {tab === 'routes' && <RoutesPage />}
        {tab === 'activity' && <ActivityPage />}
        {tab === 'providers' && <ProvidersPage />}
        {tab === 'settings' && <SettingsPage />}
      </main>

      <IssueModal
        open={issuesOpen}
        onClose={() => setIssuesOpen(false)}
        hideBanner={hideBanner}
        onToggleHideBanner={handleToggleHideBanner}
        hasDismissed={dismissedIssues.length > 0}
        onRestoreDismissed={handleRestoreDismissed}
      />
      <TokenGate />
      <Toast />
    </div>
  )
}

export const App: React.FC = () => (
  <BowelProvider>
    <Shell />
  </BowelProvider>
)

export default App
