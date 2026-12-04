import { createContext, useContext } from 'react'

/** Opens the app's one "Raise a request" panel (RaiseRequestProvider in App.tsx). */
export const RaiseRequestContext = createContext<{ openRaiseRequest: () => void } | null>(null)

export function useRaiseRequest() {
  const ctx = useContext(RaiseRequestContext)
  if (!ctx) throw new Error('useRaiseRequest must be used inside RaiseRequestProvider')
  return ctx
}
