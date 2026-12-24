import React from 'react'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import { Modal } from './Modal'

export interface IssueModalProps {
  open: boolean
  onClose: () => void
  hideBanner: boolean
  onToggleHideBanner: (hide: boolean) => void
  hasDismissed: boolean
  onRestoreDismissed: () => void
}

export const IssueModal: React.FC<IssueModalProps> = ({
  open,
  onClose,
  hideBanner,
  onToggleHideBanner,
  hasDismissed,
  onRestoreDismissed,
}) => {
  const { snapshot, diagnostics } = useBowelSnapshot()
  const { setTab } = useBowelActions()

  const issues = [
    ...(snapshot?.issue ? [snapshot.issue] : []),
    ...(snapshot?.more ?? []),
  ]

  return (
    <Modal open={open} onClose={onClose} title="运行状态与 NAS 诊断">
      <div>
        <div className="modal-head">
          <h3 className="modal-title">运行状态与 NAS 诊断</h3>
          <button type="button" className="btn sm" onClick={onClose}>
            关闭
          </button>
        </div>

        <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span className="muted">内核状态</span>
            <span className="mono">
              {snapshot?.core?.state || 'stopped'} {snapshot?.core?.version || ''}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span className="muted">运行权限 / TUN 设备</span>
            <span>
              <span className={diagnostics?.isRoot ? 'badge good' : 'badge warn'}>
                {diagnostics?.isRoot ? 'root' : '非 root'}
              </span>{' '}
              <span className={diagnostics?.tunDevice ? 'badge good' : 'badge warn'}>
                {diagnostics?.tunDevice ? '/dev/net/tun 就绪' : '缺少 /dev/net/tun'}
              </span>
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span className="muted">53 端口（旁路由 DNS）</span>
            <span className={diagnostics?.port53Busy ? 'badge error' : 'badge good'}>
              {diagnostics?.port53Busy ? '已被占用' : '可用'}
            </span>
          </div>
          {diagnostics?.port53Busy && diagnostics.port53Detail && (
            <div className="card" style={{ padding: '10px 12px', fontSize: 12 }}>
              <div style={{ fontWeight: 600, color: 'var(--signal)', marginBottom: 4 }}>53 端口冲突详情</div>
              <div className="mono" style={{ wordBreak: 'break-all' }}>
                {diagnostics.port53Detail}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <div className="kicker">异常与提醒（{issues.length}）</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={!hideBanner}
                onChange={(e) => onToggleHideBanner(!e.target.checked)}
              />
              <span className="muted">顶部显示提醒条</span>
            </label>
            {!hideBanner && hasDismissed && (
              <button type="button" className="btn sm" onClick={onRestoreDismissed}>
                恢复已关闭
              </button>
            )}
          </div>
        </div>
        {issues.length === 0 ? (
          <div className="muted" style={{ fontSize: 13 }}>
            当前无异常告警。
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {issues.map((iss, idx) => (
              <div key={idx} className="card" style={{ padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={iss.level === 'error' ? 'badge error' : 'badge warn'}>
                    {iss.level === 'error' ? '错误' : '警告'}
                  </span>
                  <strong style={{ fontSize: 13 }}>{iss.text}</strong>
                </div>
                {iss.detail && (
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {iss.detail}
                  </div>
                )}
                {iss.action && (
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => {
                        if (iss.action === 'providers') setTab('providers')
                        else if (iss.action === 'activity') setTab('activity')
                        else setTab('settings')
                        onClose()
                      }}
                    >
                      {iss.label || '前往处理'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
