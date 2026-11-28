import { useEffect, useState } from 'react'
import { ArrowDown, LayoutRight } from '@untitledui/icons'
import { LoadingIndicator } from '@/components/application/loading-indicator/loading-indicator'
import { SlideoutMenu } from '@/components/application/slideout-menus/slideout-menu'
import { Button } from '@/components/base/buttons/button'
import { ButtonUtility } from '@/components/base/buttons/button-utility'
import { NativeSelect } from '@/components/base/select/select-native'
import { Alert } from '@/components/relay/alert'
import { PageHeader } from '@/components/relay/page-header'
import type { Scenario } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { TraceTimeline } from '../trace/TraceTimeline'
import { AccountPanel } from './AccountPanel'
import { Composer, MAX_MESSAGE } from './Composer'
import { Turn } from './Turn'
import { useConversation } from './useConversation'
import { useStickToBottom } from './useStickToBottom'
import { Welcome } from './Welcome'

const WIDE = '(min-width: 1280px)'

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMatches(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return matches
}

const initialsOf = (name: string | undefined) =>
  (name ?? '')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

export function WorkspacePage() {
  const { api } = useApp()
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null)
  const [scenarioError, setScenarioError] = useState<string | null>(null)
  const [scenarioId, setScenarioId] = useState('')
  const scenario = scenarios?.find((s) => s.id === scenarioId) ?? null
  const { session, error: sessionError } = useSession(scenario?.principal_id ?? null)
  const convo = useConversation(api, session)
  const [draft, setDraft] = useState('')
  const wide = useMediaQuery(WIDE)
  // The panel follows the breakpoint (open when wide) until the reader toggles it at that breakpoint.
  const [panelChoice, setPanelChoice] = useState<{ wide: boolean; open: boolean } | null>(null)
  const panelOpen = panelChoice?.wide === wide ? panelChoice.open : wide
  const setPanelOpen = (open: boolean) => setPanelChoice({ wide, open })
  const [inspecting, setInspecting] = useState<string | null>(null)
  const scroller = useStickToBottom<HTMLDivElement>()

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

  const busy = convo.active !== null
  const canSend = Boolean(session) && !busy

  const chooseScenario = (id: string) => {
    setScenarioId(id)
    setDraft(scenarios?.find((s) => s.id === id)?.suggested_message ?? '')
    setInspecting(null)
  }

  const submit = (message: string) => {
    const text = message.trim()
    if (!text || !canSend || text.length > MAX_MESSAGE) return
    setDraft('')
    scroller.scrollToBottom()
    void convo.send(text)
  }

  const inspected = convo.turns.find((t) => t.id === inspecting) ?? null
  const firstName = session?.principal.display_name.split(' ')[0] ?? null
  const activeRun = convo.active?.view ?? null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Workspace"
        description={
          session ? (
            <span data-testid="identity-banner">
              Signed in as {session.principal.display_name} · demo identity
            </span>
          ) : (
            'Signing in…'
          )
        }
        actions={
          <>
            <NativeSelect
              aria-label="Demo scenario"
              size="sm"
              className="w-full sm:w-64"
              selectClassName="pr-9"
              value={scenarioId}
              onChange={(e) => chooseScenario(e.target.value)}
              disabled={!scenarios || busy}
              options={(scenarios ?? []).map((s) => ({ value: s.id, label: `${s.title} (${s.principal_id})` }))}
            />
            <ButtonUtility
              color="secondary"
              size="sm"
              icon={LayoutRight}
              tooltip={panelOpen ? 'Hide account panel' : 'Show account panel'}
              aria-expanded={panelOpen}
              aria-controls="account-panel"
              onClick={() => setPanelOpen(!panelOpen)}
            />
          </>
        }
      />

      <div className="flex min-h-0 flex-1">
        <section aria-label="Conversation" className="relative flex min-w-0 flex-1 flex-col">
          <div ref={scroller.ref} className="min-h-0 flex-1 overflow-y-auto px-4 md:px-8">
            <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 py-6">
              {scenarioError && <Alert tone="error" title="Could not load demo scenarios">{scenarioError}</Alert>}
              {sessionError && <Alert tone="error" title="Sign-in failed">{sessionError}</Alert>}
              {!scenarios && !scenarioError && (
                <div className="py-16">
                  <LoadingIndicator type="line-simple" size="md" label="Loading" />
                </div>
              )}
              {scenarios && convo.turns.length === 0 && (
                <Welcome firstName={firstName} scenarioNote={scenario?.description ?? null} onAsk={submit} disabled={!canSend} />
              )}
              {convo.turns.length > 0 && (
                <ol className="flex flex-col gap-10" aria-label="Messages">
                  {convo.turns.map((turn) => (
                    <Turn
                      key={turn.id}
                      turn={turn}
                      customerInitials={initialsOf(session?.principal.display_name)}
                      approval={turn.view?.proposal ? convo.approvals[turn.view.proposal.id] : undefined}
                      canApprove={session?.principal.scope.includes('approve') ?? false}
                      onApprove={convo.approve}
                      onRetry={submit}
                      onPick={submit}
                      onInspect={setInspecting}
                    />
                  ))}
                </ol>
              )}
            </div>
          </div>

          {!scroller.atBottom && convo.turns.length > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-28 flex justify-center">
              <Button color="secondary" size="sm" iconLeading={ArrowDown} className="pointer-events-auto shadow-lg" onClick={scroller.scrollToBottom}>
                Jump to latest
              </Button>
            </div>
          )}

          <div className="bg-gradient-to-t from-bg-primary from-70% to-transparent px-4 pt-3 pb-4 md:px-8">
            <div className="mx-auto w-full max-w-[760px]">
              <Composer
                draft={draft}
                onDraft={setDraft}
                onSubmit={() => submit(draft)}
                onStop={activeRun ? () => void convo.cancel(activeRun.run_id) : null}
                busy={busy}
                disabled={!session}
                reconnecting={convo.connection === 'reconnecting'}
              />
            </div>
          </div>
        </section>

        {wide && panelOpen && (
          <aside id="account-panel" aria-label="Account" className="w-[340px] shrink-0 overflow-y-auto border-l border-secondary bg-primary">
            <AccountPanel turns={convo.turns} />
          </aside>
        )}
      </div>

      {!wide && (
        <SlideoutMenu isOpen={panelOpen} onOpenChange={setPanelOpen} isDismissable dialogClassName="gap-0" dialogLabel="Account panel">
          {({ close }) => (
            <>
              <SlideoutMenu.Header onClose={close} className="pt-4" />
              <div id="account-panel" className="w-full">
                <AccountPanel turns={convo.turns} />
              </div>
            </>
          )}
        </SlideoutMenu>
      )}

      <SlideoutMenu isOpen={inspected !== null} onOpenChange={(open) => !open && setInspecting(null)} isDismissable className="max-w-2xl" dialogClassName="gap-0" dialogLabel="Trace inspector">
        {({ close }) => (
          <>
            <SlideoutMenu.Header onClose={close} className="pb-4">
              <h2 className="text-lg font-semibold text-primary">Trace inspector</h2>
              <p className="mt-0.5 text-sm text-tertiary">What the agent did for “{inspected?.message}”</p>
            </SlideoutMenu.Header>
            <SlideoutMenu.Content role="region" aria-label="Trace" className="pb-6">
              <TraceTimeline view={inspected?.view ?? null} />
            </SlideoutMenu.Content>
          </>
        )}
      </SlideoutMenu>
    </div>
  )
}
