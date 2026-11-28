import { useMemo } from 'react'
import { ArrowRight, CheckVerified02, InfoCircle, UserCheck01 } from '@untitledui/icons'
import { Avatar } from '@/components/base/avatar/avatar'
import { Button } from '@/components/base/buttons/button'
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip'
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon'
import { Alert } from '@/components/relay/alert'
import { RelayMark } from '@/components/relay/wordmark'
import type { RunResult } from '../../api/types'
import { AccountEvidence, type Cite } from '../financial/AccountEvidence'
import { ApprovalCard } from '../financial/Approval'
import { InvestigationProgress } from '../financial/InvestigationProgress'
import { KnowledgeEvidence } from '../financial/KnowledgeEvidence'
import { citationNumbers, displayOrder, groupRecords, parseRecord, type SourceRecord } from '../financial/records'
import { sourceAnchor } from '../financial/SourceCard'
import type { ApprovalState, Turn as TurnModel } from './useConversation'

interface Props {
  turn: TurnModel
  customerInitials: string
  approval: ApprovalState | undefined
  canApprove: boolean
  onApprove: (proposalId: string, hash: string) => Promise<void>
  onRetry: (message: string) => void
  onPick: (message: string) => void
  onInspect: (turnId: string) => void
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Bring a cited source into view and flash its outline, so the reader sees which record backs the claim. */
function revealSource(anchor: string) {
  const el = document.getElementById(anchor)
  if (!el) return
  el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' })
  el.focus({ preventScroll: true })
  el.dataset.highlight = 'true'
  window.setTimeout(() => delete el.dataset.highlight, 1600)
}

function CitationChips({ numbers, records, anchor }: { numbers: Map<string, number>; records: Map<string, SourceRecord>; anchor: (id: string) => string }) {
  if (numbers.size === 0) return null
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {[...numbers].map(([ref, n]) => {
        const title = records.get(ref)?.title ?? 'Source'
        return (
          <Tooltip key={ref} title={title} placement="top">
            <TooltipTrigger
              aria-label={`Source ${n}: ${title}`}
              onPress={() => revealSource(anchor(ref))}
              className="inline-flex h-5 min-w-5 cursor-pointer items-center justify-center rounded-md bg-brand-secondary px-1 text-xs font-semibold text-brand-secondary tabular-nums outline-focus-ring hover:bg-brand-secondary_hover focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {n}
            </TooltipTrigger>
          </Tooltip>
        )
      })}
    </span>
  )
}

function AgentRow({ children, busy }: { children: React.ReactNode; busy: boolean }) {
  return (
    <div className="flex gap-3 md:gap-4" aria-label="Relay response" aria-busy={busy}>
      <RelayMark className="mt-0.5 hidden size-8 rounded-full sm:block" />
      <div className="flex min-w-0 flex-1 flex-col gap-5">{children}</div>
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-semibold text-tertiary">{children}</h3>
}

function Answer({ result, numbers, records, anchor }: { result: RunResult; numbers: Map<string, number>; records: Map<string, SourceRecord>; anchor: (id: string) => string }) {
  if (result.outcome === 'handoff')
    return (
      <div className="flex gap-4 rounded-xl bg-warning-primary p-4 ring-1 ring-warning-subtle ring-inset" data-testid="handoff-card">
        <FeaturedIcon icon={UserCheck01} color="warning" theme="light" size="md" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">Handed off to a specialist</p>
          <p className="mt-1 text-md leading-7 text-secondary">
            {result.summary}
            <CitationChips numbers={numbers} records={records} anchor={anchor} />
          </p>
        </div>
      </div>
    )
  return (
    <p className="text-md leading-7 text-primary">
      {result.summary}
      <CitationChips numbers={numbers} records={records} anchor={anchor} />
    </p>
  )
}

export function Turn({ turn, customerInitials, approval, canApprove, onApprove, onRetry, onPick, onInspect }: Props) {
  const view = turn.view
  const result = view?.result ?? null
  const live = view !== null && (view.status === 'queued' || view.status === 'running')

  const { records, cited, uncitedCount, numbers } = useMemo(() => {
    const all = new Map((view?.evidence ?? []).map((e) => [e.source_id, parseRecord(e)]))
    const refs = result?.evidence_refs ?? []
    const citedRecords = refs.flatMap((ref) => {
      const rec = all.get(ref)
      return rec ? [rec] : []
    })
    const grouped = groupRecords(citedRecords)
    return { records: all, cited: grouped, uncitedCount: all.size - citedRecords.length, numbers: citationNumbers(displayOrder(grouped), refs) }
  }, [view?.evidence, result])

  const anchor = (sourceId: string) => sourceAnchor(turn.id, sourceId)
  const cite: Cite = { anchor, number: (id) => numbers.get(id) }
  const accountCount = cited.loans.length + cited.refunds.length + cited.schedules.length + cited.payments.length + cited.unknown.length
  const proposal = view?.proposal ?? null
  const merchant = proposal
    ? [...records.values()].find((r) => r.kind === 'loan' && r.loanId === proposal.payload.loan_id)
    : undefined

  return (
    <li className="flex flex-col gap-6">
      <div className="flex justify-end gap-3">
        <p aria-label="You said" className="max-w-[85%] rounded-2xl rounded-tr-md bg-secondary px-4 py-2.5 text-md text-primary">
          {turn.message}
        </p>
        <span aria-hidden className="hidden sm:flex">
          <Avatar size="sm" initials={customerInitials} />
        </span>
      </div>

      <AgentRow busy={live || (!view && !turn.startError)}>
        {!view && !turn.startError && (
          <p role="status" className="text-sm font-medium text-secondary">
            Starting…
          </p>
        )}

        {turn.startError && (
          <Alert
            tone="error"
            title="Your question didn't go through"
            actions={
              <Button color="secondary" size="sm" onClick={() => onRetry(turn.message)}>
                Retry
              </Button>
            }
          >
            {turn.startError}
          </Alert>
        )}

        {view && live && <InvestigationProgress view={view} />}

        {view?.status === 'failed' && view.error && (
          <Alert
            tone={view.error.code === 'cancelled' ? 'warning' : 'error'}
            title={view.error.code === 'cancelled' ? 'You stopped this request' : 'Relay could not finish this request'}
            actions={
              <Button color="secondary" size="sm" onClick={() => onRetry(turn.message)}>
                Retry
              </Button>
            }
          >
            {view.error.message}
          </Alert>
        )}

        {result && (
          <>
            <Answer result={result} numbers={numbers} records={records} anchor={anchor} />

            {result.clarify_options.length > 0 && (
              <div role="group" aria-label="Choose a loan" className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {result.clarify_options.map((option) => (
                  <Button key={option.loan_id} color="secondary" size="md" iconTrailing={ArrowRight} onClick={() => onPick(`This is about loan ${option.loan_id}.`)}>
                    {option.label}
                  </Button>
                ))}
              </div>
            )}

            {(result.next_steps.length > 0 || result.uncertainty) && (
              <div className="grid gap-4 md:grid-cols-2">
                {result.next_steps.length > 0 && (
                  <div>
                    <SectionLabel>What you can do next</SectionLabel>
                    <ul className="mt-2 flex flex-col gap-2">
                      {result.next_steps.map((step) => (
                        <li key={step} className="flex gap-2 text-sm text-secondary">
                          <ArrowRight className="mt-0.5 size-4 shrink-0 text-fg-brand-secondary" aria-hidden />
                          {step}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.uncertainty && (
                  <div>
                    <SectionLabel>What isn&apos;t known yet</SectionLabel>
                    <p className="mt-2 flex gap-2 text-sm text-secondary">
                      <InfoCircle className="mt-0.5 size-4 shrink-0 text-fg-warning-secondary" aria-hidden />
                      {result.uncertainty}
                    </p>
                  </div>
                )}
              </div>
            )}

            {accountCount > 0 && (
              <section className="flex flex-col gap-3" aria-label="From your account">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionLabel>From your account</SectionLabel>
                  {result.outcome === 'answered' && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-success-primary">
                      <CheckVerified02 className="size-3.5" aria-hidden />
                      Every amount checked against these records
                    </span>
                  )}
                </div>
                <AccountEvidence sources={cited} cite={cite} />
              </section>
            )}

            {cited.policies.length > 0 && (
              <section className="flex flex-col gap-3" aria-label="Policies Relay used">
                <SectionLabel>Policies Relay used</SectionLabel>
                <KnowledgeEvidence policies={cited.policies} cite={cite} />
              </section>
            )}
          </>
        )}

        {proposal && (
          <ApprovalCard
            proposal={proposal}
            merchant={merchant?.kind === 'loan' ? merchant.merchant : undefined}
            state={approval}
            canApprove={canApprove}
            onApprove={() => onApprove(proposal.id, proposal.payload_hash)}
          />
        )}

        {view && !live && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-secondary pt-4">
            <InvestigationProgress view={view} />
            <div className="flex items-center gap-3">
              {result && uncitedCount > 0 && (
                <span className="text-xs text-quaternary">
                  {uncitedCount} more record{uncitedCount === 1 ? '' : 's'} read, not cited
                </span>
              )}
              <Button color="link-gray" size="sm" onClick={() => onInspect(turn.id)}>
                View trace
              </Button>
            </div>
          </div>
        )}
      </AgentRow>
    </li>
  )
}
