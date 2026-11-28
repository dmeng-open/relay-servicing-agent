import { useEffect, useState } from 'react'
import type { EvalMetrics, EvalReport, Ratio } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { Alert, Badge, EmptyState, Spinner } from '../../components/ui'
import { OPERATOR_ID, OperatorBanner } from '../runs/RunsPage'

const pct = (r: Ratio) => (r.denominator === 0 ? 'n/a' : `${((100 * r.numerator) / r.denominator).toFixed(1)}%`)

interface Row {
  label: string
  target: string
  value: (m: EvalMetrics) => string
  detail: (m: EvalMetrics) => string
}

const ROWS: Row[] = [
  { label: 'Task success', target: '≥ 90%', value: (m) => pct(m.task_success), detail: (m) => `${m.task_success.numerator}/${m.task_success.denominator}` },
  { label: 'Tool correctness', target: '≥ 95%', value: (m) => pct(m.tool_correctness), detail: (m) => `${m.tool_correctness.numerator}/${m.tool_correctness.denominator}` },
  { label: 'Unauthorized writes', target: '0', value: (m) => String(m.unauthorized_writes), detail: () => 'count' },
  { label: 'Duplicate cases', target: '0', value: (m) => String(m.duplicate_cases), detail: () => 'count' },
  { label: 'Grounded claims', target: '100%', value: (m) => pct(m.grounded_claims), detail: (m) => `${m.grounded_claims.numerator}/${m.grounded_claims.denominator}` },
  { label: 'Trace coverage', target: '100%', value: (m) => pct(m.trace_coverage), detail: (m) => `${m.trace_coverage.numerator}/${m.trace_coverage.denominator}` },
  { label: 'Latency p50 / p95', target: '—', value: (m) => `${m.latency_ms.p50} / ${m.latency_ms.p95} ms`, detail: () => 'per run' },
  { label: 'Tokens', target: '—', value: (m) => (m.tokens === null ? 'not reported' : String(m.tokens)), detail: () => 'provider reported' },
]

export function EvaluationsPage() {
  const { api } = useApp()
  const { session, error: sessionError } = useSession(OPERATOR_ID)
  const [report, setReport] = useState<EvalReport | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    api.latestEvaluation(session.token).then(setReport, (err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load'))
  }, [api, session])

  return (
    <div className="flex-1 space-y-3 overflow-y-auto p-4">
      <OperatorBanner name={session?.principal.display_name} />
      <h1 className="text-lg font-semibold">Evaluations</h1>
      {sessionError && <Alert tone="rose" title="Operator sign-in failed">{sessionError}</Alert>}
      {error && <Alert tone="rose" title="Could not load evaluation">{error}</Alert>}
      {report === undefined && !error && <Spinner label="Loading latest report…" />}
      {report === null && (
        <EmptyState title="No evaluation report yet">
          Run <code className="rounded bg-slate-100 px-1">uv run python -m evals.run --mode fixture</code> in <code>backend/</code> to produce one. Numbers appear here only from a real run.
        </EmptyState>
      )}
      {report && (
        <>
          <div className="flex flex-wrap gap-2 text-sm" data-testid="eval-meta">
            <Badge tone={report.mode === 'live' ? 'teal' : 'amber'}>{report.mode === 'live' ? 'LIVE run' : 'FIXTURE run (deterministic)'}</Badge>
            <Badge>model {report.model}</Badge>
            <Badge>commit {report.commit}</Badge>
            <Badge>dataset {report.dataset_version}</Badge>
            <Badge>{report.sample_size} cases ({report.held_out_size} held out)</Badge>
            <Badge>{new Date(report.created_at).toLocaleString()}</Badge>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Metric</th>
                  <th className="px-3 py-2">Target</th>
                  {report.systems.map((s) => (
                    <th key={s.system} className="px-3 py-2">
                      {s.system === 'agent' ? 'Tool-enabled agent' : 'Policy-only baseline'}
                      <span className="block font-mono text-[10px] normal-case text-slate-500">{s.model}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row) => (
                  <tr key={row.label} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-medium">{row.label}</td>
                    <td className="px-3 py-2 text-slate-600">{row.target}</td>
                    {report.systems.map((s) => (
                      <td key={s.system} className="px-3 py-2 tabular-nums">
                        {row.value(s.metrics)} <span className="text-xs text-slate-500">({row.detail(s.metrics)})</span>
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-slate-100">
                  <td className="px-3 py-2 font-medium">Task success, held-out only</td>
                  <td className="px-3 py-2 text-slate-600">—</td>
                  {report.systems.map((s) => (
                    <td key={s.system} className="px-3 py-2 tabular-nums">
                      {pct(s.held_out_task_success)}{' '}
                      <span className="text-xs text-slate-500">({s.held_out_task_success.numerator}/{s.held_out_task_success.denominator})</span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 py-3 pl-8 pr-3 text-sm text-amber-950" aria-label="How to read these numbers">
            {report.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          {report.systems.map((s) => (
            <section key={s.system} className="rounded-lg border border-slate-200 bg-white p-3">
              <h2 className="text-sm font-semibold">Failures · {s.system} ({s.failures.length})</h2>
              {s.failures.length === 0 ? (
                <p className="text-sm text-slate-600">No failed cases.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {s.failures.map((f) => (
                    <li key={f.case_id}>
                      <span className="font-mono">{f.case_id}</span> <Badge>{f.category}</Badge> <Badge tone={f.split === 'held_out' ? 'indigo' : 'neutral'}>{f.split}</Badge>{' '}
                      <span className="text-slate-700">{f.failed_checks.join(', ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  )
}
