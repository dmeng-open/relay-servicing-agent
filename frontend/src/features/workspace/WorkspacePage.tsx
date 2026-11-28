import { useEffect, useRef, useState } from 'react'
import type { Scenario } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { Alert, Button, EmptyState, Spinner } from '../../components/ui'
import { TraceInspector } from '../trace/TraceInspector'
import { TurnView } from './TurnView'
import { useConversation } from './useConversation'

const MAX_MESSAGE = 2000

export function WorkspacePage() {
  const { api } = useApp()
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null)
  const [scenarioError, setScenarioError] = useState<string | null>(null)
  const [scenarioId, setScenarioId] = useState<string>('')
  const scenario = scenarios?.find((s) => s.id === scenarioId) ?? null
  const { session, error: sessionError } = useSession(scenario?.principal_id ?? null)
  const convo = useConversation(api, session)
  const [draft, setDraft] = useState('')
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [selectedTurn, setSelectedTurn] = useState<string | null>(null)
  const listEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.scenarios().then(
      (list) => {
        setScenarios(list)
        const first = list[0]
        if (first) {
          setScenarioId(first.id)
          setDraft(first.suggested_message)
        }
      },
      (err: unknown) => setScenarioError(err instanceof Error ? err.message : 'Could not load scenarios'),
    )
  }, [api])

  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: 'end' })
  }, [convo.turns])

  const inspected = convo.turns.find((t) => t.id === selectedTurn) ?? convo.turns.at(-1) ?? null
  const busy = convo.active !== null
  const tooLong = draft.length > MAX_MESSAGE

  const chooseScenario = (id: string) => {
    setScenarioId(id)
    setDraft(scenarios?.find((s) => s.id === id)?.suggested_message ?? '')
    setSelectedTurn(null)
  }

  const submit = (message: string) => {
    const text = message.trim()
    if (!text || busy || tooLong || !session) return
    setDraft('')
    setSelectedTurn(null)
    void convo.send(text)
  }

  const inspector = <TraceInspector view={inspected?.view ?? null} />

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col" aria-label="Conversation">
        <h1 className="sr-only">Workspace</h1>
        <div className="space-y-2 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-0 flex-1 flex-col text-xs font-medium text-slate-600">
              Demo scenario
              <select
                className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900"
                value={scenarioId}
                onChange={(e) => chooseScenario(e.target.value)}
                disabled={!scenarios || busy}
              >
                {scenarios?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.principal_id})
                  </option>
                ))}
              </select>
            </label>
            <Button variant="secondary" className="lg:hidden" onClick={() => setDrawerOpen(true)} aria-controls="trace-drawer" aria-expanded={drawerOpen}>
              Trace
            </Button>
            <div className="hidden lg:block">
              <Button
                variant="secondary"
                onClick={() => setInspectorOpen((open) => !open)}
                aria-controls="trace-panel"
                aria-expanded={inspectorOpen}
              >
                {inspectorOpen ? 'Hide trace' : 'Show trace'}
              </Button>
            </div>
          </div>
          {scenario && <p className="text-xs text-slate-600">{scenario.description}</p>}
          {scenarioError && <Alert tone="rose" title="Could not load scenarios">{scenarioError}</Alert>}
          {session && (
            <div className="flex flex-wrap items-center gap-x-2 rounded-md bg-slate-50 px-3 py-2 text-sm" data-testid="identity-banner">
              <span className="font-medium">Signed in as {session.principal.display_name}</span>
              <span className="text-slate-600">
                customer {session.principal.customer_id} · demo identity · token expires{' '}
                {new Date(session.expires_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          )}
          {sessionError && <Alert tone="rose" title="Sign-in failed">{sessionError}</Alert>}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {!scenarios && !scenarioError && <Spinner label="Loading scenarios…" />}
          {scenarios && convo.turns.length === 0 && (
            <EmptyState title="Ask about a payment, refund or charge">
              The agent reads this customer&apos;s fictional loan records with typed tools and cites each source.
            </EmptyState>
          )}
          <ol className="mx-auto max-w-3xl space-y-6">
            {convo.turns.map((turn) => (
              <TurnView
                key={turn.id}
                turn={turn}
                approvals={convo.approvals}
                canApprove={session?.principal.scope.includes('approve') ?? false}
                onApprove={(id, hash) => void convo.approve(id, hash)}
                onRetry={submit}
                onPick={submit}
                onInspect={(id) => {
                  setSelectedTurn(id)
                  setInspectorOpen(true)
                  setDrawerOpen(true)
                }}
                selected={inspected?.id === turn.id && (inspectorOpen || drawerOpen)}
              />
            ))}
          </ol>
          <div ref={listEnd} />
        </div>

        <form
          className="border-t border-slate-200 bg-white px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault()
            submit(draft)
          }}
        >
          <div className="mx-auto max-w-3xl">
            <label htmlFor="composer" className="sr-only">
              Message
            </label>
            <textarea
              id="composer"
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  submit(draft)
                }
              }}
              placeholder="Ask about your loan, refund or a charge"
              className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-sm"
              aria-describedby="composer-help"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p id="composer-help" className={`text-xs ${tooLong ? 'text-rose-700' : 'text-slate-500'}`}>
                {tooLong ? `Message is too long (${draft.length}/${MAX_MESSAGE}).` : 'Enter to send, Shift+Enter for a new line.'}
                {convo.connection === 'reconnecting' && ' Reconnecting to the run…'}
              </p>
              <div className="flex gap-2">
                {convo.active?.view && (
                  <Button variant="danger" onClick={() => convo.active?.view && void convo.cancel(convo.active.view.run_id)}>
                    Cancel run
                  </Button>
                )}
                <Button type="submit" disabled={busy || !draft.trim() || tooLong || !session}>
                  {busy ? 'Working…' : 'Send'}
                </Button>
              </div>
            </div>
          </div>
        </form>
      </section>

      {inspectorOpen && (
        <aside id="trace-panel" aria-label="Trace inspector" className="hidden w-[360px] shrink-0 overflow-y-auto border-l border-slate-200 bg-slate-50 p-4 lg:block">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Trace inspector</h2>
          {inspector}
        </aside>
      )}

      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Trace inspector"
          id="trace-drawer"
          onKeyDown={(e) => e.key === 'Escape' && setDrawerOpen(false)}
        >
          <button type="button" aria-label="Close trace" className="absolute inset-0 bg-slate-900/40" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 right-0 w-[92%] max-w-[360px] overflow-y-auto bg-slate-50 p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Trace inspector</h2>
              <Button variant="ghost" onClick={() => setDrawerOpen(false)} autoFocus>
                Close
              </Button>
            </div>
            {inspector}
          </div>
        </div>
      )}
    </div>
  )
}
