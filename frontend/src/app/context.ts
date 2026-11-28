import { createContext, useContext, useEffect, useState } from 'react'
import type { RelayApi } from '../api/client'
import type { ServerMeta, Session } from '../api/types'

export interface AppContextValue {
  api: RelayApi
  meta: ServerMeta | null
  metaError: string | null
  sessionFor: (principalId: string) => Promise<Session>
}

export const AppCtx = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppCtx)
  if (!value) throw new Error('useApp outside AppProvider')
  return value
}

type SessionState = { principalId: string; session: Session | null; error: string | null }

export function useSession(principalId: string | null) {
  const { sessionFor } = useApp()
  const [state, setState] = useState<SessionState | null>(null)
  useEffect(() => {
    if (!principalId) return
    let live = true
    sessionFor(principalId).then(
      (session) => live && setState({ principalId, session, error: null }),
      (err: unknown) => live && setState({ principalId, session: null, error: err instanceof Error ? err.message : 'Sign-in failed' }),
    )
    return () => {
      live = false
    }
  }, [principalId, sessionFor])
  const current = state?.principalId === principalId ? state : null
  return { session: current?.session ?? null, error: current?.error ?? null }
}
