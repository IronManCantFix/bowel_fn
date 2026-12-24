import React, { useState } from 'react'
import { IssueModal } from './components/IssueModal'
import { Titlebar } from './components/Titlebar'
import { Toast } from './components/Toast'
import { HomePage } from './pages/HomePage'
import { RoutesPage } from './pages/RoutesPage'
import { BowelProvider, useBowel } from './state/store'

const TokenGate: React.FC = () => {
  const { authRequired, submitToken } = useBowel()
  const [val, setVal] = useState('')
  if (!authRequired) return null
  return (
    <div className="backdrop">
      <div className="modal" style={{ maxWidth: 400 }}>
        <div className="modal-head">
          <h3 className="modal-title">访问验证</h3>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          当前独立端口已开启访问保护（或来自非内网地址），请输入 BOWEL_WEB_TOKEN 后继续。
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
            placeholder="输入访问 Token"
            value={val}
            onChange={(e) => setVal(e.target.value)}
          />
          <button type="submit" className="btn primary">
            登录
          </button>
        </form>
      </div>
    </div>
  )
}

const Shell: React.FC = () => {
  const { snapshot, tab, setTab } = useBowel()
  const [issuesOpen, setIssuesOpen] = useState(false)

  const issue = snapshot?.issue

  return (
    <div className="app-shell">
      <Titlebar onOpenIssues={() => setIssuesOpen(true)} />

      {issue && (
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
        </div>
      )}

      <main className="main-content">
        {tab === 'home' && <HomePage />}
        {tab === 'routes' && <RoutesPage />}
        {tab !== 'home' && tab !== 'routes' && (
          <div className="page-wrap">
            <div className="card">
              <div className="kicker">{tab.toUpperCase()}</div>
              <p className="muted" style={{ marginBottom: 0 }}>
                正在加载视图…
              </p>
            </div>
          </div>
        )}
      </main>

      <IssueModal open={issuesOpen} onClose={() => setIssuesOpen(false)} />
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
