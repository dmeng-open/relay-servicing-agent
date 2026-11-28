import type {
  AdapterKind,
  CaseResult,
  DelegatedGrant,
  EvalReport,
  RetrievalReport,
  Message,
  Run,
  RunEvent,
  RunSummary,
  Scenario,
  ServerMeta,
  Session,
} from './types'

export interface StreamOptions {
  afterSeq: number
  signal: AbortSignal
  onEvent: (event: RunEvent) => void
}

export interface RelayApi {
  readonly kind: AdapterKind
  meta(): Promise<ServerMeta>
  scenarios(): Promise<Scenario[]>
  demoLogin(principalId: string): Promise<Session>
  createConversation(token: string): Promise<{ id: string }>
  listMessages(token: string, conversationId: string): Promise<Message[]>
  startRun(token: string, conversationId: string, message: string): Promise<{ run_id: string }>
  getRun(token: string, runId: string): Promise<Run>
  cancelRun(token: string, runId: string): Promise<Run>
  streamEvents(token: string, runId: string, options: StreamOptions): Promise<void>
  approveProposal(token: string, proposalId: string, payloadHash: string): Promise<CaseResult>
  listRuns(token: string): Promise<RunSummary[]>
  runEvents(token: string, runId: string): Promise<RunEvent[]>
  latestEvaluation(token: string): Promise<EvalReport | null>
  retrievalEvaluation(token: string): Promise<RetrievalReport | null>
  mintDelegatedGrant(token: string): Promise<DelegatedGrant>
  startDelegatedInvestigation(delegateToken: string, message: string): Promise<{ run_id: string; conversation_id: string }>
}

export class RelayApiError extends Error {
  readonly code: string
  readonly status: number
  readonly requestId: string

  constructor(status: number, code: string, message: string, requestId: string) {
    super(message)
    this.status = status
    this.code = code
    this.requestId = requestId
  }
}
