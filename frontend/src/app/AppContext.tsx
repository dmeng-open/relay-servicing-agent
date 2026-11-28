import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RelayApi } from '../api/client'
import type { Principal, ServerMeta, Session } from '../api/types'
import { AppCtx } from './context'

export function AppProvider({ api, children }: { api: RelayApi; children: ReactNode }) {
  const [meta, setMeta] = useState<ServerMeta | null>(null)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [principal, setPrincipal] = useState<Principal | null>(null)
  const sessions = useRef(new Map<string, Promise<Session>>())

  useEffect(() => {
    api.meta().then(setMeta, (err: unknown) => setMetaError(err instanceof Error ? err.message : 'Backend unavailable'))
  }, [api])

  const sessionFor = useCallback(
    (principalId: string) => {
      const cached = sessions.current.get(principalId)
      if (cached) return cached
      const pending = api.demoLogin(principalId)
      sessions.current.set(principalId, pending)
      pending.catch(() => sessions.current.delete(principalId))
      return pending
    },
    [api],
  )

  const value = useMemo(() => ({ api, meta, metaError, sessionFor, principal, setPrincipal }), [api, meta, metaError, sessionFor, principal])
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}
