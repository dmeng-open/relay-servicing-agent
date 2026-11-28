import type { Evidence } from '../../api/types'

/**
 * Typed views of the records tools return. Parsing happens once, here: a record whose facts are missing
 * or have the wrong type becomes `unknown`, and is shown as plain labelled facts instead of a financial
 * component. Components never read `Evidence.facts` directly, so they can only show values a tool returned.
 */

interface Base {
  sourceId: string
  title: string
  observedAt: string
}

export interface LoanRecord extends Base {
  kind: 'loan'
  loanId: string
  merchant: string
  principalCents: number
  balanceCents: number
  currency: string
  status: string
}

export interface PaymentRecord extends Base {
  kind: 'payment'
  paymentId: string
  loanId: string
  amountCents: number
  currency: string
  status: string
  occurredAt: string
}

export interface RefundRecord extends Base {
  kind: 'refund'
  refundId: string
  loanId: string
  amountCents: number
  currency: string
  status: string
  updatedAt: string
}

export interface ScheduleRecord extends Base {
  kind: 'schedule'
  loanId: string
  amountCents: number
  currency: string
  dueAt: string
  status: string
  remainingInstallments: number | null
}

export interface PolicyRecord extends Base {
  kind: 'policy'
  policyId: string
  version: number | null
  trust: 'first_party' | 'third_party'
  excerpt: string
  lexicalRank: number | null
  semanticRank: number | null
}

export interface UnknownRecord extends Base {
  kind: 'unknown'
  evidence: Evidence
}

export type AccountRecord = LoanRecord | PaymentRecord | RefundRecord | ScheduleRecord
export type SourceRecord = AccountRecord | PolicyRecord | UnknownRecord

class Missing extends Error {}

function reader(e: Evidence) {
  const f = e.facts
  return {
    str(key: string): string {
      const v = f[key]
      if (typeof v !== 'string') throw new Missing(key)
      return v
    },
    int(key: string): number {
      const v = f[key]
      if (typeof v !== 'number' || !Number.isInteger(v)) throw new Missing(key)
      return v
    },
    optInt(key: string): number | null {
      const v = f[key]
      return typeof v === 'number' && Number.isInteger(v) ? v : null
    },
  }
}

export function parseRecord(e: Evidence): SourceRecord {
  const base = { sourceId: e.source_id, title: e.title, observedAt: e.observed_at }
  const r = reader(e)
  try {
    switch (e.kind) {
      case 'loan':
        return {
          ...base,
          kind: 'loan',
          loanId: r.str('loan_id'),
          merchant: r.str('merchant'),
          principalCents: r.int('principal_cents'),
          balanceCents: r.int('balance_cents'),
          currency: r.str('currency'),
          status: r.str('status'),
        }
      case 'payment':
        return {
          ...base,
          kind: 'payment',
          paymentId: r.str('payment_id'),
          loanId: r.str('loan_id'),
          amountCents: r.int('amount_cents'),
          currency: r.str('currency'),
          status: r.str('status'),
          occurredAt: r.str('occurred_at'),
        }
      case 'refund':
        return {
          ...base,
          kind: 'refund',
          refundId: r.str('refund_id'),
          loanId: r.str('loan_id'),
          amountCents: r.int('amount_cents'),
          currency: r.str('currency'),
          status: r.str('status'),
          updatedAt: r.str('updated_at'),
        }
      case 'schedule':
        return {
          ...base,
          kind: 'schedule',
          loanId: r.str('loan_id'),
          amountCents: r.int('amount_cents'),
          currency: r.str('currency'),
          dueAt: r.str('due_at'),
          status: r.str('status'),
          remainingInstallments: r.optInt('remaining_installments'),
        }
      case 'policy': {
        const trust = r.str('trust')
        if (trust !== 'first_party' && trust !== 'third_party') throw new Missing('trust')
        return {
          ...base,
          kind: 'policy',
          policyId: r.str('policy_id'),
          version: r.optInt('version'),
          trust,
          excerpt: r.str('excerpt'),
          lexicalRank: r.optInt('lexical_rank'),
          semanticRank: r.optInt('semantic_rank'),
        }
      }
    }
  } catch (err) {
    if (!(err instanceof Missing)) throw err
  }
  return { ...base, kind: 'unknown', evidence: e }
}

export interface GroupedSources {
  loans: LoanRecord[]
  payments: PaymentRecord[]
  refunds: RefundRecord[]
  schedules: ScheduleRecord[]
  policies: PolicyRecord[]
  unknown: UnknownRecord[]
}

export function groupRecords(records: SourceRecord[]): GroupedSources {
  const g: GroupedSources = { loans: [], payments: [], refunds: [], schedules: [], policies: [], unknown: [] }
  for (const rec of records) {
    switch (rec.kind) {
      case 'loan':
        g.loans.push(rec)
        break
      case 'payment':
        g.payments.push(rec)
        break
      case 'refund':
        g.refunds.push(rec)
        break
      case 'schedule':
        g.schedules.push(rec)
        break
      case 'policy':
        g.policies.push(rec)
        break
      case 'unknown':
        g.unknown.push(rec)
        break
    }
  }
  return g
}

/** Charges in the order they happened, which is how the comparison shows them. */
export const byTime = (payments: PaymentRecord[]) => [...payments].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))

/** The order sources are shown in: charges, then account cards grouped by meaning, then policies. Must match AccountEvidence. */
export function displayOrder(g: GroupedSources): string[] {
  return [...byTime(g.payments), ...g.refunds, ...g.schedules, ...g.loans, ...g.unknown, ...g.policies].map((r) => r.sourceId)
}

/** An answer may cite the same record twice; it is one source. */
export const uniqueRefs = (refs: string[]) => [...new Set(refs)]

/**
 * Citation numbers follow the order sources appear on screen, so the cards read 1, 2, 3 from the top.
 * A cited ID with no matching record still gets a number, after the others.
 */
export function citationNumbers(shown: string[], refs: string[]): Map<string, number> {
  const ordered = [...shown, ...refs.filter((ref) => !shown.includes(ref))]
  return new Map(ordered.map((ref, i) => [ref, i + 1]))
}

/** DOM id for a cited source inside one turn. Turn-scoped, so the same record cited in two answers gets two ids. */
export function sourceAnchor(turnId: string, sourceId: string) {
  return `src-${turnId}-${sourceId.replace(/[^A-Za-z0-9-]/g, '_')}`
}
