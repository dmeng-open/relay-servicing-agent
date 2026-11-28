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
  { icon: Type01, title: 'Full-text search' },
  { icon: Lightbulb02, title: 'Meaning search' },
  { icon: Database02, title: 'Rank fusion' },
  { icon: ShieldTick, title: 'Trust tier' },
  { icon: SearchMd, title: 'Top 2 delivered' },
]

function Stage({ icon: Icon, title }: { icon: typeof Type01; title: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary ring-1 ring-secondary ring-inset">
      <Icon aria-hidden className="size-3.5 text-fg-brand-secondary" />
      {title}
    </span>
  )
}

function Pipeline() {
  const [lexical, semantic, ...rest] = STAGES
  return (
    <figure className="flex flex-col gap-2">
      <ol aria-label="Retrieval pipeline" className="flex flex-wrap items-center gap-1.5">
        <li className="flex flex-wrap items-center gap-1.5">
          {lexical && <Stage {...lexical} />}
          <span aria-hidden className="text-xs font-semibold text-quaternary">+</span>
          {semantic && <Stage {...semantic} />}
        </li>
        {rest.map((stage) => (
          <li key={stage.title} className="flex items-center gap-1.5">
            <ArrowRight aria-hidden className="size-3.5 text-fg-quaternary" />
            <Stage {...stage} />
          </li>
        ))}
      </ol>
      <figcaption className="text-xs leading-5 text-tertiary">
        PostgreSQL full-text search (title and tags weighted) and a local embedding model each rank every current policy. Reciprocal rank fusion merges
        the two rank lists, Relay&apos;s own policy is placed before third-party text, and the top 2 reach the agent.
      </figcaption>
    </figure>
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
export function RetrievalInspector({ call, policies, ranksRecordedHere }: { call: ToolCallView; policies: Map<string, PolicyRecord>; ranksRecordedHere: (sourceId: string) => boolean }) {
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
                {policy && ranksRecordedHere(id) ? (
                  <>
                    <td className="py-2.5 pr-3">
                      <Rank value={policy.lexicalRank} label="Keyword rank" />
                    </td>
                    <td className="py-2.5">
                      <Rank value={policy.semanticRank} label="Meaning rank" />
                    </td>
                  </>
                ) : (
                  <td colSpan={2} className="py-2.5 text-xs text-quaternary">
                    Not recorded for this search
                  </td>
                )}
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
