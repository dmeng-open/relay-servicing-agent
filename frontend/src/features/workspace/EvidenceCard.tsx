import type { Evidence, FactValue } from '../../api/types'
import { Badge } from '../../components/ui'
import { formatCents, formatDate, statusTone } from '../../components/format'

const TRUST: Record<string, string> = { first_party: 'Relay policy', third_party: 'Third-party (untrusted)' }

function renderFact(key: string, value: FactValue, currency: string) {
  if (value === null) return '—'
  if (key === 'trust' && typeof value === 'string') return TRUST[value] ?? value
  if (typeof value === 'number' && key.endsWith('_cents')) return formatCents(value, currency)
  if (typeof value === 'string' && key.endsWith('_at')) return formatDate(value)
  return String(value)
}

const LABELS: Record<string, string> = {
  principal_cents: 'Original amount',
  balance_cents: 'Outstanding balance',
  amount_cents: 'Amount',
  due_at: 'Due',
  updated_at: 'Last update',
  occurred_at: 'Occurred',
  merchant: 'Merchant',
  remaining_installments: 'Installments left',
  excerpt: 'Policy text',
  trust: 'Source',
  lexical_rank: 'Keyword rank',
  semantic_rank: 'Meaning rank',
}

export function EvidenceCard({ item, index }: { item: Evidence; index: number }) {
  const currency = typeof item.facts.currency === 'string' ? item.facts.currency : 'USD'
  const status = typeof item.facts.status === 'string' ? item.facts.status : null
  const hidden = new Set(['currency', 'status', 'version', 'policy_id', 'loan_id', 'refund_id', 'payment_id', 'schedule_id'])
  const entries = Object.entries(item.facts).filter(([key]) => !hidden.has(key))
  return (
    <article id={`evidence-${item.source_id}`} className="rounded-lg border border-slate-200 bg-white p-3 text-sm" aria-label={item.title}>
      <header className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="font-medium text-slate-900">
            <span className="mr-1.5 text-teal-700">[{index}]</span>
            {item.title}
          </p>
          <p className="font-mono text-[11px] text-slate-500">{item.source_id}</p>
        </div>
        {status && <Badge tone={statusTone(status)}>{status}</Badge>}
      </header>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {entries.map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="text-slate-500">{LABELS[key] ?? key}</dt>
            <dd className={key === 'excerpt' ? 'text-slate-700' : 'text-right font-medium tabular-nums text-slate-900'}>
              {renderFact(key, value, currency)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] text-slate-500">Observed {new Date(item.observed_at).toISOString().replace('.000', '')}</p>
    </article>
  )
}
