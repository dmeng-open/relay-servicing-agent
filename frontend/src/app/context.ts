import { createContext, useContext, useEffect, useState } from 'react'
import type { RelayApi } from '../api/client'
import type { Principal, ServerMeta, Session } from '../api/types'

export interface AppContextValue {
  api: RelayApi
  meta: ServerMeta | null
  metaError: string | null
  sessionFor: (principalId: string) => Promise<Session>
  /** The demo person the current page acts as, shown in the sidebar account card. */
  principal: Principal | null
  setPrincipal: (principal: Principal | null) => void
}

export const AppCtx = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppCtx)
  if (!value) throw new Error('useApp outside AppProvider')
  return value
}

type SessionState = { principalId: string; session: Session | null; error: string | null }

export function useSession(principalId: string | null) {
  const { sessionFor, setPrincipal } = useApp()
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
  const session = current?.session ?? null
  useEffect(() => {
    if (session) setPrincipal(session.principal)
  }, [session, setPrincipal])
  return { session, error: current?.error ?? null }
}
