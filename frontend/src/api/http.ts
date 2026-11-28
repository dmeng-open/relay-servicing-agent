import { RelayApiError, type RelayApi, type StreamOptions } from './client'
import type {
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

async function parseError(response: Response): Promise<RelayApiError> {
  try {
    const body = (await response.json()) as { code?: string; message?: string; request_id?: string }
    return new RelayApiError(response.status, body.code ?? 'error', body.message ?? response.statusText, body.request_id ?? 'n/a')
  } catch {
    return new RelayApiError(response.status, 'error', response.statusText || 'Request failed', 'n/a')
  }
}

export function parseSseBlock(block: string): RunEvent | null {
  let data = ''
  for (const line of block.split('\n')) {
    if (line.startsWith('data: ')) data += line.slice(6)
  }
  return data ? (JSON.parse(data) as RunEvent) : null
}

export class HttpRelayApi implements RelayApi {
  readonly kind = 'http' as const
  private readonly base: string

  constructor(base = '') {
    this.base = base
  }

  private async request<T>(method: string, path: string, token?: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const response = await fetch(`${this.base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    if (!response.ok) throw await parseError(response)
    return (await response.json()) as T
  }

  meta() {
    return this.request<ServerMeta>('GET', '/v1/meta')
  }

  scenarios() {
    return this.request<Scenario[]>('GET', '/v1/demo/scenarios')
  }

  demoLogin(principalId: string) {
    return this.request<Session>('POST', '/v1/auth/demo-login', undefined, { principal_id: principalId })
  }

  createConversation(token: string) {
    return this.request<{ id: string }>('POST', '/v1/conversations', token)
  }

  listMessages(token: string, conversationId: string) {
    return this.request<Message[]>('GET', `/v1/conversations/${encodeURIComponent(conversationId)}/messages`, token)
  }

  startRun(token: string, conversationId: string, message: string) {
    return this.request<{ run_id: string }>('POST', `/v1/conversations/${encodeURIComponent(conversationId)}/runs`, token, { message })
  }

  getRun(token: string, runId: string) {
    return this.request<Run>('GET', `/v1/runs/${encodeURIComponent(runId)}`, token)
  }

  cancelRun(token: string, runId: string) {
    return this.request<Run>('POST', `/v1/runs/${encodeURIComponent(runId)}/cancel`, token)
  }

  async streamEvents(token: string, runId: string, { afterSeq, signal, onEvent }: StreamOptions) {
    const response = await fetch(`${this.base}/v1/runs/${encodeURIComponent(runId)}/events`, {
      headers: { Authorization: `Bearer ${token}`, 'Last-Event-ID': String(afterSeq), Accept: 'text/event-stream' },
      signal,
    })
    if (!response.ok || !response.body) throw await parseError(response)
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value.replace(/\r\n/g, '\n')
      let boundary = buffer.indexOf('\n\n')
      while (boundary !== -1) {
        const event = parseSseBlock(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + 2)
        if (event) onEvent(event)
        boundary = buffer.indexOf('\n\n')
      }
    }
  }

  approveProposal(token: string, proposalId: string, payloadHash: string) {
    return this.request<CaseResult>('POST', `/v1/proposals/${encodeURIComponent(proposalId)}/approve`, token, { payload_hash: payloadHash })
  }

  listRuns(token: string) {
    return this.request<RunSummary[]>('GET', '/v1/runs', token)
  }

  runEvents(token: string, runId: string) {
    return this.request<RunEvent[]>('GET', `/v1/runs/${encodeURIComponent(runId)}/trace`, token)
  }

  latestEvaluation(token: string) {
    return this.request<EvalReport | null>('GET', '/v1/evaluations/latest', token)
  }

  retrievalEvaluation(token: string) {
    return this.request<RetrievalReport | null>('GET', '/v1/evaluations/retrieval', token)
  }

  mintDelegatedGrant(token: string) {
    return this.request<DelegatedGrant>('POST', '/v1/delegated/grants', token)
  }

  startDelegatedInvestigation(delegateToken: string, message: string) {
    return this.request<{ run_id: string; conversation_id: string }>('POST', '/v1/delegated/investigations', delegateToken, { message })
  }
}
