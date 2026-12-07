import { useState, useEffect } from 'react'
import { getSession, onAuthChange, type AuthSession } from '../lib/auth'

export function useAuth() {
  const [session, setSession] = useState<AuthSession | null | undefined>(undefined)

  useEffect(() => {
    let live = true
    getSession().then(s => { if (live) setSession(s) }).catch(() => { if (live) setSession(null) })
    const stop = onAuthChange(s => setSession(s))
    return () => { live = false; stop() }
  }, [])

  return session // undefined = checking, null = logged out, AuthSession = logged in
}
