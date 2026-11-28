import { Calendar, CheckCircle, CreditCard02, Database01, ReceiptCheck, RefreshCcw01 } from '@untitledui/icons'
import { ProgressBarBase } from '@/components/base/progress-indicators/progress-indicators'
import { recordStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import { cx } from '@/utils/cx'
import { formatCents, formatDate, formatDateTime } from '../../components/format'
import type { GroupedSources, LoanRecord, PaymentRecord, RefundRecord, ScheduleRecord, UnknownRecord } from './records'
import { CitationNumber, Figure, SourceCard } from './SourceCard'

export interface Cite {
  anchor: (sourceId: string) => string | undefined
  number: (sourceId: string) => number | undefined
}

const merchantFor = (loans: LoanRecord[], loanId: string) => loans.find((l) => l.loanId === loanId)?.merchant

/** The refund lifecycle has exactly the two statuses the domain stores: pending, then posted. */
function RefundLifecycle({ status }: { status: string }) {
  const posted = status.toUpperCase() === 'POSTED'
  const steps = [
    { label: 'Refund pending', done: true, current: !posted },
    { label: 'Refund posted to your balance', done: posted, current: posted },
  ]
  return (
    <ol className="mt-4 flex flex-col gap-0 sm:flex-row sm:items-center sm:gap-3" aria-label="Refund progress">
      {steps.map((step, i) => (
        <li key={step.label} className="flex items-center gap-2 sm:flex-1">
          <span
            className={cx(
              'flex size-5 shrink-0 items-center justify-center rounded-full ring-1 ring-inset',
              step.done ? 'bg-brand-solid ring-transparent' : 'bg-primary ring-secondary',
            )}
          >
            {step.done && <CheckCircle className="size-3.5 text-white" aria-hidden />}
          </span>
          <span className={cx('text-xs', step.current ? 'font-semibold text-primary' : step.done ? 'text-secondary' : 'text-quaternary')}>
            {step.label}
            {step.current && <span className="sr-only"> (current)</span>}
          </span>
          {i === 0 && <span aria-hidden className="hidden h-px flex-1 bg-border-secondary sm:block" />}
        </li>
      ))}
    </ol>
  )
}

export function RefundOverview({ refund, loans, cite }: { refund: RefundRecord; loans: LoanRecord[]; cite: Cite }) {
  const merchant = merchantFor(loans, refund.loanId)
  return (
    <SourceCard
      anchor={cite.anchor(refund.sourceId)}
      citation={cite.number(refund.sourceId)}
      label={`Refund of ${formatCents(refund.amountCents, refund.currency)}`}
      icon={RefreshCcw01}
      title="Refund"
      subtitle={merchant ? `${merchant} · loan ${refund.loanId}` : `Loan ${refund.loanId}`}
      status={<StatusBadge look={recordStatus(refund.status)} />}
    >
      <dl className="grid grid-cols-2 gap-4">
        <Figure label="Refund amount" value={formatCents(refund.amountCents, refund.currency)} emphasis />
        <Figure label="Last updated" value={formatDate(refund.updatedAt)} />
      </dl>
      <RefundLifecycle status={refund.status} />
    </SourceCard>
  )
}

export function PaymentSchedule({ schedule, loans, cite }: { schedule: ScheduleRecord; loans: LoanRecord[]; cite: Cite }) {
  const merchant = merchantFor(loans, schedule.loanId)
  return (
    <SourceCard
      anchor={cite.anchor(schedule.sourceId)}
      citation={cite.number(schedule.sourceId)}
      label={`Next payment of ${formatCents(schedule.amountCents, schedule.currency)}`}
      icon={Calendar}
      title="Next payment"
      subtitle={merchant ? `${merchant} · loan ${schedule.loanId}` : `Loan ${schedule.loanId}`}
      status={<StatusBadge look={recordStatus(schedule.status)} />}
    >
      <dl className="grid grid-cols-2 gap-4">
        <Figure label="Amount" value={formatCents(schedule.amountCents, schedule.currency)} emphasis />
        <Figure label="Due" value={formatDate(schedule.dueAt)} />
        {schedule.remainingInstallments !== null && <Figure label="Installments left" value={schedule.remainingInstallments} />}
      </dl>
    </SourceCard>
  )
}

export function LoanSummary({ loan, cite }: { loan: LoanRecord; cite: Cite }) {
  // The one derived number in the UI: two fields of the same verified record, shown as a ratio, not as "paid".
  const remaining = loan.principalCents > 0 ? Math.round((100 * loan.balanceCents) / loan.principalCents) : 0
  return (
    <SourceCard
      anchor={cite.anchor(loan.sourceId)}
      citation={cite.number(loan.sourceId)}
      label={`Loan ${loan.loanId}, ${loan.merchant}`}
      icon={CreditCard02}
      title={loan.merchant}
      subtitle={`Loan ${loan.loanId}`}
      status={<StatusBadge look={recordStatus(loan.status)} />}
    >
      <dl className="grid grid-cols-2 gap-4">
        <Figure label="Outstanding balance" value={formatCents(loan.balanceCents, loan.currency)} emphasis />
        <Figure label="Original amount" value={formatCents(loan.principalCents, loan.currency)} />
      </dl>
      <div className="mt-4">
        <ProgressBarBase value={remaining} className="h-1.5" />
        <p className="mt-1.5 text-xs text-tertiary">
          {formatCents(loan.balanceCents, loan.currency)} of {formatCents(loan.principalCents, loan.currency)} remaining
        </p>
      </div>
    </SourceCard>
  )
}

/** Charges side by side with their recorded status. The UI never labels a charge a duplicate; the checked answer does. */
export function TransactionComparison({ payments, loans, cite }: { payments: PaymentRecord[]; loans: LoanRecord[]; cite: Cite }) {
  const sorted = [...payments].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  const first = sorted[0]
  const merchant = first ? merchantFor(loans, first.loanId) : undefined
  return (
    <section aria-label="Charges compared" className="rounded-xl bg-secondary_subtle p-4 ring-1 ring-secondary ring-inset">
      <header className="mb-3 flex items-center gap-2">
        <ReceiptCheck className="size-4 text-fg-quaternary" aria-hidden />
        <h4 className="text-sm font-semibold text-primary">
          {sorted.length === 1 ? 'Charge on this loan' : `${sorted.length} charges on this loan`}
        </h4>
        {first && <span className="text-xs text-tertiary">{merchant ? `${merchant} · loan ${first.loanId}` : `Loan ${first.loanId}`}</span>}
      </header>
      <div className={cx('grid gap-3', sorted.length > 1 && '@md:grid-cols-2')}>
        {sorted.map((p, i) => (
          <article
            key={p.sourceId}
            id={cite.anchor(p.sourceId)}
            tabIndex={-1}
            aria-label={`Charge ${i + 1}: ${formatCents(p.amountCents, p.currency)}, ${recordStatus(p.status).label}`}
            className="scroll-mt-24 rounded-lg bg-primary p-4 shadow-xs ring-1 ring-secondary ring-inset outline-hidden data-[highlight=true]:ring-2 data-[highlight=true]:ring-brand"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-tertiary">Charge {i + 1}</span>
              <span className="flex items-center gap-2">
                <StatusBadge look={recordStatus(p.status)} />
                <CitationNumber n={cite.number(p.sourceId)} />
              </span>
            </div>
            <p className="mt-2 text-xl font-semibold text-primary tabular-nums">{formatCents(p.amountCents, p.currency)}</p>
            <p className="mt-0.5 text-xs text-tertiary">{formatDateTime(p.occurredAt)}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

const HIDDEN_FACTS = new Set(['currency', 'loan_id', 'refund_id', 'payment_id', 'schedule_id', 'policy_id', 'version'])

/** Safe fallback for a record the typed parser did not recognise: its facts as plain text, IDs hidden. */
export function FallbackEvidence({ record, cite }: { record: UnknownRecord; cite: Cite }) {
  const entries = Object.entries(record.evidence.facts).filter(([key]) => !HIDDEN_FACTS.has(key))
  return (
    <SourceCard anchor={cite.anchor(record.sourceId)} citation={cite.number(record.sourceId)} label={record.title} icon={Database01} title={record.title}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {entries.map(([key, value]) => (
          <Figure key={key} label={key.replace(/_/g, ' ')} value={value === null ? 'Not recorded' : String(value)} />
        ))}
      </dl>
    </SourceCard>
  )
}

/** Account records cited by one answer, laid out by what they mean rather than by tool. */
export function AccountEvidence({ sources, cite }: { sources: GroupedSources; cite: Cite }) {
  const { loans, refunds, schedules, payments, unknown } = sources
  const cards = [
    ...refunds.map((r) => <RefundOverview key={r.sourceId} refund={r} loans={loans} cite={cite} />),
    ...schedules.map((s) => <PaymentSchedule key={s.sourceId} schedule={s} loans={loans} cite={cite} />),
    ...loans.map((l) => <LoanSummary key={l.sourceId} loan={l} cite={cite} />),
    ...unknown.map((u) => <FallbackEvidence key={u.sourceId} record={u} cite={cite} />),
  ]
  if (cards.length === 0 && payments.length === 0) return null
  return (
    <div className="@container flex flex-col gap-3">
      {payments.length > 0 && <TransactionComparison payments={payments} loans={loans} cite={cite} />}
      {cards.length > 0 && <div className="grid gap-3 @xl:grid-cols-2 @xl:[&>*:last-child:nth-child(odd)]:col-span-2">{cards}</div>}
    </div>
  )
}
