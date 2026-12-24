import React, { useState } from 'react'
import { IssueModal } from './components/IssueModal'
import { Titlebar } from './components/Titlebar'
import { Toast } from './components/Toast'
import { ActivityPage } from './pages/ActivityPage'
import { HomePage } from './pages/HomePage'
import { ProvidersPage } from './pages/ProvidersPage'
import { RoutesPage } from './pages/RoutesPage'
import { SettingsPage } from './pages/SettingsPage'
import { BowelProvider, useBowel } from './state/store'

const TokenGate: React.FC = () => {
  const { authStatus, submitToken } = useBowel()
  const [val, setVal] = useState('')
  if (!authStatus) return null
  return (
    <div className="backdrop">
      <div className="modal" style={{ maxWidth: 420 }}>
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
        {tab === 'activity' && <ActivityPage />}
        {tab === 'providers' && <ProvidersPage />}
        {tab === 'settings' && <SettingsPage />}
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
