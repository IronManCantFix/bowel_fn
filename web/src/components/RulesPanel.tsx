import React, { useState } from 'react'
import { api } from '../api/client'
import { useBowelActions, useBowelSnapshot } from '../state/store'
import type { UserRule } from '../types/bowel'
import { DEFAULT_RULE_KIND, RULE_KINDS } from '../pages/routesHelpers'

export const RulesPanel: React.FC = () => {
  const { snapshot } = useBowelSnapshot()
  const { runAction, busy } = useBowelActions()
  const routes = snapshot?.routes ?? []
  const rules = snapshot?.settings?.rules ?? []
  const ruleSets = snapshot?.ruleSets ?? {}

  const [kind, setKind] = useState<UserRule['kind']>(DEFAULT_RULE_KIND)
  const [value, setValue] = useState('')
  const [route, setRoute] = useState(routes[0]?.id || 'default')
  const [note, setNote] = useState('')

  const [rsSource, setRsSource] = useState('')
  const [rsGroup, setRsGroup] = useState(routes[0]?.id || 'default')

  const routeName = (id: string) => routes.find((r) => r.id === id)?.name || id

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="card">
        <div className="card-head">
          <div>
            <div className="kicker">自定义规则</div>
            <div style={{ fontSize: 13, marginTop: 2 }} className="muted">
              按域名、关键字或 IP 段优先分流，共 {rules.length} 条自定义规则（总规则数 {snapshot?.ruleCount ?? 0}）
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!value.trim()) return
            void runAction(
              () => api.addRule({ kind, value: value.trim(), route, note: note.trim() || undefined }),
              '规则已添加',
            ).then((res) => {
              if (res) {
                setValue('')
                setNote('')
              }
            })
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}
        >
          <select
            className="select"
            aria-label="规则类型"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            {RULE_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ flex: '1 1 200px' }}
            aria-label="规则匹配值"
            placeholder="例如 openai.com 或 10.0.0.0/8"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <select
            className="select"
            aria-label="规则目标路由"
            value={route}
            onChange={(e) => setRoute(e.target.value)}
          >
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                → {r.name}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ width: 140 }}
            aria-label="规则备注"
            placeholder="备注（可选）"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button type="submit" className="btn primary" disabled={busy || !value.trim()}>
            添加规则
          </button>
        </form>

        {rules.length === 0 ? (
          <div className="muted" style={{ fontSize: 13 }}>
            还没有添加自定义规则。你也可以在「活动」页直接点击某条连接一键建规则。
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>类型</th>
                  <th>匹配值</th>
                  <th>目标路由</th>
                  <th>备注</th>
                  <th style={{ width: 80 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((r, i) => (
                  <tr key={`${r.kind}-${r.value}-${i}`}>
                    <td>
                      <span className="badge mono">{r.kind}</span>
                    </td>
                    <td className="mono">{r.value}</td>
                    <td>{routeName(r.route)}</td>
                    <td className="muted">{r.note || '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn sm danger"
                        disabled={busy}
                        onClick={() => void runAction(() => api.removeRule(r), '已删除规则')}
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <div className="kicker">远程规则集（Rule Sets）</div>
            <div style={{ fontSize: 13, marginTop: 2 }} className="muted">
              导入外部规则集 URL 并挂载到指定路由组
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!rsSource.trim()) return
            void runAction(() => api.importRuleSet(rsSource.trim(), rsGroup), '规则集已导入').then((res) => {
              if (res) setRsSource('')
            })
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}
        >
          <input
            className="input"
            style={{ flex: '1 1 260px' }}
            aria-label="规则集地址"
            placeholder="https://... (.yaml / .mrs / .list)"
            value={rsSource}
            onChange={(e) => setRsSource(e.target.value)}
          />
          <select
            className="select"
            aria-label="规则集挂载的路由组"
            value={rsGroup}
            onChange={(e) => setRsGroup(e.target.value)}
          >
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                → {r.name}
              </option>
            ))}
          </select>
          <button type="submit" className="btn primary" disabled={busy || !rsSource.trim()}>
            导入规则集
          </button>
        </form>

        {Object.keys(ruleSets).length === 0 ? (
          <div className="muted" style={{ fontSize: 13 }}>
            当前尚未导入外部规则集。
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>规则条数</th>
                  <th>状态</th>
                  <th style={{ width: 90 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(ruleSets).map(([id, rs]) => (
                  <tr key={id}>
                    <td className="mono">{id}</td>
                    <td className="num">{rs.count}</td>
                    <td>
                      {rs.error ? (
                        <span className="badge error">{rs.error}</span>
                      ) : (
                        <span className="badge good">已就绪</span>
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn sm"
                        disabled={busy}
                        onClick={() => void runAction(() => api.updateRuleSet(id), '规则集已更新')}
                      >
                        更新
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
