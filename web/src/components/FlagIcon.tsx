import React from 'react'

const flagModules = import.meta.glob('../../../assets/flags/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const flagMap: Record<string, string> = {}
for (const [key, url] of Object.entries(flagModules)) {
  const m = key.match(/([a-z0-9-]+)\.svg$/i)
  if (m) {
    flagMap[m[1].toLowerCase()] = url
  }
}

export const FlagIcon: React.FC<{ code?: string; emoji?: string; large?: boolean }> = ({
  code,
  emoji,
  large = false,
}) => {
  const c = (code || '').trim().toLowerCase()
  const src = c ? flagMap[c] : undefined
  if (src) {
    return <img src={src} alt={c.toUpperCase()} className={large ? 'flag-svg lg' : 'flag-svg'} />
  }
  if (emoji) {
    return <span style={{ fontSize: large ? 22 : 14, lineHeight: 1 }}>{emoji}</span>
  }
  return <span className="badge">{c ? c.toUpperCase() : 'NET'}</span>
}
