import { useCallback, useEffect, useRef, useState } from 'react'
import { RelayApiError, type RelayApi } from '../../api/client'
import type { CaseResult, Session } from '../../api/types'
import { applyEvent, initialRunView, isTerminal, type RunView } from './runState'

export interface Turn {
  id: string
  message: string
  view: RunView | null
  startError: string | null
}

export interface ApprovalState {
  pending: boolean
  result: CaseResult | null
  error: string | null
}

const RECONNECT_ATTEMPTS = 3

function errorText(err: unknown) {
  if (err instanceof RelayApiError) return `${err.message} (${err.code}, request ${err.requestId})`
  return err instanceof Error ? err.message : 'Unexpected error'
}

export function useConversation(api: RelayApi, session: Session | null) {
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [turns, setTurns] = useState<Turn[]>([])
  const [approvals, setApprovals] = useState<Record<string, ApprovalState>>({})
  const [connection, setConnection] = useState<'idle' | 'streaming' | 'reconnecting'>('idle')
  const streamAbort = useRef<AbortController | null>(null)

  useEffect(() => {
    setConversationId(null)
    setTurns([])
    setApprovals({})
    return () => streamAbort.current?.abort()
  }, [session?.principal.id])

  const updateTurn = useCallback((turnId: string, fn: (turn: Turn) => Turn) => {
    setTurns((all) => all.map((turn) => (turn.id === turnId ? fn(turn) : turn)))
  }, [])

  const follow = useCallback(
    async (token: string, turnId: string, runId: string) => {
      const abort = new AbortController()
      streamAbort.current = abort
      let view: RunView = initialRunView(runId)
      const done = () => isTerminal(view.status)
      setConnection('streaming')
      for (let attempt = 0; attempt <= RECONNECT_ATTEMPTS && !abort.signal.aborted; attempt += 1) {
        try {
          await api.streamEvents(token, runId, {
            afterSeq: view.lastSeq,
            signal: abort.signal,
            onEvent: (event) => {
              view = applyEvent(view, event)
              const snapshot = view
              updateTurn(turnId, (turn) => ({ ...turn, view: snapshot }))
            },
          })
          if (done()) break
        } catch (err) {
          if (abort.signal.aborted) break
          if (err instanceof RelayApiError && err.status < 500) {
            updateTurn(turnId, (turn) => ({ ...turn, startError: errorText(err) }))
            break
          }
        }
        if (done() || abort.signal.aborted) break
        setConnection('reconnecting')
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)))
      }
      if (!done() && !abort.signal.aborted) {
        updateTurn(turnId, (turn) => ({ ...turn, startError: 'Lost connection to the run. Retry to ask again.' }))
      }
      setConnection('idle')
    },
    [api, updateTurn],
  )

  const send = useCallback(
    async (message: string) => {
      if (!session) return
      const turnId = crypto.randomUUID()
      setTurns((all) => [...all, { id: turnId, message, view: null, startError: null }])
      try {
        let convId = conversationId
        if (!convId) {
          convId = (await api.createConversation(session.token)).id
          setConversationId(convId)
        }
        const { run_id } = await api.startRun(session.token, convId, message)
        updateTurn(turnId, (turn) => ({ ...turn, view: initialRunView(run_id) }))
        await follow(session.token, turnId, run_id)
      } catch (err) {
        updateTurn(turnId, (turn) => ({ ...turn, startError: errorText(err) }))
      }
    },
    [api, session, conversationId, follow, updateTurn],
  )

  const cancel = useCallback(
    async (runId: string) => {
      if (!session) return
      try {
        await api.cancelRun(session.token, runId)
      } catch {
        streamAbort.current?.abort()
      }
    },
    [api, session],
  )

  const approve = useCallback(
    async (proposalId: string, payloadHash: string) => {
      if (!session) return
      setApprovals((all) => ({ ...all, [proposalId]: { pending: true, result: all[proposalId]?.result ?? null, error: null } }))
      try {
        const result = await api.approveProposal(session.token, proposalId, payloadHash)
        setApprovals((all) => ({ ...all, [proposalId]: { pending: false, result, error: null } }))
      } catch (err) {
        setApprovals((all) => ({ ...all, [proposalId]: { pending: false, result: all[proposalId]?.result ?? null, error: errorText(err) } }))
      }
    },
    [api, session],
  )

  const active = turns.find((turn) => turn.view && !isTerminal(turn.view.status) && !turn.startError) ?? null
  return { conversationId, turns, approvals, connection, active, send, cancel, approve }
}
