import { CheckCircle, ChevronDown, XCircle } from '@untitledui/icons'
import { cx } from '@/utils/cx'
import type { RunView, ToolCallView } from '../workspace/runState'

/** Customer wording for each read-only tool. A tool missing here still shows, as "Reading your records". */
const STEP: Record<string, { running: string; done: string; failed: string }> = {
  list_loans: { running: 'Finding your loans', done: 'Found your loans', failed: 'Could not list your loans' },
  get_loan: { running: 'Reviewing your loan', done: 'Reviewed your loan', failed: 'That loan is not on your account' },
  get_refund: { running: 'Checking your refund', done: 'Checked your refund', failed: 'The refund system did not respond' },
  list_payments: { running: 'Reviewing your payments', done: 'Reviewed your payments', failed: 'Could not read your payments' },
  get_schedule: { running: 'Checking your payment schedule', done: 'Checked your payment schedule', failed: 'Could not read your schedule' },
  search_policy: { running: 'Checking relevant policies', done: 'Checked relevant policies', failed: 'Policy search failed' },
}
const FALLBACK = { running: 'Reading your records', done: 'Read your records', failed: 'A record could not be read' }

type StepState = 'running' | 'done' | 'failed'

interface Step {
  key: string
  label: string
  state: StepState
}

function toolStep(call: ToolCallView): Step {
  const words = STEP[call.tool] ?? FALLBACK
  const state: StepState = call.status === 'running' ? 'running' : call.status === 'ok' ? 'done' : 'failed'
  return { key: call.call_id, label: words[state], state }
}

/** Only recorded events become steps: run.started, each tool call, and the run's end. */
export function stepsFor(view: RunView): Step[] {
  const steps: Step[] = []
  if (view.mode !== null) steps.push({ key: 'start', label: 'Read your question', state: 'done' })
  steps.push(...view.tools.map(toolStep))
  if (view.status === 'completed' && view.result) {
    const end = { answered: 'Checked the answer against your records', clarify: 'Asked which loan you mean', handoff: 'Passed your question to a specialist' }[
      view.result.outcome
    ]
    steps.push({ key: 'end', label: end, state: 'done' })
  }
  if (view.status === 'failed') steps.push({ key: 'end', label: view.error?.code === 'cancelled' ? 'Stopped at your request' : 'Stopped before an answer', state: 'failed' })
  return steps
}

function StepIcon({ state }: { state: StepState }) {
  if (state === 'running')
    return <span aria-hidden className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand border-t-transparent motion-reduce:animate-none" />
  if (state === 'failed') return <XCircle aria-hidden className="size-4 shrink-0 text-fg-error-secondary" />
  return <CheckCircle aria-hidden className="size-4 shrink-0 text-fg-success-secondary" />
}

function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex flex-col gap-2" aria-label="Investigation steps">
      {steps.map((s) => (
        <li key={s.key} className="flex items-center gap-2.5 text-sm">
          <StepIcon state={s.state} />
          <span className={cx(s.state === 'running' ? 'font-medium text-primary' : s.state === 'failed' ? 'text-error-primary' : 'text-tertiary')}>{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

/** Live while the run works; folds into "How Relay answered" once it ends. */
export function InvestigationProgress({ view }: { view: RunView }) {
  const steps = stepsFor(view)
  const live = view.status === 'queued' || view.status === 'running'
  if (live) {
    const current = steps.findLast((s) => s.state === 'running') ?? steps.at(-1)
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-secondary">
          Investigating{current ? `: ${current.label.toLowerCase()}` : ''}…
        </p>
        <StepList steps={steps.length ? steps : [{ key: 'start', label: 'Starting', state: 'running' }]} />
      </div>
    )
  }
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-sm font-medium text-tertiary outline-focus-ring hover:text-secondary focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
        How Relay answered · {steps.length} steps
        <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">
        <StepList steps={steps} />
      </div>
    </details>
  )
}
