import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw01, SearchLg } from '@untitledui/icons'
import { EmptyState } from '@/components/application/empty-state/empty-state'
import { LoadingIndicator } from '@/components/application/loading-indicator/loading-indicator'
import { SlideoutMenu } from '@/components/application/slideout-menus/slideout-menu'
import { Table, TableCard } from '@/components/application/table/table'
import { Badge } from '@/components/base/badges/badges'
import { ButtonGroup, ButtonGroupItem } from '@/components/base/button-group/button-group'
import { Button } from '@/components/base/buttons/button'
import { Input } from '@/components/base/input/input'
import { Alert } from '@/components/relay/alert'
import { MetricCard } from '@/components/relay/metric-card'
import { PageHeader } from '@/components/relay/page-header'
import { outcomeStatus, runStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import type { RunSummary } from '../../api/types'
import { useApp, useSession } from '../../app/context'
import { OPERATOR_ID } from '../../app/operator'
import { formatDuration } from '../../components/format'
import { TraceTimeline } from '../trace/TraceTimeline'
import { applyEvent, initialRunView, type RunView } from '../workspace/runState'

type Filter = 'all' | 'answered' | 'clarify' | 'handoff' | 'failed'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'answered', label: 'Answered' },
  { id: 'clarify', label: 'Clarify' },
  { id: 'handoff', label: 'Handed off' },
  { id: 'failed', label: 'Failed' },
]

function matches(run: RunSummary, filter: Filter, query: string) {
  if (filter === 'failed' && run.status !== 'failed') return false
  if (filter !== 'all' && filter !== 'failed' && run.result?.outcome !== filter) return false
  const q = query.trim().toLowerCase()
  return !q || run.message.toLowerCase().includes(q) || run.customer_id.toLowerCase().includes(q) || run.id.startsWith(q)
}

const durationMs = (run: RunSummary) => (run.finished_at ? new Date(run.finished_at).getTime() - new Date(run.started_at).getTime() : null)

const started = (value: string) =>
  new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })

export function RunsPage() {
  const { api } = useApp()
  const { session, error: sessionError } = useSession(OPERATOR_ID)
  const [runs, setRuns] = useState<RunSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ run: RunSummary; view: RunView | null; error: string | null } | null>(null)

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

  const openRun = async (run: RunSummary) => {
    if (!session) return
    setOpen({ run, view: null, error: null })
    try {
      const events = await api.runEvents(session.token, run.id)
      setOpen({ run, view: events.reduce(applyEvent, initialRunView(run.id)), error: null })
    } catch (err) {
      setOpen({ run, view: null, error: err instanceof Error ? err.message : 'Failed to load trace' })
    }
  }

  const shown = useMemo(() => (runs ?? []).filter((r) => matches(r, filter, query)), [runs, filter, query])
  const counts = useMemo(() => {
    const list = runs ?? []
    return {
      total: list.length,
      answered: list.filter((r) => r.result?.outcome === 'answered').length,
      handoff: list.filter((r) => r.result?.outcome === 'handoff').length,
      failed: list.filter((r) => r.status === 'failed').length,
      delegated: list.filter((r) => r.delegated).length,
    }
  }, [runs])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Agent Runs"
        description={
          <span data-testid="operator-banner">
            Operator view{session ? ` · ${session.principal.display_name}` : ''} · every run across fictional customers, read-only, cannot approve customer actions
          </span>
        }
        actions={
          <Button color="secondary" size="sm" iconLeading={RefreshCw01} onClick={load} isDisabled={!session}>
            Refresh
          </Button>
        }
      />
      <div className="flex flex-col gap-6 px-4 py-6 md:px-8">
        {sessionError && <Alert tone="error" title="Operator sign-in failed">{sessionError}</Alert>}
        {error && <Alert tone="error" title="Could not load runs">{error}</Alert>}

        {runs && (
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-5" aria-label="Run summary">
            <MetricCard label="Runs shown" value={counts.total} detail="Newest 100" />
            <MetricCard label="Answered" value={counts.answered} detail={`of ${counts.total}`} />
            <MetricCard label="Handed off" value={counts.handoff} detail={`of ${counts.total}`} />
            <MetricCard label="Failed" value={counts.failed} detail="Errors, timeouts, cancels" tone={counts.failed > 0 ? 'bad' : 'neutral'} />
            <MetricCard label="Delegated" value={counts.delegated} detail="By a personal agent" />
          </section>
        )}

        <TableCard.Root>
          <div className="flex flex-col gap-3 border-b border-secondary px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
            <ButtonGroup
              aria-label="Filter runs by outcome"
              size="sm"
              selectionMode="single"
              disallowEmptySelection
              selectedKeys={[filter]}
              onSelectionChange={(keys) => {
                const [key] = [...keys]
                if (key) setFilter(key as Filter)
              }}
            >
              {FILTERS.map((f) => (
                <ButtonGroupItem key={f.id} id={f.id}>
                  {f.label}
                </ButtonGroupItem>
              ))}
            </ButtonGroup>
            <Input aria-label="Search runs" placeholder="Search question, customer or run ID" icon={SearchLg} size="sm" className="md:max-w-80" value={query} onChange={setQuery} />
          </div>

          {!runs && !error && (
            <div className="py-16">
              <LoadingIndicator type="line-simple" size="md" label="Loading runs" />
            </div>
          )}
          {runs && shown.length === 0 && (
            <div className="py-12">
              <EmptyState size="sm">
                <EmptyState.Header>
                  <EmptyState.FeaturedIcon color="gray" />
                </EmptyState.Header>
                <EmptyState.Content>
                  <EmptyState.Title>{runs.length === 0 ? 'No runs yet' : 'No runs match'}</EmptyState.Title>
                  <EmptyState.Description>
                    {runs.length === 0 ? 'Runs appear here after a customer or a personal agent asks a question.' : 'Try another filter or search.'}
                  </EmptyState.Description>
                </EmptyState.Content>
              </EmptyState>
            </div>
          )}
          {shown.length > 0 && (
            <Table aria-label="Agent runs" size="sm">
              <Table.Header>
                <Table.Head id="question" label="Question" isRowHeader className="w-full" />
                <Table.Head id="customer" label="Customer" />
                <Table.Head id="outcome" label="Outcome" />
                <Table.Head id="tools" label="Tools" className="hidden lg:table-cell" />
                <Table.Head id="duration" label="Duration" className="hidden xl:table-cell" />
                <Table.Head id="mode" label="Engine" className="hidden 2xl:table-cell" />
                <Table.Head id="started" label="Started" className="hidden 2xl:table-cell" />
                <Table.Head id="actions" label="" />
              </Table.Header>
              <Table.Body items={shown}>
                {(run) => {
                  const ms = durationMs(run)
                  return (
                    <Table.Row id={run.id}>
                      <Table.Cell className="max-w-[14rem] md:max-w-[22rem]">
                        <p className="truncate font-medium text-primary" title={run.message}>
                          {run.message}
                        </p>
                        <p className="font-mono text-xs text-quaternary">{run.id.slice(0, 8)}</p>
                      </Table.Cell>
                      <Table.Cell className="whitespace-nowrap">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-xs text-secondary">{run.customer_id}</span>
                          {run.delegated && (
                            <Badge type="pill-color" color="indigo" size="sm">
                              Delegated
                            </Badge>
                          )}
                        </span>
                      </Table.Cell>
                      <Table.Cell>
                        {run.status === 'failed' || !run.result ? <StatusBadge look={runStatus(run.status)} /> : <StatusBadge look={outcomeStatus(run.result.outcome)} />}
                      </Table.Cell>
                      <Table.Cell className="hidden tabular-nums lg:table-cell">{run.tool_calls}</Table.Cell>
                      <Table.Cell className="hidden whitespace-nowrap tabular-nums xl:table-cell">{ms === null ? '—' : formatDuration(ms)}</Table.Cell>
                      <Table.Cell className="hidden whitespace-nowrap text-xs 2xl:table-cell">{run.mode}</Table.Cell>
                      <Table.Cell className="hidden whitespace-nowrap text-xs 2xl:table-cell">{started(run.started_at)}</Table.Cell>
                      <Table.Cell>
                        <Button color="link-color" size="sm" onClick={() => void openRun(run)}>
                          Trace
                        </Button>
                      </Table.Cell>
                    </Table.Row>
                  )
                }}
              </Table.Body>
            </Table>
          )}
        </TableCard.Root>
      </div>

      <SlideoutMenu isOpen={open !== null} onOpenChange={(o) => !o && setOpen(null)} isDismissable className="max-w-2xl" dialogClassName="gap-0" dialogLabel="Run trace">
        {({ close }) => (
          <>
            <SlideoutMenu.Header onClose={close} className="pb-4">
              <h2 className="pr-8 text-lg font-semibold text-primary">{open?.run.message}</h2>
              <p className="mt-0.5 text-sm text-tertiary">
                Customer {open?.run.customer_id}
                {open?.run.delegated ? ' · via personal agent' : ''} · {open ? started(open.run.started_at) : ''}
              </p>
            </SlideoutMenu.Header>
            <SlideoutMenu.Content role="region" aria-label="Run detail" className="pb-6">
              {open?.error && <Alert tone="error" title="Could not load trace">{open.error}</Alert>}
              {open && !open.view && !open.error && <LoadingIndicator type="line-simple" size="sm" label="Loading trace" />}
              {open?.run.result && (
                <div className="rounded-xl bg-secondary_subtle p-4 ring-1 ring-secondary ring-inset">
                  <p className="text-xs font-semibold text-tertiary">Answer shown to the customer</p>
                  <p className="mt-1 text-sm text-primary">{open.run.result.summary}</p>
                </div>
              )}
              {open?.view && <TraceTimeline view={open.view} />}
            </SlideoutMenu.Content>
          </>
        )}
      </SlideoutMenu>
    </div>
  )
}
