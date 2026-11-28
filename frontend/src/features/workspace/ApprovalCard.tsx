import { useEffect, useState } from 'react'
import type { Proposal } from '../../api/types'
import { Alert, Badge, Button } from '../../components/ui'
import { formatTime } from '../../components/format'
import type { ApprovalState } from './useConversation'

export function ApprovalCard({
  proposal,
  state,
  canApprove,
  onApprove,
}: {
  proposal: Proposal
  state: ApprovalState | undefined
  canApprove: boolean
  onApprove: () => void
}) {
  const expired = useExpired(proposal.expires_at)
  const created = state?.result
  return (
    <section aria-label="Proposed action" className="rounded-lg border-2 border-teal-600 bg-white p-4 text-sm" data-testid="approval-card">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-semibold text-slate-900">Proposed action, needs your approval</h3>
        <Badge tone={created ? 'emerald' : expired ? 'rose' : 'amber'}>{created ? 'CREATED' : expired ? 'EXPIRED' : 'PROPOSED'}</Badge>
      </header>
      <p className="mb-2 text-slate-700">Nothing happens until you approve. Approving creates a servicing case only. It does not move money or change your loan.</p>
      <dl className="mb-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded bg-slate-50 p-3">
        <dt className="text-slate-500">Action</dt>
        <dd className="font-mono text-slate-900">{proposal.payload.action}</dd>
        <dt className="text-slate-500">Customer</dt>
        <dd className="font-mono text-slate-900">{proposal.payload.customer_id}</dd>
        <dt className="text-slate-500">Loan</dt>
        <dd className="font-mono text-slate-900">{proposal.payload.loan_id}</dd>
        <dt className="text-slate-500">Reason</dt>
        <dd className="text-slate-900">{proposal.payload.reason}</dd>
        <dt className="text-slate-500">Evidence</dt>
        <dd className="font-mono text-xs text-slate-900">{proposal.payload.evidence_refs.join(', ')}</dd>
        <dt className="text-slate-500">Expires</dt>
        <dd className="text-slate-900">{formatTime(proposal.expires_at)}</dd>
        <dt className="text-slate-500">Payload hash</dt>
        <dd className="truncate font-mono text-xs text-slate-600" title={proposal.payload_hash}>
          {proposal.payload_hash}
        </dd>
      </dl>
      {created && (
        <Alert tone="teal" title={created.replayed ? `Already created: case ${created.case_id}` : `Case ${created.case_id} created`}>
          {created.replayed ? 'Repeat approval returned the original case. No duplicate was created.' : 'A servicing specialist will follow up.'}
        </Alert>
      )}
      {state?.error && <Alert tone="rose" title="Approval failed">{state.error}</Alert>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={onApprove} disabled={!canApprove || expired || state?.pending}>
          {state?.pending ? 'Approving…' : created ? 'Approve again (replay test)' : 'Approve and create case'}
        </Button>
        {!canApprove && <span className="text-xs text-slate-600">This identity cannot approve actions.</span>}
      </div>
    </section>
  )
}

function useExpired(expiresAt: string) {
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const remaining = new Date(expiresAt).getTime() - Date.now()
    const timer = setTimeout(() => setExpired(true), Math.max(0, remaining))
    return () => clearTimeout(timer)
  }, [expiresAt])
  return expired
}
