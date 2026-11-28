import { useCallback, useEffect, useState } from 'react'
import type { RunSummary } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { Alert, Badge, Button, EmptyState, Spinner } from '../../components/ui'
import { statusTone } from '../../components/format'
import { TraceInspector } from '../trace/TraceInspector'
import { applyEvent, initialRunView, type RunView } from '../workspace/runState'

export const OPERATOR_ID = 'OP1'

export function OperatorBanner({ name }: { name: string | undefined }) {
  return (
    <div className="rounded-md bg-slate-800 px-3 py-2 text-sm text-white" data-testid="operator-banner">
      Operator view{name ? ` · ${name}` : ''} · sees runs across all fictional customers, cannot approve customer actions
    </div>
  )
}

export function RunsPage() {
  const { api } = useApp()
  const { session, error: sessionError } = useSession(OPERATOR_ID)
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<RunView | null>(null)

  const load = useCallback(() => {
    if (!session) return
    api.listRuns(session.token).then(
      (list) => {
        setRuns(list)
        setError(null)
      },
      (err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load runs'),
    )
  }, [api, session])

  useEffect(load, [load])

  const open = async (runId: string) => {
    if (!session) return
    try {
      const events = await api.runEvents(session.token, runId)
      setSelected(events.reduce(applyEvent, initialRunView(runId)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trace')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 lg:flex-row">
      <section className="min-w-0 flex-1 space-y-3" aria-label="Agent runs">
        <OperatorBanner name={session?.principal.display_name} />
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold">Agent runs</h1>
          <Button variant="secondary" onClick={load} disabled={!session}>
            Refresh
          </Button>
        </div>
        {sessionError && <Alert tone="rose" title="Operator sign-in failed">{sessionError}</Alert>}
        {error && <Alert tone="rose" title="Could not load runs">{error}</Alert>}
        {!runs && !error && <Spinner label="Loading runs…" />}
        {runs?.length === 0 && <EmptyState title="No runs yet">Runs appear here after a customer or delegated agent asks a question.</EmptyState>}
        {runs && runs.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Started</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Message</th>
                  <th className="px-3 py-2">Mode</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Outcome</th>
                  <th className="px-3 py-2">Tools</th>
                  <th className="px-3 py-2"><span className="sr-only">Trace</span></th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr key={run.id} className="border-t border-slate-100">
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">{new Date(run.started_at).toLocaleString()}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {run.customer_id}
                      {run.delegated && <Badge tone="indigo">delegated</Badge>}
                    </td>
                    <td className="max-w-[260px] truncate px-3 py-2" title={run.message}>{run.message}</td>
                    <td className="px-3 py-2 text-xs">{run.mode}</td>
                    <td className="px-3 py-2"><Badge tone={statusTone(run.status)}>{run.status}</Badge></td>
                    <td className="px-3 py-2 text-xs">{run.result?.outcome ?? '—'}</td>
                    <td className="px-3 py-2 tabular-nums">{run.tool_calls}</td>
                    <td className="px-3 py-2">
                      <Button variant="ghost" onClick={() => void open(run.id)}>Trace</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <aside className="w-full shrink-0 lg:w-[360px]" aria-label="Run trace">
        <h2 className="mb-3 text-sm font-semibold">Run trace</h2>
        <TraceInspector view={selected} />
      </aside>
    </div>
  )
}
