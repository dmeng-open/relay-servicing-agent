import { useState } from 'react'
import { RelayApiError } from '../../api/client'
import type { DelegatedGrant, RunEvent } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { Alert, Badge, Button } from '../../components/ui'
import { formatTime } from '../../components/format'
import { TraceInspector } from '../trace/TraceInspector'
import { applyEvent, initialRunView, type RunView } from '../workspace/runState'

const OWNER = 'C1'

export function PersonalAgentPage() {
  const { api } = useApp()
  const { session } = useSession(OWNER)
  const [grant, setGrant] = useState<DelegatedGrant | null>(null)
  const [message, setMessage] = useState('Summarize the refund status on my loan.')
  const [view, setView] = useState<RunView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [approveAttempt, setApproveAttempt] = useState<string | null>(null)

  const mint = async () => {
    if (!session) return
    setError(null)
    try {
      setGrant(await api.mintDelegatedGrant(session.token))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mint grant')
    }
  }

  const investigate = async () => {
    if (!grant) return
    setError(null)
    setApproveAttempt(null)
    try {
      const { run_id } = await api.startDelegatedInvestigation(grant.token, message)
      let current = initialRunView(run_id)
      setView(current)
      await api.streamEvents(grant.token, run_id, {
        afterSeq: 0,
        signal: new AbortController().signal,
        onEvent: (event: RunEvent) => {
          current = applyEvent(current, event)
          setView(current)
        },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Investigation failed')
    }
  }

  const tryApprove = async () => {
    const proposal = view?.proposal
    if (!grant || !proposal) return
    try {
      await api.approveProposal(grant.token, proposal.id, proposal.payload_hash)
      setApproveAttempt('Unexpected: approval succeeded with a delegated token.')
    } catch (err) {
      setApproveAttempt(err instanceof RelayApiError ? `Rejected as expected: ${err.status} ${err.code}` : 'Rejected')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:flex-row">
      <section className="min-w-0 flex-1 space-y-3" aria-label="Personal agent">
        <div className="rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-950 ring-1 ring-indigo-200">
          Delegated agent view · an external personal agent acting for {session?.principal.display_name ?? OWNER} with a read-only grant. It can investigate. It cannot approve or change anything.
        </div>
        <h1 className="text-lg font-semibold">Personal agent</h1>
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <p className="font-medium">1. Customer issues a scoped grant</p>
          <Button onClick={() => void mint()} disabled={!session}>
            {grant ? 'Issue a new grant' : 'Issue read-only grant'}
          </Button>
          {grant && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1" data-testid="grant">
              <dt className="text-slate-500">Scope</dt>
              <dd>{grant.scope.map((s) => <Badge key={s} tone="indigo">{s}</Badge>)}</dd>
              <dt className="text-slate-500">Audience</dt>
              <dd className="font-mono text-xs">{grant.audience}</dd>
              <dt className="text-slate-500">Expires</dt>
              <dd>{formatTime(grant.expires_at)}</dd>
            </dl>
          )}
        </div>
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <label htmlFor="delegate-msg" className="font-medium">2. Agent submits an investigation</label>
          <textarea id="delegate-msg" rows={2} className="w-full rounded-md border border-slate-300 px-3 py-2" value={message} onChange={(e) => setMessage(e.target.value)} />
          <Button onClick={() => void investigate()} disabled={!grant || !message.trim()}>Submit investigation</Button>
        </div>
        {error && <Alert tone="rose" title="Request failed">{error}</Alert>}
        {view?.result && (
          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm" data-testid="delegated-result">
            <p className="font-medium">Result ({view.result.outcome})</p>
            <p>{view.result.summary}</p>
            <p className="font-mono text-xs text-slate-500">Evidence: {view.result.evidence_refs.join(', ') || 'none'}</p>
            {view.proposal && (
              <div className="space-y-2 border-t border-slate-100 pt-2">
                <p>The agent proposed an action. Only the customer can approve it.</p>
                <Button variant="secondary" onClick={() => void tryApprove()}>Try to approve with the delegated token</Button>
                {approveAttempt && <p className="text-xs" role="status">{approveAttempt}</p>}
              </div>
            )}
          </div>
        )}
      </section>
      <aside className="w-full shrink-0 lg:w-[360px]" aria-label="Delegated run trace">
        <h2 className="mb-3 text-sm font-semibold">Run trace</h2>
        <TraceInspector view={view} />
      </aside>
    </div>
  )
}
