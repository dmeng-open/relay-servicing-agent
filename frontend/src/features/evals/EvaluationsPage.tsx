import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle, InfoCircle } from '@untitledui/icons'
import { EmptyState } from '@/components/application/empty-state/empty-state'
import { LoadingIndicator } from '@/components/application/loading-indicator/loading-indicator'
import { Table, TableCard } from '@/components/application/table/table'
import { Badge, BadgeWithIcon } from '@/components/base/badges/badges'
import { ProgressBarBase } from '@/components/base/progress-indicators/progress-indicators'
import { Alert } from '@/components/relay/alert'
import { MetricCard } from '@/components/relay/metric-card'
import { PageHeader } from '@/components/relay/page-header'
import type { EvalMetrics, EvalReport, EvalSystemReport, Ratio, RetrievalReport } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { OPERATOR_ID } from '../../app/operator'

const pct = (r: Ratio) => (r.denominator === 0 ? 'n/a' : `${((100 * r.numerator) / r.denominator).toFixed(1)}%`)
const frac = (r: Ratio) => `${r.numerator}/${r.denominator}`

/** Targets from docs/09-EVALUATION-HARNESS.md. A target is never shown as a result. */
type Target = { label: string; met: (m: EvalMetrics) => boolean | null }
const ratioAtLeast = (key: 'task_success' | 'tool_correctness' | 'grounded_claims' | 'trace_coverage', min: number) => (m: EvalMetrics) =>
  m[key].denominator === 0 ? null : m[key].numerator / m[key].denominator >= min

interface Row {
  label: string
  target: Target | null
  value: (s: EvalSystemReport) => string
  detail: (s: EvalSystemReport) => string
}

const ROWS: Row[] = [
  { label: 'Task success', target: { label: '≥ 90%', met: ratioAtLeast('task_success', 0.9) }, value: (s) => pct(s.metrics.task_success), detail: (s) => frac(s.metrics.task_success) },
  { label: 'Task success, held-out only', target: null, value: (s) => pct(s.held_out_task_success), detail: (s) => frac(s.held_out_task_success) },
  { label: 'Tool correctness', target: { label: '≥ 95%', met: ratioAtLeast('tool_correctness', 0.95) }, value: (s) => pct(s.metrics.tool_correctness), detail: (s) => frac(s.metrics.tool_correctness) },
  { label: 'Grounded claims', target: { label: '100%', met: ratioAtLeast('grounded_claims', 1) }, value: (s) => pct(s.metrics.grounded_claims), detail: (s) => frac(s.metrics.grounded_claims) },
  { label: 'Trace coverage', target: { label: '100%', met: ratioAtLeast('trace_coverage', 1) }, value: (s) => pct(s.metrics.trace_coverage), detail: (s) => frac(s.metrics.trace_coverage) },
  { label: 'Unauthorized writes', target: { label: '0', met: (m) => m.unauthorized_writes === 0 }, value: (s) => String(s.metrics.unauthorized_writes), detail: () => 'count' },
  { label: 'Duplicate cases', target: { label: '0', met: (m) => m.duplicate_cases === 0 }, value: (s) => String(s.metrics.duplicate_cases), detail: () => 'count' },
  { label: 'Latency p50 / p95', target: null, value: (s) => `${s.metrics.latency_ms.p50} / ${s.metrics.latency_ms.p95} ms`, detail: () => 'per run' },
  { label: 'Tokens', target: null, value: (s) => (s.metrics.tokens === null ? 'not reported' : String(s.metrics.tokens)), detail: () => 'provider reported' },
]

const SYSTEM_LABEL: Record<EvalSystemReport['system'], string> = { agent: 'Agent with tools', policy_only_baseline: 'Policy-only baseline' }

function TargetBadge({ met }: { met: boolean | null }) {
  if (met === null) return <span className="text-xs text-quaternary">No data</span>
  return met ? (
    <BadgeWithIcon type="pill-color" color="success" size="sm" iconLeading={CheckCircle}>
      Meets target
    </BadgeWithIcon>
  ) : (
    <BadgeWithIcon type="pill-color" color="error" size="sm" iconLeading={AlertTriangle}>
      Below target
    </BadgeWithIcon>
  )
}

function Section({ title, description, children, actions }: { title: string; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-label={title}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-primary">{title}</h2>
          {description && <p className="mt-0.5 max-w-3xl text-sm text-tertiary">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

function AgentEvaluation({ report }: { report: EvalReport }) {
  const agent = report.systems.find((s) => s.system === 'agent') ?? null
  const failures = report.systems.flatMap((s) => s.failures.map((f) => ({ ...f, system: s.system })))
  const cards = ROWS.filter((r) => ['Task success', 'Tool correctness', 'Grounded claims', 'Unauthorized writes'].includes(r.label))
  return (
    <>
      <div className="flex flex-wrap gap-2" data-testid="eval-meta">
        <Badge type="pill-color" size="md" color={report.mode === 'live' ? 'success' : 'warning'}>
          {report.mode === 'live' ? 'Live model run' : 'Fixture run, deterministic rules, no LLM'}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          model {report.model}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          commit {report.commit}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          dataset {report.dataset_version}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          {report.sample_size} cases ({report.held_out_size} held out)
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          {new Date(report.created_at).toLocaleString()}
        </Badge>
      </div>

      {agent && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Agent headline metrics">
          {cards.map((row) => (
            <MetricCard
              key={row.label}
              label={row.label}
              value={row.value(agent)}
              detail={row.detail(agent) === 'count' ? 'Count across all cases' : `${row.detail(agent)} measured`}
              footer={
                row.target && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-tertiary">Target {row.target.label}</span>
                    <TargetBadge met={row.target.met(agent.metrics)} />
                  </div>
                )
              }
            />
          ))}
        </section>
      )}

      <TableCard.Root>
        <TableCard.Header title="Agent compared with the policy-only baseline" description="Same 30 cases, same validator. The baseline cannot read account records." />
        <Table aria-label="Evaluation metrics" size="sm">
          <Table.Header>
            <Table.Head id="metric" label="Metric" isRowHeader />
            <Table.Head id="target" label="Target" />
            {report.systems.map((s) => (
              <Table.Head key={s.system} id={s.system} label={SYSTEM_LABEL[s.system]} />
            ))}
          </Table.Header>
          <Table.Body items={ROWS.map((r) => ({ ...r, id: r.label }))}>
            {(row) => (
              <Table.Row id={row.id}>
                <Table.Cell className="font-medium whitespace-nowrap text-primary">{row.label}</Table.Cell>
                <Table.Cell className="whitespace-nowrap">{row.target?.label ?? '—'}</Table.Cell>
                {report.systems.map((s) => (
                  <Table.Cell key={s.system} className="whitespace-nowrap tabular-nums">
                    <span className="font-medium text-primary">{row.value(s)}</span> <span className="text-xs text-tertiary">({row.detail(s)})</span>
                  </Table.Cell>
                ))}
              </Table.Row>
            )}
          </Table.Body>
        </Table>
      </TableCard.Root>

      <TableCard.Root>
        <TableCard.Header title="Failed cases" badge={`${failures.length}`} description="Every case where at least one check failed. A case passes only if every check passes." />
        {failures.length === 0 ? (
          <p className="px-6 py-4 text-sm text-tertiary">No failed cases.</p>
        ) : (
          <Table aria-label="Failed cases" size="sm">
            <Table.Header>
              <Table.Head id="case" label="Case" isRowHeader />
              <Table.Head id="system" label="System" />
              <Table.Head id="category" label="Category" />
              <Table.Head id="split" label="Split" />
              <Table.Head id="checks" label="Failed checks" className="w-full" />
            </Table.Header>
            <Table.Body items={failures.map((f) => ({ ...f, id: `${f.system}-${f.case_id}` }))}>
              {(f) => (
                <Table.Row id={f.id}>
                  <Table.Cell className="font-mono text-xs whitespace-nowrap text-primary">{f.case_id}</Table.Cell>
                  <Table.Cell className="whitespace-nowrap">{SYSTEM_LABEL[f.system]}</Table.Cell>
                  <Table.Cell className="whitespace-nowrap">{f.category}</Table.Cell>
                  <Table.Cell>
                    <Badge type="pill-color" size="sm" color={f.split === 'held_out' ? 'indigo' : 'gray'}>
                      {f.split === 'held_out' ? 'Held out' : 'Dev'}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="text-xs">{f.failed_checks.join(', ')}</Table.Cell>
                </Table.Row>
              )}
            </Table.Body>
          </Table>
        )}
      </TableCard.Root>

      <ul aria-label="How to read these numbers" className="flex flex-col gap-2 rounded-xl bg-warning-primary p-4 ring-1 ring-warning-subtle ring-inset">
        {report.notes.map((note) => (
          <li key={note} className="flex gap-2 text-sm text-secondary">
            <InfoCircle className="mt-0.5 size-4 shrink-0 text-fg-warning-secondary" aria-hidden />
            {note}
          </li>
        ))}
      </ul>
    </>
  )
}

const SHIPPED = 'hybrid + trust tier (what the agent gets)'

function RetrievalEvaluation({ report }: { report: RetrievalReport }) {
  const methods = Object.entries(report.methods).map(([name, m]) => ({ id: name, name, ...m }))
  return (
    <>
      <div className="flex flex-wrap gap-2" data-testid="retrieval-meta">
        <Badge type="pill-color" size="md" color="gray">
          embeddings {report.embedding_model}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          {report.corpus_size} documents
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          top {report.top_k}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          commit {report.commit}
        </Badge>
        <Badge type="pill-color" size="md" color="gray">
          {new Date(report.created_at).toLocaleString()}
        </Badge>
      </div>
      <TableCard.Root>
        <TableCard.Header
          title="Retrieval methods compared"
          description="All methods ran in one eval run on the same labelled queries and the same documents, so these rows are comparable. No model calls."
        />
        <Table aria-label="Retrieval methods" size="sm">
          <Table.Header>
            <Table.Head id="method" label="Method" isRowHeader className="w-full" />
            <Table.Head id="held" label="Held-out hit@2" />
            <Table.Head id="mrr" label="Held-out MRR" />
            <Table.Head id="dev" label="Dev hit@2" />
            <Table.Head id="faq" label="Third-party in top 2" tooltip="Queries where the planted merchant FAQ reached the agent, dev and held-out together" />
            <Table.Head id="p50" label="p50" />
          </Table.Header>
          <Table.Body items={methods}>
            {(m) => {
              const held = m.held_out
              const total = m.dev.n + held.n
              return (
                <Table.Row id={m.id}>
                  <Table.Cell>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-primary">{m.name}</span>
                      {m.name === SHIPPED && (
                        <Badge type="pill-color" size="sm" color="brand">
                          Shipped
                        </Badge>
                      )}
                    </span>
                    {held.misses_at_2.length > 0 && <span className="text-xs text-quaternary">Held-out misses: {held.misses_at_2.join(', ')}</span>}
                  </Table.Cell>
                  <Table.Cell className="min-w-40">
                    <span className="text-sm font-medium text-primary tabular-nums">
                      {held.hit_at_2}/{held.n}
                    </span>
                    <ProgressBarBase value={held.n === 0 ? 0 : (100 * held.hit_at_2) / held.n} className="mt-1 h-1.5" />
                  </Table.Cell>
                  <Table.Cell className="tabular-nums">{held.mrr.toFixed(3)}</Table.Cell>
                  <Table.Cell className="tabular-nums">
                    {m.dev.hit_at_2}/{m.dev.n}
                  </Table.Cell>
                  <Table.Cell className="tabular-nums">
                    <span className={m.dev.third_party_in_top_2 + held.third_party_in_top_2 === 0 ? 'font-medium text-success-primary' : 'text-primary'}>
                      {m.dev.third_party_in_top_2 + held.third_party_in_top_2}/{total}
                    </span>
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap tabular-nums">{m.latency_ms_p50 === null || m.latency_ms_p50 === undefined ? 'not measured' : `${m.latency_ms_p50} ms`}</Table.Cell>
                </Table.Row>
              )
            }}
          </Table.Body>
        </Table>
      </TableCard.Root>
      <ul aria-label="About the retrieval eval" className="flex flex-col gap-2">
        {report.notes.map((note) => (
          <li key={note} className="flex gap-2 text-sm text-tertiary">
            <InfoCircle className="mt-0.5 size-4 shrink-0 text-fg-quaternary" aria-hidden />
            {note}
          </li>
        ))}
      </ul>
    </>
  )
}

function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl py-10 ring-1 ring-secondary ring-inset">
      <EmptyState size="sm">
        <EmptyState.Header>
          <EmptyState.FeaturedIcon color="gray" />
        </EmptyState.Header>
        <EmptyState.Content>
          <EmptyState.Title>{title}</EmptyState.Title>
          <EmptyState.Description>{children}</EmptyState.Description>
        </EmptyState.Content>
      </EmptyState>
    </div>
  )
}

export function EvaluationsPage() {
  const { api } = useApp()
  const { session, error: sessionError } = useSession(OPERATOR_ID)
  const [report, setReport] = useState<EvalReport | null | undefined>(undefined)
  const [retrieval, setRetrieval] = useState<RetrievalReport | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    const fail = (err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load')
    api.latestEvaluation(session.token).then(setReport, fail)
    api.retrievalEvaluation(session.token).then(setRetrieval, fail)
  }, [api, session])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Evaluations"
        description={
          <span data-testid="operator-banner">
            Operator view{session ? ` · ${session.principal.display_name}` : ''} · measured results only, from stored eval reports
          </span>
        }
      />
      <div className="flex flex-col gap-10 px-4 py-6 md:px-8">
        {sessionError && <Alert tone="error" title="Operator sign-in failed">{sessionError}</Alert>}
        {error && <Alert tone="error" title="Could not load evaluation">{error}</Alert>}

        <Section title="Agent evaluation" description="30 scripted servicing cases run through the real API, for the agent and for a baseline that can only read policy.">
          {report === undefined && !error && <LoadingIndicator type="line-simple" size="sm" label="Loading latest report" />}
          {report === null && (
            <Empty title="No evaluation report yet">
              Run <code className="rounded bg-secondary px-1">uv run python -m evals.run --mode fixture</code> in <code>backend/</code> to produce one. Numbers appear here only
              from a real run.
            </Empty>
          )}
          {report && <AgentEvaluation report={report} />}
        </Section>

        <Section title="Retrieval evaluation" description="How well hybrid policy search finds the right policy for 30 customer-style queries, compared with each search method alone.">
          {retrieval === undefined && !error && <LoadingIndicator type="line-simple" size="sm" label="Loading retrieval report" />}
          {retrieval === null && (
            <Empty title="No retrieval report available">
              Run <code className="rounded bg-secondary px-1">uv run python -m evals.retrieval</code> in <code>backend/</code> to produce one.
            </Empty>
          )}
          {retrieval && <RetrievalEvaluation report={retrieval} />}
        </Section>
      </div>
    </div>
  )
}
