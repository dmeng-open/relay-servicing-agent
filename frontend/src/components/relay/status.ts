import type { Outcome, RunStatus, ToolStatus } from '../../api/types'

export type StatusColor = 'success' | 'warning' | 'error' | 'brand' | 'gray'

export interface StatusLook {
  color: StatusColor
  label: string
}

/** Every status value the API can return, with one colour and one customer-readable label. */
const STATUS: Record<string, StatusLook> = {
  // Records
  SETTLED: { color: 'success', label: 'Settled' },
  POSTED: { color: 'success', label: 'Posted' },
  PAID: { color: 'success', label: 'Paid' },
  PENDING: { color: 'warning', label: 'Pending' },
  DUE: { color: 'warning', label: 'Due' },
  FAILED: { color: 'error', label: 'Failed' },
  ACTIVE: { color: 'brand', label: 'Active' },
  CLOSED: { color: 'gray', label: 'Closed' },
  // Proposals and cases
  PROPOSED: { color: 'warning', label: 'Awaiting approval' },
  APPROVED: { color: 'success', label: 'Approved' },
  CREATED: { color: 'success', label: 'Created' },
  EXPIRED: { color: 'error', label: 'Expired' },
}

const RUN: Record<RunStatus, StatusLook> = {
  queued: { color: 'warning', label: 'Queued' },
  running: { color: 'warning', label: 'Running' },
  completed: { color: 'success', label: 'Completed' },
  failed: { color: 'error', label: 'Failed' },
}

const TOOL: Record<ToolStatus | 'running', StatusLook> = {
  running: { color: 'warning', label: 'Running' },
  ok: { color: 'success', label: 'OK' },
  error: { color: 'error', label: 'Error' },
  timeout: { color: 'error', label: 'Timed out' },
  denied: { color: 'error', label: 'Denied' },
}

const OUTCOME: Record<Outcome, StatusLook> = {
  answered: { color: 'success', label: 'Answered' },
  clarify: { color: 'brand', label: 'Needs clarification' },
  handoff: { color: 'warning', label: 'Handed off' },
}

function sentenceCase(value: string) {
  const lower = value.replace(/_/g, ' ').toLowerCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

/** Status of a stored record (payment, refund, schedule, loan, proposal). Unknown values stay visible in gray. */
export function recordStatus(value: string): StatusLook {
  return STATUS[value.toUpperCase()] ?? { color: 'gray', label: sentenceCase(value) }
}

export const runStatus = (status: RunStatus): StatusLook => RUN[status]
export const toolStatus = (status: ToolStatus | 'running'): StatusLook => TOOL[status]
export const outcomeStatus = (outcome: Outcome): StatusLook => OUTCOME[outcome]
