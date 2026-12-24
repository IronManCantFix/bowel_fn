import { describe, it, expect } from 'vitest'
import { issueKey, shouldShowIssueBanner } from './issueBanner'

const warnIssue = {
  level: 'warn',
  text: '未开启本机接管',
  action: 'settings',
  label: '前往设置',
}

const errorIssue = {
  level: 'error',
  text: '订阅更新失败',
  action: 'providers',
  label: '查看订阅',
}

describe('issueBanner', () => {
  it('shows banner when issue exists and is neither hidden nor dismissed', () => {
    expect(shouldShowIssueBanner(warnIssue, false, [])).toBe(true)
    expect(shouldShowIssueBanner(null, false, [])).toBe(false)
  })

  it('hides banner when globally disabled', () => {
    expect(shouldShowIssueBanner(warnIssue, true, [])).toBe(false)
    expect(shouldShowIssueBanner(errorIssue, true, [])).toBe(false)
  })

  it('hides only dismissed issue while allowing new issues to surface', () => {
    const dismissed = [issueKey(warnIssue)]
    expect(shouldShowIssueBanner(warnIssue, false, dismissed)).toBe(false)
    expect(shouldShowIssueBanner(errorIssue, false, dismissed)).toBe(true)
  })
})
