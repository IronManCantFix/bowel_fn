import React from 'react'
import { useBowelActions } from '../state/store'

export const Toast: React.FC = () => {
  const { toast } = useBowelActions()
  if (!toast) return null
  return <div className={toast.error ? 'toast error' : 'toast'}>{toast.message}</div>
}
