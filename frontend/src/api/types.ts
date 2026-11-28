import type { components } from './schema'

type S = components['schemas']

export type AdapterKind = 'mock' | 'http'

export type Principal = S['PrincipalOut']
export type Role = Principal['role']
export type Session = S['SessionOut']
export type ServerMeta = S['MetaOut']
export type Scenario = S['ScenarioOut']

export type Evidence = S['Evidence']
export type EvidenceKind = Evidence['kind']
export type FactValue = Evidence['facts'][string]

export type ProposalPayload = S['ProposalPayload']
export type Proposal = S['ProposalOut']
export type ProposalStatus = Proposal['status']
export type LoanOption = S['LoanOption']
export type RunResult = S['RunResult']
export type Outcome = RunResult['outcome']
export type ToolStatus = S['ToolFinishedData']['status']

export type RunEvent =
  | S['RunStartedEvent']
  | S['ToolStartedEvent']
  | S['ToolFinishedEvent']
  | S['EvidenceAddedEvent']
  | S['ProposalCreatedEvent']
  | S['RunCompletedEvent']
  | S['RunFailedEvent']
export type RunEventType = RunEvent['type']

export type Run = S['RunOut']
export type RunStatus = Run['status']
export type RunMode = Run['mode']
export type RunSummary = S['RunSummaryOut']
export type Message = S['MessageOut']
export type CaseResult = S['CaseOut']
export type DelegatedGrant = S['DelegatedGrantOut']

export type Ratio = S['Ratio']
export type EvalMetrics = S['EvalMetrics']
export type EvalFailure = S['EvalFailure']
export type EvalSystemReport = S['EvalSystemReport']
export type EvalReport = S['EvalReportOut']
export type RetrievalReport = S['RetrievalReportOut']
export type RetrievalMethod = S['RetrievalMethod']
export type RetrievalSplit = S['RetrievalSplit']
