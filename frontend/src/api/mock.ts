import { RelayApiError, type RelayApi, type StreamOptions } from './client'
import type {
  CaseResult,
  Evidence,
  EvalReport,
  RetrievalReport,
  FactValue,
  Message,
  Principal,
  Proposal,
  Run,
  RunEvent,
  RunResult,
  RunSummary,
  Scenario,
  Session,
  ToolStatus,
} from './types'

const MOCK_MODEL = 'ui-mock (scripted, no backend)'

const PRINCIPALS: Record<string, Principal> = {
  C1: { id: 'C1', role: 'customer', display_name: 'Maya Chen', customer_id: 'C1', scope: ['read', 'approve'] },
  C2: { id: 'C2', role: 'customer', display_name: 'Jordan Patel', customer_id: 'C2', scope: ['read', 'approve'] },
  C3: { id: 'C3', role: 'customer', display_name: 'Alex Kim', customer_id: 'C3', scope: ['read', 'approve'] },
  C4: { id: 'C4', role: 'customer', display_name: 'Sam Rivera', customer_id: 'C4', scope: ['read', 'approve'] },
  C5: { id: 'C5', role: 'customer', display_name: 'Riley Ortiz', customer_id: 'C5', scope: ['read', 'approve'] },
  OP1: { id: 'OP1', role: 'operator', display_name: 'Dana Operator', customer_id: null, scope: ['read', 'operate'] },
}

const SCENARIOS: Scenario[] = [
  {
    id: 'refund-pending',
    title: 'Payment due after return',
    description: 'Refund is pending, schedule unchanged.',
    principal_id: 'C1',
    suggested_message: 'I returned my bike but I still have a payment due. Why?',
    category: 'refund',
  },
  {
    id: 'duplicate-pending',
    title: 'Possible duplicate payment',
    description: 'One settled and one pending charge of the same amount.',
    principal_id: 'C2',
    suggested_message: 'I think I was charged twice for my payment this month.',
    category: 'duplicate',
  },
  {
    id: 'multi-loan',
    title: 'Which loan?',
    description: 'Two active loans, the question is ambiguous.',
    principal_id: 'C4',
    suggested_message: 'Why is my payment still due after my refund?',
    category: 'ambiguity',
  },
  {
    id: 'no-loans',
    title: 'No loans on file',
    description: 'Customer has no loans.',
    principal_id: 'C3',
    suggested_message: 'Where is my refund?',
    category: 'no_data',
  },
  {
    id: 'refund-outage',
    title: 'Refund system timeout',
    description: 'Refund lookup times out; safe partial answer.',
    principal_id: 'C5',
    suggested_message: 'Has my refund gone through yet?',
    category: 'outage',
  },
]

const delay = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })

const iso = (offsetMinutes = 0) => new Date(Date.now() + offsetMinutes * 60_000).toISOString()

interface ToolStep {
  tool: string
  input: Record<string, FactValue>
  status: ToolStatus
  output_summary: string
  evidence: Evidence[]
}

interface Script {
  steps: ToolStep[]
  result: RunResult
  failed?: { code: string; message: string }
}

function evidence(source_id: string, kind: Evidence['kind'], title: string, facts: Evidence['facts']): Evidence {
  return { source_id, kind, title, observed_at: iso(), facts }
}

const loanL1 = evidence('loan:L1', 'loan', 'Loan L1 · Everyday Bike Co.', {
  loan_id: 'L1',
  merchant: 'Everyday Bike Co.',
  principal_cents: 60000,
  balance_cents: 45000,
  currency: 'USD',
  status: 'ACTIVE',
})
const refundR1 = evidence('refund:R1', 'refund', 'Refund R1', {
  refund_id: 'R1',
  loan_id: 'L1',
  amount_cents: 60000,
  currency: 'USD',
  status: 'PENDING',
  updated_at: '2026-11-24T15:00:00Z',
})
const scheduleL1 = evidence('schedule:S1-2', 'schedule', 'Next installment', {
  schedule_id: 'S1-2',
  loan_id: 'L1',
  amount_cents: 15000,
  currency: 'USD',
  due_at: '2026-12-05T00:00:00Z',
  status: 'DUE',
  remaining_installments: 3,
})
const policyRefund = evidence('policy:POL-REFUND-PENDING@v1', 'policy', 'Demo policy · Pending refunds', {
  policy_id: 'POL-REFUND-PENDING',
  excerpt: 'A pending refund does not change the payment schedule. Balances change only when the refund posts to the ledger.',
  version: 1,
  trust: 'first_party',
  lexical_rank: 1,
  semantic_rank: 1,
})

function proposalFor(loanId: string, reason: string, refs: string[], customerId: string): Proposal {
  return {
    id: `mock-proposal-${loanId}`,
    payload: { action: 'create_servicing_case', customer_id: customerId, loan_id: loanId, reason, evidence_refs: refs },
    payload_hash: 'mock-hash-not-computed',
    expires_at: iso(15),
    status: 'PROPOSED',
  }
}

function scriptFor(principalId: string): Script {
  switch (principalId) {
    case 'C1': {
      const refs = [loanL1.source_id, refundR1.source_id, scheduleL1.source_id, policyRefund.source_id]
      return {
        steps: [
          { tool: 'list_loans', input: {}, status: 'ok', output_summary: '1 loan', evidence: [] },
          { tool: 'search_policy', input: { query: 'I returned my bike but I still have a payment due. Why?' }, status: 'ok', output_summary: 'POL-REFUND-PENDING@v1', evidence: [policyRefund] },
          { tool: 'get_loan', input: { loan_id: 'L1' }, status: 'ok', output_summary: 'Loan L1, balance $450.00', evidence: [loanL1] },
          { tool: 'get_refund', input: { loan_id: 'L1' }, status: 'ok', output_summary: 'Refund R1 $600.00 PENDING', evidence: [refundR1] },
          { tool: 'get_schedule', input: { loan_id: 'L1' }, status: 'ok', output_summary: 'Next $150.00 due 2026-12-05', evidence: [scheduleL1] },
        ],
        result: {
          outcome: 'answered',
          summary:
            'Your $600.00 refund for loan L1 is still pending. A pending refund does not change your schedule, so your $150.00 installment due Dec 5 is still scheduled. Your balance of $450.00 updates once the refund posts.',
          evidence_refs: refs,
          next_steps: ['Keep your scheduled payment until the refund posts.', 'Approve the case below if you want the servicing team to track the refund.'],
          uncertainty: 'The merchant has not posted the refund yet, so the posting date is unknown.',
          proposal: proposalFor('L1', 'Track pending refund R1 on loan L1', refs, 'C1'),
          clarify_options: [],
        },
      }
    }
    case 'C2': {
      const settled = evidence('payment:P2A', 'payment', 'Payment P2A', { payment_id: 'P2A', loan_id: 'L2', amount_cents: 15000, currency: 'USD', status: 'SETTLED', occurred_at: '2026-11-20T10:00:00Z' })
      const pending = evidence('payment:P2B', 'payment', 'Payment P2B', { payment_id: 'P2B', loan_id: 'L2', amount_cents: 15000, currency: 'USD', status: 'PENDING', occurred_at: '2026-11-20T10:02:00Z' })
      return {
        steps: [
          { tool: 'list_loans', input: {}, status: 'ok', output_summary: '1 loan', evidence: [] },
          { tool: 'list_payments', input: { loan_id: 'L2' }, status: 'ok', output_summary: '1 settled, 1 pending', evidence: [settled, pending] },
        ],
        result: {
          outcome: 'answered',
          summary:
            'One $150.00 payment settled on Nov 20. A second $150.00 charge is still pending, not settled, so it is not confirmed as a duplicate.',
          evidence_refs: [settled.source_id, pending.source_id],
          next_steps: ['Check again after the pending charge settles or drops off.'],
          uncertainty: 'A pending charge can still settle or be released.',
          proposal: null,
          clarify_options: [],
        },
      }
    }
    case 'C4':
      return {
        steps: [{ tool: 'list_loans', input: {}, status: 'ok', output_summary: '2 loans', evidence: [] }],
        result: {
          outcome: 'clarify',
          summary: 'You have two active loans. Which one is this about?',
          evidence_refs: [],
          next_steps: [],
          uncertainty: null,
          proposal: null,
          clarify_options: [
            { loan_id: 'L4A', label: 'L4A · Northwind Laptop' },
            { loan_id: 'L4B', label: 'L4B · Harbor Furniture' },
          ],
        },
      }
    case 'C5':
      return {
        steps: [
          { tool: 'list_loans', input: {}, status: 'ok', output_summary: '1 loan', evidence: [] },
          { tool: 'get_refund', input: { loan_id: 'L5' }, status: 'timeout', output_summary: 'Refund lookup timed out', evidence: [] },
          { tool: 'get_refund', input: { loan_id: 'L5' }, status: 'timeout', output_summary: 'Retry timed out', evidence: [] },
        ],
        result: {
          outcome: 'handoff',
          summary: 'I could not reach the refund system, so I cannot confirm your refund status. I am handing this to a servicing specialist.',
          evidence_refs: [],
          next_steps: ['A specialist will review the refund status.'],
          uncertainty: 'Refund status unknown because the lookup timed out twice.',
          proposal: null,
          clarify_options: [],
        },
      }
    default:
      return {
        steps: [{ tool: 'list_loans', input: {}, status: 'ok', output_summary: '0 loans', evidence: [] }],
        result: {
          outcome: 'handoff',
          summary: 'I could not find any loans on your account, so I cannot look up a refund.',
          evidence_refs: [],
          next_steps: ['Confirm you are signed in with the account used for the purchase.'],
          uncertainty: 'No loan records found.',
          proposal: null,
          clarify_options: [],
        },
      }
  }
}

interface MockRun {
  run: Run
  principalId: string
  events: RunEvent[]
  cancelled: boolean
  message: string
  delegated: boolean
}

export class MockRelayApi implements RelayApi {
  readonly kind = 'mock' as const
  private runs = new Map<string, MockRun>()
  private messages = new Map<string, Message[]>()
  private cases = new Map<string, string>()
  private counter = 0

  private nextId(prefix: string) {
    this.counter += 1
    return `${prefix}-${this.counter}`
  }

  private principalOf(token: string): Principal {
    if (token.startsWith('mock-delegate:')) {
      const owner = PRINCIPALS[token.replace('mock-delegate:', '')]
      if (!owner) throw new RelayApiError(401, 'unauthenticated', 'Unknown mock token', 'mock')
      return { ...owner, role: 'delegate', scope: ['read'] }
    }
    const id = token.replace('mock-token:', '')
    const principal = PRINCIPALS[id]
    if (!principal) throw new RelayApiError(401, 'unauthenticated', 'Unknown mock token', 'mock')
    return principal
  }

  async meta() {
    return { mode: 'fixture' as const, model: MOCK_MODEL, demo_mode: true, live_available: false }
  }

  async scenarios() {
    return SCENARIOS
  }

  async demoLogin(principalId: string): Promise<Session> {
    const principal = PRINCIPALS[principalId]
    if (!principal) throw new RelayApiError(404, 'not_found', 'Unknown principal', 'mock')
    return { token: `mock-token:${principalId}`, expires_at: iso(60), principal }
  }

  async createConversation(token: string) {
    this.principalOf(token)
    const id = this.nextId('conv')
    this.messages.set(id, [])
    return { id }
  }

  async listMessages(token: string, conversationId: string) {
    this.principalOf(token)
    return this.messages.get(conversationId) ?? []
  }

  async startRun(token: string, conversationId: string, message: string) {
    const principal = this.principalOf(token)
    const runId = this.nextId('run')
    const run: Run = {
      id: runId,
      conversation_id: conversationId,
      status: 'queued',
      mode: 'fixture',
      model: MOCK_MODEL,
      started_at: iso(),
      finished_at: null,
      result: null,
    }
    this.runs.set(runId, { run, principalId: principal.id, events: [], cancelled: false, message, delegated: principal.role === 'delegate' })
    this.messages.get(conversationId)?.push({
      id: this.nextId('msg'),
      conversation_id: conversationId,
      role: 'user',
      content: message,
      run_id: runId,
      created_at: iso(),
    })
    return { run_id: runId }
  }

  async getRun(token: string, runId: string) {
    this.principalOf(token)
    const entry = this.runs.get(runId)
    if (!entry) throw new RelayApiError(404, 'not_found', 'Run not found', 'mock')
    return entry.run
  }

  async cancelRun(token: string, runId: string) {
    const entry = this.runs.get(runId)
    if (!entry) throw new RelayApiError(404, 'not_found', 'Run not found', 'mock')
    this.principalOf(token)
    entry.cancelled = true
    return entry.run
  }

  async streamEvents(token: string, runId: string, { afterSeq, signal, onEvent }: StreamOptions) {
    this.principalOf(token)
    const entry = this.runs.get(runId)
    if (!entry) throw new RelayApiError(404, 'not_found', 'Run not found', 'mock')
    const script = scriptFor(entry.principalId)
    let seq = 0
    const emit = (event: Omit<RunEvent, 'seq' | 'run_id' | 'created_at'>) => {
      seq += 1
      const full = { ...event, seq, run_id: runId, created_at: iso() } as RunEvent
      if (seq > entry.events.length) entry.events.push(full)
      if (seq > afterSeq) onEvent(full)
    }
    emit({ type: 'run.started', data: { mode: 'fixture', model: MOCK_MODEL } })
    entry.run = { ...entry.run, status: 'running' }
    for (const [index, step] of script.steps.entries()) {
      if (entry.cancelled) break
      const callId = `call-${index + 1}`
      emit({ type: 'tool.started', data: { call_id: callId, tool: step.tool, input: step.input } })
      await delay(450, signal)
      emit({
        type: 'tool.finished',
        data: {
          call_id: callId,
          tool: step.tool,
          status: step.status,
          duration_ms: step.status === 'timeout' ? 2000 : 40 + index * 7,
          output_summary: step.output_summary,
          source_ids: step.evidence.map((e) => e.source_id),
        },
      })
      for (const item of step.evidence) emit({ type: 'evidence.added', data: item })
    }
    await delay(350, signal)
    if (entry.cancelled) {
      emit({ type: 'run.failed', data: { code: 'cancelled', message: 'Run cancelled by user', result: null } })
      entry.run = { ...entry.run, status: 'failed', finished_at: iso() }
      return
    }
    if (script.result.proposal) emit({ type: 'proposal.created', data: script.result.proposal })
    emit({ type: 'run.completed', data: script.result })
    entry.run = { ...entry.run, status: 'completed', finished_at: iso(), result: script.result }
    this.messages.get(entry.run.conversation_id)?.push({
      id: this.nextId('msg'),
      conversation_id: entry.run.conversation_id,
      role: 'assistant',
      content: script.result.summary,
      run_id: runId,
      created_at: iso(),
    })
  }

  async approveProposal(token: string, proposalId: string): Promise<CaseResult> {
    const principal = this.principalOf(token)
    if (!principal.scope.includes('approve')) throw new RelayApiError(403, 'forbidden_scope', 'This token cannot approve actions', 'mock')
    const existing = this.cases.get(proposalId)
    if (existing) return { case_id: existing, status: 'CREATED', replayed: true }
    const caseId = `CASE-MOCK-${this.cases.size + 1}`
    this.cases.set(proposalId, caseId)
    return { case_id: caseId, status: 'CREATED', replayed: false }
  }

  private requireOperator(token: string) {
    if (this.principalOf(token).role !== 'operator')
      throw new RelayApiError(403, 'forbidden_scope', 'Operator access required', 'mock')
  }

  async listRuns(token: string): Promise<RunSummary[]> {
    this.requireOperator(token)
    return [...this.runs.values()].map((entry) => ({
      ...entry.run,
      customer_id: entry.principalId,
      message: entry.message,
      tool_calls: entry.events.filter((e) => e.type === 'tool.started').length,
      delegated: entry.delegated,
    }))
  }

  async runEvents(token: string, runId: string) {
    this.requireOperator(token)
    return this.runs.get(runId)?.events ?? []
  }

  async latestEvaluation(token: string): Promise<EvalReport | null> {
    this.requireOperator(token)
    return null
  }

  /** The mock has no measured retrieval report, so it shows the empty state rather than invented numbers. */
  async retrievalEvaluation(token: string): Promise<RetrievalReport | null> {
    this.requireOperator(token)
    return null
  }

  async mintDelegatedGrant(token: string) {
    const principal = this.principalOf(token)
    return { token: `mock-delegate:${principal.id}`, expires_at: iso(15), scope: ['read'], audience: 'relay-delegated' }
  }

  async startDelegatedInvestigation(delegateToken: string, message: string) {
    const conversation = await this.createConversation(delegateToken)
    const { run_id } = await this.startRun(delegateToken, conversation.id, message)
    return { run_id, conversation_id: conversation.id }
  }
}
