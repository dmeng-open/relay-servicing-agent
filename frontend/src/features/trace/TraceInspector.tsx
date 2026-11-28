import { Badge, EmptyState, JsonBlock } from '../../components/ui'
import { statusTone } from '../../components/format'
import type { RunView } from '../workspace/runState'

export function TraceInspector({ view }: { view: RunView | null }) {
  if (!view) return <EmptyState title="No run selected">Ask a question to see the tools the agent calls.</EmptyState>
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md bg-white p-3 ring-1 ring-slate-200">
        <dt className="text-slate-500">Run</dt>
        <dd className="truncate font-mono text-xs">{view.run_id}</dd>
        <dt className="text-slate-500">Status</dt>
        <dd>
          <Badge tone={statusTone(view.status)}>{view.status}</Badge>
        </dd>
        <dt className="text-slate-500">Mode</dt>
        <dd className="text-xs">{view.mode ? `${view.mode} · ${view.model}` : '—'}</dd>
        <dt className="text-slate-500">Events</dt>
        <dd className="tabular-nums">{view.lastSeq}</dd>
      </dl>
      <p className="text-xs text-slate-500">Recorded tool calls with sanitized inputs and outputs. Model reasoning is not recorded.</p>
      {view.tools.length === 0 && <EmptyState title="No tool calls yet" />}
      <ol className="space-y-2" aria-label="Tool calls">
        {view.tools.map((call, i) => (
          <li key={call.call_id} className="rounded-md bg-white p-3 ring-1 ring-slate-200">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[13px] font-semibold text-slate-900">
                {i + 1}. {call.tool}
              </p>
              <Badge tone={statusTone(call.status)}>{call.status}</Badge>
            </div>
            <p className="mt-1 text-xs text-slate-500">{call.duration_ms === null ? 'running…' : `${call.duration_ms} ms`}</p>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-teal-800">Input</summary>
              <JsonBlock value={call.input} />
            </details>
            {call.output_summary && <p className="mt-2 text-xs text-slate-700">Output: {call.output_summary}</p>}
            {call.source_ids.length > 0 && <p className="mt-1 font-mono text-[11px] text-slate-500">Sources: {call.source_ids.join(', ')}</p>}
          </li>
        ))}
      </ol>
      {view.error && <p className="text-xs text-rose-800">Error: {view.error.code}</p>}
    </div>
  )
}
