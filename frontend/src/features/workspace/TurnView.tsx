import type { Outcome } from '../../api/types'
import { Alert, Badge, Button, Spinner } from '../../components/ui'
import { ApprovalCard } from './ApprovalCard'
import { EvidenceCard } from './EvidenceCard'
import type { ApprovalState, Turn } from './useConversation'

const OUTCOME: Record<Outcome, { label: string; tone: 'emerald' | 'amber' | 'rose' }> = {
  answered: { label: 'Answered with evidence', tone: 'emerald' },
  clarify: { label: 'Needs clarification', tone: 'amber' },
  handoff: { label: 'Handed off to a specialist', tone: 'rose' },
}

interface Props {
  turn: Turn
  approvals: Record<string, ApprovalState>
  canApprove: boolean
  onApprove: (proposalId: string, hash: string) => void
  onRetry: (message: string) => void
  onPick: (message: string) => void
  onInspect: (turnId: string) => void
  selected: boolean
}

export function TurnView({ turn, approvals, canApprove, onApprove, onRetry, onPick, onInspect, selected }: Props) {
  const view = turn.view
  const running = view && (view.status === 'queued' || view.status === 'running')
  const currentTool = view?.tools.findLast((call) => call.status === 'running')
  const result = view?.result
  const evidence = view?.evidence ?? []
  const refs = result?.evidence_refs ?? []
  const cited = refs.flatMap((ref) => evidence.filter((e) => e.source_id === ref))
  const shown = result ? cited : evidence
  const otherCount = evidence.length - shown.length
  const indexOf = (sourceId: string) => refs.indexOf(sourceId) + 1

  return (
    <li className="space-y-3">
      <div className="ml-auto max-w-[85%] rounded-lg bg-teal-700 px-3 py-2 text-sm text-white" aria-label="You said">
        {turn.message}
      </div>
      <div className="max-w-full space-y-3 rounded-lg border border-slate-200 bg-white p-4" aria-label="Relay response" aria-busy={Boolean(running)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {result ? <Badge tone={OUTCOME[result.outcome].tone}>{OUTCOME[result.outcome].label}</Badge> : <span />}
          {view && (
            <button
              type="button"
              onClick={() => onInspect(turn.id)}
              aria-pressed={selected}
              className={`rounded px-2 py-1 text-xs underline underline-offset-2 ${selected ? 'bg-slate-100 text-slate-900' : 'text-teal-800 hover:bg-slate-100'}`}
            >
              View trace ({view.tools.length} tool calls)
            </button>
          )}
        </div>

        {!view && !turn.startError && <Spinner label="Starting run…" />}
        {running && <Spinner label={currentTool ? `Investigating · ${currentTool.tool}` : 'Investigating…'} />}

        {turn.startError && (
          <Alert tone="rose" title="The request did not complete">
            <p>{turn.startError}</p>
            <Button variant="secondary" className="mt-2" onClick={() => onRetry(turn.message)}>
              Retry
            </Button>
          </Alert>
        )}

        {view?.status === 'failed' && view.error && (
          <Alert tone={view.error.code === 'cancelled' ? 'amber' : 'rose'} title={view.error.code === 'cancelled' ? 'Run cancelled' : 'Run failed'}>
            <p>{view.error.message}</p>
            <Button variant="secondary" className="mt-2" onClick={() => onRetry(turn.message)}>
              Retry
            </Button>
          </Alert>
        )}

        {result && (
          <div className="space-y-3 text-sm">
            <p className="text-[15px] leading-relaxed text-slate-900">
              {result.summary}
              {result.evidence_refs.map((ref) => (
                <a key={ref} href={`#evidence-${ref}`} className="ml-1 align-super text-xs font-semibold text-teal-700 underline" title={ref}>
                  [{indexOf(ref) || '?'}]
                </a>
              ))}
            </p>
            {result.clarify_options.length > 0 && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a loan">
                {result.clarify_options.map((option) => (
                  <Button key={option.loan_id} variant="secondary" onClick={() => onPick(`This is about loan ${option.loan_id}.`)}>
                    {option.label}
                  </Button>
                ))}
              </div>
            )}
            {result.next_steps.length > 0 && (
              <div>
                <p className="font-medium text-slate-800">Next steps</p>
                <ul className="ml-5 list-disc text-slate-700">
                  {result.next_steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.uncertainty && (
              <p className="rounded bg-amber-50 px-3 py-2 text-amber-950">
                <span className="font-medium">What is uncertain. </span>
                {result.uncertainty}
              </p>
            )}
          </div>
        )}

        {shown.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              {result ? 'Cited evidence from account tools' : 'Records read so far'}
            </p>
            <div className="grid gap-2 md:grid-cols-2">
              {shown.map((item, i) => (
                <EvidenceCard key={item.source_id} item={item} index={result ? indexOf(item.source_id) : i + 1} />
              ))}
            </div>
          </div>
        )}
        {result && otherCount > 0 && (
          <p className="text-xs text-slate-500">
            {otherCount} other record{otherCount === 1 ? '' : 's'} read but not cited. See the trace.
          </p>
        )}

        {view?.proposal && (
          <ApprovalCard
            proposal={view.proposal}
            state={approvals[view.proposal.id]}
            canApprove={canApprove}
            onApprove={() => view.proposal && onApprove(view.proposal.id, view.proposal.payload_hash)}
          />
        )}
      </div>
    </li>
  )
}
