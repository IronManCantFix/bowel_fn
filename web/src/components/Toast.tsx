import React from 'react'
import { useBowel } from '../state/store'

export const Toast: React.FC = () => {
  const { toast } = useBowel()
  if (!toast) return null
  return <div className={toast.error ? 'toast error' : 'toast'}>{toast.message}</div>
}
