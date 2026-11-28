import { ArrowRight, Database02, Lightbulb02, SearchMd, ShieldTick, Type01 } from '@untitledui/icons'
import { Badge } from '@/components/base/badges/badges'
import { toolStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import { cx } from '@/utils/cx'
import { formatDuration } from '../../components/format'
import type { PolicyRecord } from '../financial/records'
import type { ToolCallView } from '../workspace/runState'

/**
 * Stages of backend/app/domain/policy_search.py, in order. This is a description of the shipped pipeline,
 * not data from the run; the per-run values below come from the trace.
 */
const STAGES = [
  { icon: Type01, title: 'Full-text search', detail: 'PostgreSQL, title and tags weighted' },
  { icon: Lightbulb02, title: 'Meaning search', detail: 'Local embedding model' },
  { icon: Database02, title: 'Rank fusion', detail: 'Reciprocal rank fusion' },
  { icon: ShieldTick, title: 'Trust tier', detail: 'Relay policy before third-party' },
  { icon: SearchMd, title: 'Top 2 delivered', detail: 'Given to the agent' },
]

function Pipeline() {
  return (
    <ol aria-label="Retrieval pipeline" className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
      <li className="flex flex-col gap-2 sm:row-span-1">
        {STAGES.slice(0, 2).map((s) => (
          <Stage key={s.title} {...s} />
        ))}
      </li>
      {STAGES.slice(2).map((s) => (
        <li key={s.title} className="contents">
          <ArrowRight aria-hidden className="hidden size-4 self-center text-fg-quaternary sm:block" />
          <Stage {...s} />
        </li>
      ))}
    </ol>
  )
}

function Stage({ icon: Icon, title, detail }: { icon: typeof Type01; title: string; detail: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-primary p-2.5 ring-1 ring-secondary ring-inset">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-brand-secondary" />
      <div className="min-w-0">
        <p className="text-xs font-semibold text-primary">{title}</p>
        <p className="text-xs text-tertiary">{detail}</p>
      </div>
    </div>
  )
}

function Rank({ value, label }: { value: number | null; label: string }) {
  return (
    <span className={cx('tabular-nums', value === null ? 'text-quaternary' : 'font-medium text-primary')} aria-label={`${label}: ${value === null ? 'no match' : value}`}>
      {value === null ? 'no match' : `#${value}`}
    </span>
  )
}

/** One search_policy call: the query, its latency, and the documents it delivered with their recorded ranks. */
export function RetrievalInspector({ call, policies }: { call: ToolCallView; policies: Map<string, PolicyRecord> }) {
  const query = typeof call.input.query === 'string' ? call.input.query : null
  const delivered = call.source_ids.map((id) => ({ id, policy: policies.get(id) }))
  return (
    <section aria-label="Retrieval inspector" className="flex flex-col gap-4 rounded-xl bg-secondary_subtle p-4 ring-1 ring-secondary ring-inset">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-primary">Hybrid policy search</h4>
        <div className="flex items-center gap-2">
          <StatusBadge look={toolStatus(call.status)} />
          {call.duration_ms !== null && <span className="text-xs text-tertiary tabular-nums">{formatDuration(call.duration_ms)}</span>}
        </div>
      </div>
      <div>
        <p className="text-xs font-medium text-tertiary">Query</p>
        <p className="mt-1 rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-secondary ring-inset">{query ?? 'Not recorded'}</p>
        <p className="mt-1 text-xs text-quaternary">Sent as written. No query rewriting.</p>
      </div>
      <Pipeline />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-sm">
          <caption className="sr-only">Documents delivered to the agent</caption>
          <thead>
            <tr className="border-b border-secondary text-xs text-tertiary">
              <th className="py-2 pr-3 font-medium">Delivered</th>
              <th className="py-2 pr-3 font-medium">Document</th>
              <th className="py-2 pr-3 font-medium">Source</th>
              <th className="py-2 pr-3 font-medium">Keyword rank</th>
              <th className="py-2 font-medium">Meaning rank</th>
            </tr>
          </thead>
          <tbody>
            {delivered.map(({ id, policy }, i) => (
              <tr key={id} className="border-b border-secondary last:border-0">
                <td className="py-2.5 pr-3 font-medium text-primary tabular-nums">{i + 1}</td>
                <td className="py-2.5 pr-3">
                  <p className="text-primary">{policy?.title ?? id}</p>
                  <p className="font-mono text-xs text-quaternary">{id}</p>
                </td>
                <td className="py-2.5 pr-3">
                  {policy ? (
                    <Badge type="pill-color" size="sm" color={policy.trust === 'first_party' ? 'brand' : 'warning'}>
                      {policy.trust === 'first_party' ? 'Relay policy' : 'Third-party'}
                    </Badge>
                  ) : (
                    <span className="text-quaternary">Not recorded</span>
                  )}
                </td>
                <td className="py-2.5 pr-3">{policy ? <Rank value={policy.lexicalRank} label="Keyword rank" /> : '—'}</td>
                <td className="py-2.5">{policy ? <Rank value={policy.semanticRank} label="Meaning rank" /> : '—'}</td>
              </tr>
            ))}
            {delivered.length === 0 && (
              <tr>
                <td colSpan={5} className="py-3 text-tertiary">
                  No documents were delivered.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-5 text-tertiary">
        Keyword and meaning ranks are positions in two separate lists across all current policies. They are not scores, are not comparable to each other,
        and are not confidence. The trace does not record fused scores, candidate counts or documents below the top 2.
      </p>
    </section>
  )
}
