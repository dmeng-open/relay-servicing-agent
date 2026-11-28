import { useMemo, type ReactNode } from 'react'
import { ShieldTick } from '@untitledui/icons'
import { EmptyState } from '@/components/application/empty-state/empty-state'
import { outcomeStatus, recordStatus, runStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import { formatCents, formatDate, formatDateTime } from '../../components/format'
import { groupRecords, parseRecord, type SourceRecord } from '../financial/records'
import type { Turn } from './useConversation'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-secondary py-5 last:border-0">
      <h3 className="text-xs font-semibold text-tertiary">{title}</h3>
      {children}
    </section>
  )
}

function Row({ label, value, sub, badge }: { label: ReactNode; value?: ReactNode; sub?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-primary">{label}</p>
        {sub && <p className="text-xs text-tertiary">{sub}</p>}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {value && <p className="text-sm font-semibold text-primary tabular-nums">{value}</p>}
        {badge}
      </div>
    </div>
  )
}

/** Everything any run in this conversation read, newest copy of each record. Nothing here is fetched separately. */
export function AccountPanel({ turns }: { turns: Turn[] }) {
  const records = useMemo(() => {
    const latest = new Map<string, SourceRecord>()
    for (const turn of turns) for (const e of turn.view?.evidence ?? []) latest.set(e.source_id, parseRecord(e))
    return [...latest.values()]
  }, [turns])
  const g = groupRecords(records)
  const last = turns.at(-1)?.view ?? null
  const accountCount = g.loans.length + g.refunds.length + g.schedules.length + g.payments.length

  return (
    <div className="flex flex-col px-5">
      <div className="pt-5 pb-1">
        <h2 className="text-md font-semibold text-primary">Account</h2>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-tertiary">
          <ShieldTick className="size-3.5 text-fg-success-secondary" aria-hidden />
          Only records Relay read in this conversation
        </p>
      </div>

      {last && (
        <Section title="Latest investigation">
          <Row
            label={last.result ? outcomeStatus(last.result.outcome).label : last.status === 'failed' ? 'Stopped' : 'In progress'}
            sub={`${last.tools.length} record lookup${last.tools.length === 1 ? '' : 's'}`}
            badge={<StatusBadge look={runStatus(last.status)} />}
          />
        </Section>
      )}

      {accountCount === 0 ? (
        <div className="py-10">
          <EmptyState size="sm">
            <EmptyState.Header>
              <EmptyState.FeaturedIcon icon={ShieldTick} color="gray" />
            </EmptyState.Header>
            <EmptyState.Content>
              <EmptyState.Title>No account records yet</EmptyState.Title>
              <EmptyState.Description>Your balance, payments and refunds appear here once Relay reads them to answer a question.</EmptyState.Description>
            </EmptyState.Content>
          </EmptyState>
        </div>
      ) : (
        <>
          {g.loans.length > 0 && (
            <Section title={g.loans.length === 1 ? 'Loan' : 'Loans'}>
              {g.loans.map((l) => (
                <Row
                  key={l.sourceId}
                  label={l.merchant}
                  sub={`Loan ${l.loanId} · of ${formatCents(l.principalCents, l.currency)}`}
                  value={formatCents(l.balanceCents, l.currency)}
                  badge={<span className="text-xs text-tertiary">outstanding</span>}
                />
              ))}
            </Section>
          )}
          {g.schedules.length > 0 && (
            <Section title="Next payment">
              {g.schedules.map((s) => (
                <Row
                  key={s.sourceId}
                  label={`Due ${formatDate(s.dueAt)}`}
                  sub={s.remainingInstallments !== null ? `${s.remainingInstallments} installment${s.remainingInstallments === 1 ? '' : 's'} left · loan ${s.loanId}` : `Loan ${s.loanId}`}
                  value={formatCents(s.amountCents, s.currency)}
                  badge={<StatusBadge look={recordStatus(s.status)} />}
                />
              ))}
            </Section>
          )}
          {g.refunds.length > 0 && (
            <Section title="Refunds">
              {g.refunds.map((r) => (
                <Row
                  key={r.sourceId}
                  label="Refund"
                  sub={`Updated ${formatDate(r.updatedAt)} · loan ${r.loanId}`}
                  value={formatCents(r.amountCents, r.currency)}
                  badge={<StatusBadge look={recordStatus(r.status)} />}
                />
              ))}
            </Section>
          )}
          {g.payments.length > 0 && (
            <Section title="Recent charges">
              {g.payments.map((p) => (
                <Row
                  key={p.sourceId}
                  label={formatDateTime(p.occurredAt)}
                  sub={`Loan ${p.loanId}`}
                  value={formatCents(p.amountCents, p.currency)}
                  badge={<StatusBadge look={recordStatus(p.status)} />}
                />
              ))}
            </Section>
          )}
        </>
      )}

      {g.policies.length > 0 && (
        <Section title="Policies referenced">
          <ul className="flex flex-col gap-2">
            {g.policies.map((p) => (
              <li key={p.sourceId} className="text-sm text-secondary">
                {p.title}
                {p.trust === 'third_party' && <span className="text-xs text-warning-primary"> · third-party</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {records.length > 0 && (
        <details className="py-5">
          <summary className="cursor-pointer text-xs font-semibold text-tertiary hover:text-secondary">Record details</summary>
          <ul className="mt-3 flex flex-col gap-2">
            {records.map((r) => (
              <li key={r.sourceId} className="text-xs text-tertiary">
                <span className="font-mono text-secondary">{r.sourceId}</span> · read {formatDateTime(r.observedAt)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
