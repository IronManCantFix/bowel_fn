import React, { useState } from 'react'
import { api } from '../api/client'
import { formatBytes } from '../state/format'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import { Modal } from '../components/Modal'

function formatExpire(ts: number): string {
  if (!ts) return '长期有效'
  const d = new Date(ts * 1000)
  return d.toLocaleDateString('zh-CN')
}

export const ProvidersPage: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy, notify, refresh } = useBowelActions()
  const providers = snapshot?.providers ?? []

  const [addOpen, setAddOpen] = useState(false)
  const [addMode, setAddMode] = useState<'url' | 'file'>('url')
  const [input, setInput] = useState('')
  const [name, setName] = useState('')
  const [fileName, setFileName] = useState('config.yaml')
  const [fileContent, setFileContent] = useState('')

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (addMode === 'url') {
      if (!input.trim()) return
      const res = await runAction(() => api.addProvider(input.trim(), name.trim()), '订阅已添加')
      if (res) {
        setInput('')
        setName('')
        setAddOpen(false)
        await refresh()
      }
    } else {
      if (!fileContent.trim()) return
      const res = await runAction(() => api.uploadProvider(fileName, fileContent), '配置文件已导入')
      if (res) {
        setFileContent('')
        setAddOpen(false)
        await refresh()
      }
    }
  }

  return (
    <div className="page-wrap">
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="kicker">订阅与节点源（Providers）</div>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
            共 {providers.length} 个订阅源，合计 {snapshot?.nodes?.length ?? 0} 个可用节点
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn"
            disabled={busy || providers.length === 0}
            onClick={() => void runAction(() => api.updateAllProviders(), '全部订阅已更新')}
          >
            更新全部
          </button>
          <button type="button" className="btn primary" onClick={() => setAddOpen(true)}>
            + 添加订阅 / 配置
          </button>
        </div>
      </div>

      {providers.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '42px 20px' }}>
          <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>还没有任何订阅源</div>
          <div className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
            支持 Clash/mihomo 订阅链接、单条节点分享链接（ss / vmess / vless / trojan / hysteria2）或本地 YAML 配置文件。
          </div>
          <button type="button" className="btn primary" onClick={() => setAddOpen(true)}>
            添加第一个订阅
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {providers.map((p) => {
            const used = p.usage ? p.usage.upload + p.usage.download : 0
            const total = p.usage?.total || 0
            const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0
            return (
              <div key={p.id} className="card" style={{ display: 'grid', gap: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button
                      type="button"
                      className={p.enabled ? 'switch on' : 'switch'}
                      disabled={busy}
                      aria-label={`启用 ${p.name}`}
                      role="switch"
                      aria-checked={!!p.enabled}
                      onClick={() =>
                        void runAction(
                          () => api.toggleProvider(p.id, !p.enabled),
                          p.enabled ? `已停用 ${p.name}` : `已启用 ${p.name}`,
                        )
                      }
                    />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 15 }}>{p.name}</strong>
                        <span className="badge">{p.kind}</span>
                        <span className="badge num">{p.nodes} 节点</span>
                        {p.warn && <span className="badge warn">{p.warn}</span>}
                        {p.error && <span className="badge error">更新异常</span>}
                      </div>
                      <div className="muted mono" style={{ fontSize: 11.5, marginTop: 2 }}>
                        {p.source}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    {p.kind === 'subscription' && (
                      <select
                        className="select"
                        style={{ height: 28, fontSize: 12 }}
                        aria-label={`${p.name} 的自动更新周期`}
                        value={p.autoUpdateMinutes}
                        disabled={busy}
                        onChange={(e) =>
                          void runAction(
                            () => api.setProviderAutoUpdate(p.id, Number(e.target.value)),
                            '已更新自动拉取周期',
                          )
                        }
                      >
                        <option value={0}>不自动更新</option>
                        <option value={360}>每 6 小时</option>
                        <option value={720}>每 12 小时</option>
                        <option value={1440}>每天</option>
                      </select>
                    )}
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busy}
                      onClick={() => void runAction(() => api.updateProvider(p.id), `已更新 ${p.name}`)}
                    >
                      更新
                    </button>
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busy}
                      onClick={() => void runAction(() => api.testProvider(p.id), `已测速 ${p.name}`)}
                    >
                      测速
                    </button>
                    {(p.routing?.groups || 0) > 0 && (
                      <button
                        type="button"
                        className={p.routing.inUse ? 'btn sm primary' : 'btn sm'}
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () => api.setRoutingSource(p.routing.inUse ? '' : p.id, false),
                            p.routing.inUse ? '已切回 Bowel 路由' : `已使用 ${p.name} 自带路由`,
                          )
                        }
                      >
                        {p.routing.inUse ? '正在使用自带路由' : '用自带路由'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn sm"
                      disabled={busy}
                      onClick={() => {
                        const next = window.prompt('输入新的订阅名称', p.name)
                        if (next && next.trim() && next.trim() !== p.name) {
                          void runAction(() => api.renameProvider(p.id, next.trim()), '已重命名')
                        }
                      }}
                    >
                      改名
                    </button>
                    <button
                      type="button"
                      className="btn sm danger"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm(`确定删除订阅「${p.name}」吗？`)) {
                          void runAction(() => api.deleteProvider(p.id), `已删除 ${p.name}`)
                        }
                      }}
                    >
                      删除
                    </button>
                  </div>
                </div>

                {p.error && (
                  <div style={{ color: 'var(--signal)', fontSize: 12 }}>
                    最近错误：{p.error}
                  </div>
                )}

                {p.usage && total > 0 && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }} className="num">
                      <span>
                        已用 {formatBytes(used)} / {formatBytes(total)} ({pct}%)
                      </span>
                      <span className="muted">到期：{formatExpire(p.usage.expire)}</span>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        background: 'var(--paper2)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: pct > 90 ? 'var(--signal)' : pct > 75 ? 'var(--warn)' : 'var(--good)',
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Add Provider Modal */}
      {addOpen && (
        <Modal open onClose={() => setAddOpen(false)} title="添加订阅或配置文件">
          <div>
            <div className="modal-head">
              <h3 className="modal-title">添加订阅或配置文件</h3>
              <button type="button" className="btn sm" onClick={() => setAddOpen(false)}>
                关闭
              </button>
            </div>

            <div className="pill-group" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={addMode === 'url' ? 'pill-opt on' : 'pill-opt'}
                onClick={() => setAddMode('url')}
              >
                订阅链接 / 节点链接
              </button>
              <button
                type="button"
                className={addMode === 'file' ? 'pill-opt on' : 'pill-opt'}
                onClick={() => setAddMode('file')}
              >
                上传 YAML 配置
              </button>
            </div>

            <form onSubmit={(e) => void handleAdd(e)} style={{ display: 'grid', gap: 12 }}>
              {addMode === 'url' ? (
                <>
                  <input
                    className="input"
                    aria-label="订阅名称"
                    placeholder="订阅名称（可选，留空自动识别）"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <textarea
                    className="textarea mono"
                    rows={4}
                    aria-label="订阅地址或节点链接"
                    placeholder="粘贴 https:// 订阅地址，或 ss:// vless:// trojan:// hysteria2:// 节点链接"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    required
                  />
                </>
              ) : (
                <>
                  <input
                    type="file"
                    accept=".yaml,.yml,.txt"
                    aria-label="选择配置文件"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      setFileName(f.name)
                      f.text()
                        .then(setFileContent)
                        .catch(() => notify('读取文件失败', true))
                    }}
                  />
                  <textarea
                    className="textarea mono"
                    rows={6}
                    aria-label="配置文件内容"
                    placeholder="或直接粘贴 Clash / mihomo YAML 配置内容"
                    value={fileContent}
                    onChange={(e) => setFileContent(e.target.value)}
                    required
                  />
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setAddOpen(false)}>
                  取消
                </button>
                <button type="submit" className="btn primary" disabled={busy}>
                  {busy ? '导入中…' : '确认添加'}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      )}
    </div>
  )
}
