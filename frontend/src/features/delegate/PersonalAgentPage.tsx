import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import { ArrowDown, CpuChip01, Key01, Lock01, MessageChatCircle, SearchMd, ShieldTick, Stars02 } from '@untitledui/icons'
import { Badge, BadgeWithIcon } from '@/components/base/badges/badges'
import { Button } from '@/components/base/buttons/button'
import { TextArea } from '@/components/base/textarea/textarea'
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon'
import { Alert } from '@/components/relay/alert'
import { PageHeader } from '@/components/relay/page-header'
import { outcomeStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import { cx } from '@/utils/cx'
import { RelayApiError } from '../../api/client'
import type { DelegatedGrant } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { formatTime } from '../../components/format'
import { AccountEvidence, type Cite } from '../financial/AccountEvidence'
import { KnowledgeEvidence } from '../financial/KnowledgeEvidence'
import { citationNumbers, displayOrder, groupRecords, parseRecord, sourceAnchor, uniqueRefs } from '../financial/records'
import { TraceTimeline } from '../trace/TraceTimeline'
import { applyEvent, initialRunView, type RunView } from '../workspace/runState'

const OWNER = 'C1'

/** `blocked` is a refusal the design intends (a delegate approving); `refused` is a request that failed. */
type NodeState = 'idle' | 'active' | 'done' | 'blocked' | 'refused'
type Attempt = { kind: 'refused'; text: string } | { kind: 'unexpected'; text: string }

const NODE_STYLE: Record<NodeState, string> = {
  idle: 'ring-secondary text-quaternary',
  active: 'ring-brand bg-brand-primary',
  done: 'ring-success-subtle bg-success-primary',
  blocked: 'ring-success-subtle bg-success-primary',
  refused: 'ring-error-subtle bg-error-primary',
}
const NODE_LABEL: Record<NodeState, string> = { idle: 'Waiting', active: 'In progress', done: 'Done', blocked: 'Blocked', refused: 'Refused' }

function FlowNode({ icon, title, detail, state }: { icon: FC<{ className?: string }>; title: string; detail: string; state: NodeState }) {
  return (
    <li className="flex flex-col items-center">
      <div className={cx('flex w-full items-center gap-3 rounded-xl bg-primary p-3 ring-1 ring-inset transition-colors', NODE_STYLE[state])}>
        <FeaturedIcon icon={icon} size="sm" theme="modern" color="gray" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-primary">{title}</p>
          <p className="truncate text-xs text-tertiary">{detail}</p>
        </div>
        <span className={cx('text-xs font-medium', state === 'refused' ? 'text-error-primary' : state === 'done' || state === 'blocked' ? 'text-success-primary' : state === 'active' ? 'text-brand-secondary' : 'text-quaternary')}>
          {NODE_LABEL[state]}
        </span>
      </div>
    </li>
  )
}

function Connector() {
  return (
    <li aria-hidden className="flex justify-center py-1">
      <ArrowDown className="size-4 text-fg-quaternary" />
    </li>
  )
}

/** The delegated path through Relay. Each node's state comes from the grant, the run's recorded events, or an API response. */
function DelegationFlow({ grant, view, requestError, attempt }: { grant: DelegatedGrant | null; view: RunView | null; requestError: string | null; attempt: Attempt | null }) {
  const running = view !== null && (view.status === 'queued' || view.status === 'running')
  const finished = view !== null && !running
  const reads = view?.tools.filter((t) => t.tool !== 'search_policy').length ?? 0
  const searches = view?.tools.filter((t) => t.tool === 'search_policy').length ?? 0
  const nodes: { icon: FC<{ className?: string }>; title: string; detail: string; state: NodeState }[] = [
    { icon: Stars02, title: 'Personal agent', detail: grant ? `Holds a grant until ${formatTime(grant.expires_at)}` : 'No grant yet', state: grant ? 'done' : 'idle' },
    {
      icon: Key01,
      title: 'Delegated API and scope check',
      detail: requestError ? 'Request refused' : view ? 'Token accepted: read-only, one customer' : 'POST /v1/delegated/investigations',
      state: requestError ? 'refused' : view ? 'done' : 'idle',
    },
    { icon: CpuChip01, title: 'Relay agent', detail: view?.result ? outcomeStatus(view.result.outcome).label : running ? 'Investigating' : 'Same loop and checks as the customer', state: finished ? (view?.status === 'failed' ? 'refused' : 'done') : running ? 'active' : 'idle' },
    {
      icon: SearchMd,
      title: 'Account tools and policy search',
      detail: view ? `${reads} record read${reads === 1 ? '' : 's'} · ${searches} policy search${searches === 1 ? '' : 'es'}` : 'Read-only',
      state: view && view.tools.length > 0 ? (running ? 'active' : 'done') : 'idle',
    },
    { icon: MessageChatCircle, title: 'Structured response', detail: view?.result ? `${view.result.evidence_refs.length} cited sources` : 'Summary, evidence, next steps', state: view?.result ? 'done' : 'idle' },
    {
      icon: Lock01,
      title: 'Approval',
      detail: attempt ? attempt.text : 'Only the customer can approve',
      state: attempt?.kind === 'refused' ? 'blocked' : attempt?.kind === 'unexpected' ? 'refused' : 'idle',
    },
  ]
  return (
    <ol aria-label="Delegation flow" className="flex flex-col">
      {nodes.map((n, i) => (
        <div key={n.title} className="contents">
          {i > 0 && <Connector />}
          <FlowNode {...n} />
        </div>
      ))}
    </ol>
  )
}

function Step({ n, title, children, done }: { n: number; title: string; children: React.ReactNode; done: boolean }) {
  return (
    <section aria-label={title} className="rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary ring-inset">
      <div className="flex items-center gap-3">
        <span className={cx('flex size-7 items-center justify-center rounded-full text-sm font-semibold', done ? 'bg-success-solid text-white' : 'bg-secondary text-secondary')}>{n}</span>
        <h2 className="text-md font-semibold text-primary">{title}</h2>
      </div>
      <div className="mt-4 flex flex-col gap-4 pl-10">{children}</div>
    </section>
  )
}

export function PersonalAgentPage() {
  const { api } = useApp()
  const { session } = useSession(OWNER)
  const [grant, setGrant] = useState<DelegatedGrant | null>(null)
  const [message, setMessage] = useState('Summarize the refund status on my loan.')
  const [view, setView] = useState<RunView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [starting, setStarting] = useState(false)
  const stream = useRef<AbortController | null>(null)

  useEffect(() => () => stream.current?.abort(), [])

  const mint = async () => {
    if (!session) return
    setError(null)
    try {
      setGrant(await api.mintDelegatedGrant(session.token))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue a grant')
    }
  }

  const investigate = async () => {
    if (!grant) return
    stream.current?.abort()
    const abort = new AbortController()
    stream.current = abort
    setError(null)
    setAttempt(null)
    setView(null)
    setStarting(true)
    try {
      const { run_id } = await api.startDelegatedInvestigation(grant.token, message)
      // A newer investigation started while this one was being accepted; this one is no longer shown.
      if (abort.signal.aborted) return
      setStarting(false)
      let current = initialRunView(run_id)
      setView(current)
      await api.streamEvents(grant.token, run_id, {
        afterSeq: 0,
        signal: abort.signal,
        onEvent: (event) => {
          current = applyEvent(current, event)
          setView(current)
        },
      })
    } catch (err) {
      if (abort.signal.aborted) return
      setStarting(false)
      setError(err instanceof RelayApiError ? `${err.message} (${err.status} ${err.code})` : err instanceof Error ? err.message : 'Investigation failed')
    }
  }

  const tryApprove = async () => {
    const proposal = view?.proposal
    if (!grant || !proposal) return
    try {
      await api.approveProposal(grant.token, proposal.id, proposal.payload_hash)
      setAttempt({ kind: 'unexpected', text: 'Unexpected: approval succeeded with a delegated token.' })
    } catch (err) {
      setAttempt({ kind: 'refused', text: err instanceof RelayApiError ? `Rejected as expected: ${err.status} ${err.code}` : 'Rejected' })
    }
  }

  const result = view?.result ?? null
  const evidence = useMemo(() => {
    const all = new Map((view?.evidence ?? []).map((e) => [e.source_id, parseRecord(e)]))
    const refs = uniqueRefs(result?.evidence_refs ?? [])
    const cited = groupRecords(
      refs.flatMap((r) => {
        const rec = all.get(r)
        return rec ? [rec] : []
      }),
    )
    const numbers = citationNumbers(displayOrder(cited), refs)
    const cite: Cite = { anchor: (id) => sourceAnchor('delegate', id), number: (id) => numbers.get(id) }
    return { cited, cite }
  }, [view?.evidence, result])
  const running = view !== null && (view.status === 'queued' || view.status === 'running')

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Personal Agent"
        description={`Let ${session?.principal.display_name ?? 'a customer'}'s own software agent ask Relay on their behalf, with read-only access.`}
      />
      <div className="grid gap-6 px-4 py-6 md:px-8 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Step n={1} title="Give your agent read-only access" done={grant !== null}>
            <p className="text-sm text-tertiary">The grant is a short-lived token tied to this customer. It can investigate. It cannot approve or change anything.</p>
            <div>
              <Button color={grant ? 'secondary' : 'primary'} size="md" iconLeading={ShieldTick} onClick={() => void mint()} isDisabled={!session}>
                {grant ? 'Issue a new grant' : 'Issue read-only grant'}
              </Button>
            </div>
            {grant && (
              <dl data-testid="grant" className="grid gap-3 rounded-lg bg-secondary_subtle p-4 ring-1 ring-secondary ring-inset sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-tertiary">Scope</dt>
                  <dd className="mt-1 flex flex-wrap gap-1">
                    {grant.scope.map((s) => (
                      <Badge key={s} type="pill-color" size="sm" color="indigo">
                        {s}
                      </Badge>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-tertiary">Audience</dt>
                  <dd className="mt-1 font-mono text-xs text-primary">{grant.audience}</dd>
                </div>
                <div>
                  <dt className="text-xs text-tertiary">Expires</dt>
                  <dd className="mt-1 text-sm text-primary">{formatTime(grant.expires_at)}</dd>
                </div>
              </dl>
            )}
          </Step>

          <Step n={2} title="Your agent asks a question" done={result !== null}>
            <TextArea label="Agent's question" rows={2} value={message} onChange={setMessage} isDisabled={!grant} />
            <div>
              <Button color="primary" size="md" onClick={() => void investigate()} isDisabled={!grant || !message.trim() || running || starting} isLoading={running || starting} showTextWhileLoading>
                Submit investigation
              </Button>
            </div>
          </Step>

          {error && <Alert tone="error" title="Request failed">{error}</Alert>}

          {result && (
            <section data-testid="delegated-result" aria-label="Structured response" className="flex flex-col gap-4 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary ring-inset">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-md font-semibold text-primary">Response returned to the agent</h2>
                <span className="flex items-center gap-2">
                  <span className="sr-only">Outcome: {result.outcome}</span>
                  <StatusBadge look={outcomeStatus(result.outcome)} />
                </span>
              </div>
              <p className="text-md leading-7 text-primary">{result.summary}</p>
              <AccountEvidence sources={evidence.cited} cite={evidence.cite} />
              <KnowledgeEvidence policies={evidence.cited.policies} cite={evidence.cite} />
            </section>
          )}

          {view?.proposal && (
            <Step n={3} title="Your agent tries to approve" done={attempt?.kind === 'refused'}>
              <p className="text-sm text-tertiary">Relay proposed opening a case. Only the customer can approve it, so the delegated token should be refused.</p>
              <div>
                <Button color="secondary" size="md" iconLeading={Lock01} onClick={() => void tryApprove()}>
                  Try to approve with the delegated token
                </Button>
              </div>
              {attempt && (
                <p role="status" className={cx('flex items-center gap-2 text-sm font-medium', attempt.kind === 'refused' ? 'text-success-primary' : 'text-error-primary')}>
                  {attempt.kind === 'refused' ? (
                    <BadgeWithIcon type="pill-color" color="success" size="sm" iconLeading={ShieldTick}>
                      Boundary held
                    </BadgeWithIcon>
                  ) : null}
                  {attempt.text}
                </p>
              )}
            </Step>
          )}

          {view && (
            <details className="rounded-xl p-5 ring-1 ring-secondary ring-inset">
              <summary className="cursor-pointer text-sm font-semibold text-secondary">Recorded trace</summary>
              <div className="mt-4">
                <TraceTimeline view={view} />
              </div>
            </details>
          )}
        </div>

        <aside aria-label="How the request travels" className="flex flex-col gap-3 xl:sticky xl:top-6 xl:self-start">
          <h2 className="text-sm font-semibold text-tertiary">How the request travels</h2>
          <DelegationFlow grant={grant} view={view} requestError={error} attempt={attempt} />
          <p className="text-xs text-quaternary">Plain HTTP with a scoped token. Not an agent-to-agent protocol, and no claim of compatibility with one.</p>
        </aside>
      </div>
    </div>
  )
}
