import type { Evidence, FactValue, Proposal, RunEvent, RunMode, RunResult, RunStatus, ToolStatus } from '../../api/types'

export interface ToolCallView {
  call_id: string
  tool: string
  input: Record<string, FactValue>
  status: ToolStatus | 'running'
  duration_ms: number | null
  output_summary: string | null
  source_ids: string[]
  started_seq: number
}

export interface RunView {
  run_id: string
  status: RunStatus
  mode: RunMode | null
  model: string | null
  lastSeq: number
  tools: ToolCallView[]
  evidence: Evidence[]
  proposal: Proposal | null
  result: RunResult | null
  error: { code: string; message: string } | null
}

export function initialRunView(runId: string): RunView {
  return {
    run_id: runId,
    status: 'queued',
    mode: null,
    model: null,
    lastSeq: 0,
    tools: [],
    evidence: [],
    proposal: null,
    result: null,
    error: null,
  }
}

export function applyEvent(view: RunView, event: RunEvent): RunView {
  if (event.seq <= view.lastSeq) return view
  const next: RunView = { ...view, lastSeq: event.seq }
  switch (event.type) {
    case 'run.started':
      return { ...next, status: 'running', mode: event.data.mode, model: event.data.model }
    case 'tool.started':
      return {
        ...next,
        tools: [
          ...view.tools,
          {
            call_id: event.data.call_id,
            tool: event.data.tool,
            input: event.data.input,
            status: 'running',
            duration_ms: null,
            output_summary: null,
            source_ids: [],
            started_seq: event.seq,
          },
        ],
      }
    case 'tool.finished':
      return {
        ...next,
        tools: view.tools.map((call) =>
          call.call_id === event.data.call_id
            ? {
                ...call,
                status: event.data.status,
                duration_ms: event.data.duration_ms,
                output_summary: event.data.output_summary,
                source_ids: event.data.source_ids,
              }
            : call,
        ),
      }
    case 'evidence.added':
      return view.evidence.some((e) => e.source_id === event.data.source_id)
        ? next
        : { ...next, evidence: [...view.evidence, event.data] }
    case 'proposal.created':
      return { ...next, proposal: event.data }
    case 'run.completed':
      return { ...next, status: 'completed', result: event.data, proposal: event.data.proposal ?? view.proposal }
    case 'run.failed':
      return {
        ...next,
        status: 'failed',
        result: event.data.result,
        error: { code: event.data.code, message: event.data.message },
      }
  }
}

export function isTerminal(status: RunStatus): boolean {
  return status === 'completed' || status === 'failed'
}
