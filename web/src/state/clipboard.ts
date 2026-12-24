export interface CopyTextDeps {
  clipboard?: { writeText: (text: string) => Promise<void> }
  execFallback?: (text: string) => boolean
}

function browserExecCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.top = '-9999px'
  ta.style.left = '-9999px'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.focus()
  ta.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  } finally {
    document.body.removeChild(ta)
  }
  return ok
}

export async function copyText(text: string, deps?: CopyTextDeps): Promise<boolean> {
  const clip = deps && 'clipboard' in deps ? deps.clipboard : typeof navigator !== 'undefined' ? navigator.clipboard : undefined
  if (clip && typeof clip.writeText === 'function') {
    try {
      await clip.writeText(text)
      return true
    } catch {
      // Fall through to execCommand fallback (common on non-HTTPS LAN origins).
    }
  }
  const fallback = deps?.execFallback ?? browserExecCopy
  return fallback(text)
}
