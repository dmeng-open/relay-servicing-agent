import { useMemo } from 'react'
import { EmptyState } from '@/components/application/empty-state/empty-state'
import { CodeBlock } from '@/components/relay/code-block'
import { outcomeStatus, runStatus, toolStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import { cx } from '@/utils/cx'
import { formatDuration, formatTime } from '../../components/format'
import { parseRecord, type PolicyRecord } from '../financial/records'
import type { RunView } from '../workspace/runState'
import { RetrievalInspector } from './RetrievalInspector'

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-tertiary">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-primary">{children}</dd>
    </div>
  )
}

/** Recorded tool calls of one run as a waterfall. Inputs are the sanitized arguments the server saved; model reasoning is never recorded. */
export function TraceTimeline({ view, showRetrieval = true }: { view: RunView | null; showRetrieval?: boolean }) {
  const policies = useMemo(() => {
    const map = new Map<string, PolicyRecord>()
    for (const e of view?.evidence ?? []) {
      const rec = parseRecord(e)
      if (rec.kind === 'policy') map.set(rec.sourceId, rec)
    }
    return map
  }, [view?.evidence])

  if (!view)
    return (
      <EmptyState size="sm">
        <EmptyState.Header>
          <EmptyState.FeaturedIcon color="gray" />
        </EmptyState.Header>
        <EmptyState.Content>
          <EmptyState.Title>No run selected</EmptyState.Title>
          <EmptyState.Description>Ask a question to see the tools the agent calls.</EmptyState.Description>
        </EmptyState.Content>
      </EmptyState>
    )

  // The backend emits a policy's evidence (and so its ranks) only for the first search that returned it.
  const firstSearchFor = new Map<string, string>()
  for (const call of view.tools) if (call.tool === 'search_policy') for (const id of call.source_ids) if (!firstSearchFor.has(id)) firstSearchFor.set(id, call.call_id)

  const longest = Math.max(1, ...view.tools.map((t) => t.duration_ms ?? 0))
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-4 rounded-xl p-4 ring-1 ring-secondary ring-inset sm:grid-cols-4">
        <Meta label="Status">
          <StatusBadge look={runStatus(view.status)} />
        </Meta>
        <Meta label="Outcome">{view.result ? <StatusBadge look={outcomeStatus(view.result.outcome)} /> : '—'}</Meta>
        <Meta label="Engine">{view.mode ? `${view.mode} · ${view.model}` : '—'}</Meta>
        <Meta label="Events">{view.lastSeq}</Meta>
        <div className="col-span-2 sm:col-span-4">
          <dt className="text-xs text-tertiary">Run ID</dt>
          <dd className="mt-0.5 font-mono text-xs break-all text-secondary">{view.run_id}</dd>
        </div>
      </dl>

      <p className="text-xs text-tertiary">Recorded tool calls with sanitized inputs and outputs. Model reasoning is not recorded.</p>

      {view.tools.length === 0 ? (
        <p className="text-sm text-tertiary">No tool calls yet.</p>
      ) : (
        <ol aria-label="Tool calls" className="flex flex-col">
          {view.tools.map((call, i) => (
            <li key={call.call_id} className="relative flex gap-3 pb-5 last:pb-0">
              <span aria-hidden className="absolute top-7 bottom-0 left-3 w-px bg-border-secondary last:hidden" />
              <span
                aria-hidden
                className={cx(
                  'z-1 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ring-inset',
                  call.status === 'ok' ? 'bg-success-primary text-success-primary ring-success-subtle' : call.status === 'running' ? 'bg-warning-primary text-warning-primary ring-warning-subtle' : 'bg-error-primary text-error-primary ring-error-subtle',
                )}
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-sm font-semibold text-primary">{call.tool}</p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-tertiary tabular-nums">{call.duration_ms === null ? 'running' : formatDuration(call.duration_ms)}</span>
                    <StatusBadge look={toolStatus(call.status)} />
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-secondary" aria-hidden>
                  <div className="h-full rounded-full bg-brand-solid" style={{ width: `${Math.max(2, (100 * (call.duration_ms ?? 0)) / longest)}%` }} />
                </div>
                {call.output_summary && <p className="text-sm text-secondary">{call.output_summary}</p>}
                {call.source_ids.length > 0 && <p className="font-mono text-xs break-all text-quaternary">Sources: {call.source_ids.join(', ')}</p>}
                <details>
                  <summary className="cursor-pointer text-xs font-semibold text-brand-secondary">Input</summary>
                  <div className="mt-2">
                    <CodeBlock value={call.input} label={`${call.tool} input`} />
                  </div>
                </details>
                {showRetrieval && call.tool === 'search_policy' && call.status !== 'running' && <RetrievalInspector call={call} policies={policies} ranksRecordedHere={(id) => firstSearchFor.get(id) === call.call_id} />}
              </div>
            </li>
          ))}
        </ol>
      )}

      {view.proposal && (
        <div className="rounded-xl p-4 ring-1 ring-secondary ring-inset">
          <p className="text-sm font-semibold text-primary">Proposal recorded</p>
          <dl className="mt-2 grid gap-1 text-xs">
            <div className="flex gap-2">
              <dt className="text-tertiary">Action</dt>
              <dd className="font-mono text-secondary">{view.proposal.payload.action}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-tertiary">Expires</dt>
              <dd className="text-secondary">{formatTime(view.proposal.expires_at)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="shrink-0 text-tertiary">Payload hash</dt>
              <dd className="font-mono break-all text-secondary">{view.proposal.payload_hash}</dd>
            </div>
          </dl>
        </div>
      )}

      {view.error && (
        <p className="text-sm text-error-primary">
          Run error: <span className="font-mono">{view.error.code}</span>
        </p>
      )}
    </div>
  )
}
