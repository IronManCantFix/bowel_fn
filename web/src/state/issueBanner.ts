import type { Issue } from '../types/bowel'

export const DISMISSED_ISSUES_KEY = 'bowel_dismissed_issues'
export const HIDE_ISSUE_BANNER_KEY = 'bowel_hide_issue_banner'

export function issueKey(issue: Pick<Issue, 'level' | 'text' | 'action'>): string {
  return `${issue.level || ''}|${issue.text || ''}|${issue.action || ''}`
}

export function shouldShowIssueBanner(
  issue: Issue | null | undefined,
  hideBanner: boolean,
  dismissedKeys: string[],
): boolean {
  if (!issue || hideBanner) return false
  return !dismissedKeys.includes(issueKey(issue))
}

export function loadDismissedIssues(): string[] {
  try {
    const raw = localStorage.getItem(DISMISSED_ISSUES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string')
    }
  } catch {
    // ignore storage errors
  }
  return []
}

export function saveDismissedIssues(keys: string[]): void {
  try {
    // Keep the most recent 50 keys to avoid unbounded growth.
    localStorage.setItem(DISMISSED_ISSUES_KEY, JSON.stringify(keys.slice(-50)))
  } catch {
    // ignore storage errors
  }
}

export function loadHideIssueBanner(): boolean {
  try {
    return localStorage.getItem(HIDE_ISSUE_BANNER_KEY) === '1'
  } catch {
    return false
  }
}

export function saveHideIssueBanner(hide: boolean): void {
  try {
    if (hide) localStorage.setItem(HIDE_ISSUE_BANNER_KEY, '1')
    else localStorage.removeItem(HIDE_ISSUE_BANNER_KEY)
  } catch {
    // ignore storage errors
  }
}
