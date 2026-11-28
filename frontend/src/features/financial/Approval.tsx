import { useEffect, useState } from 'react'
import { CheckCircle, FileCheck02, RefreshCw01 } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { CloseButton } from '@/components/base/buttons/close-button'
import { Dialog, Modal, ModalOverlay } from '@/components/application/modals/modal'
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon'
import { Alert } from '@/components/relay/alert'
import { recordStatus } from '@/components/relay/status'
import { StatusBadge } from '@/components/relay/status-badge'
import type { Proposal } from '../../api/types'
import { formatTime } from '../../components/format'
import type { ApprovalState } from '../workspace/useConversation'

const ACTION_LABEL: Record<Proposal['payload']['action'], string> = { create_servicing_case: 'Open a servicing case' }
const EFFECT = 'A servicing specialist receives a case with the records cited above. Nothing changes on your loan and no money moves.'

function useExpired(expiresAt: string) {
  const [expired, setExpired] = useState(() => new Date(expiresAt).getTime() <= Date.now())
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), Math.max(0, new Date(expiresAt).getTime() - Date.now()))
    return () => clearTimeout(timer)
  }, [expiresAt])
  return expired
}

function Details({ proposal, merchant }: { proposal: Proposal; merchant: string | undefined }) {
  const rows = [
    ['Action', ACTION_LABEL[proposal.payload.action]],
    ['Loan', merchant ? `${merchant} · ${proposal.payload.loan_id}` : proposal.payload.loan_id],
    ['Reason', proposal.payload.reason],
    ['Effect', EFFECT],
    ['Expires', formatTime(proposal.expires_at)],
  ]
  return (
    <dl className="divide-y divide-secondary rounded-lg ring-1 ring-secondary ring-inset">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 px-4 py-3 sm:grid-cols-[96px_1fr] sm:gap-4">
          <dt className="text-sm text-tertiary">{label}</dt>
          <dd className="text-sm text-primary">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ConfirmModal({
  proposal,
  merchant,
  isOpen,
  pending,
  expired,
  onClose,
  onConfirm,
}: {
  proposal: Proposal
  merchant: string | undefined
  isOpen: boolean
  pending: boolean
  expired: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={(open) => !open && onClose()} isDismissable={!pending}>
      <Modal className="max-w-lg">
        <Dialog aria-label="Approve this action">
          <div className="relative p-6">
            <CloseButton size="sm" className="absolute top-3 right-3" onClick={onClose} />
            <FeaturedIcon icon={FileCheck02} color="brand" theme="light" size="lg" />
            <h2 className="mt-4 text-lg font-semibold text-primary">Approve this action?</h2>
            <p className="mt-1 text-sm text-tertiary">Relay only acts after you approve. You can approve this once; approving again returns the same case.</p>
            <div className="mt-5">
              <Details proposal={proposal} merchant={merchant} />
            </div>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button color="secondary" size="lg" onClick={onClose} isDisabled={pending}>
                Cancel
              </Button>
              <Button color="primary" size="lg" onClick={onConfirm} isLoading={pending} isDisabled={expired} showTextWhileLoading>
                Approve and create case
              </Button>
            </div>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  )
}

/** A proposed action. Nothing happens until the customer confirms in the dialog; the backend checks owner, hash and expiry. */
export function ApprovalCard({
  proposal,
  merchant,
  state,
  canApprove,
  onApprove,
}: {
  proposal: Proposal
  merchant: string | undefined
  state: ApprovalState | undefined
  canApprove: boolean
  onApprove: () => Promise<void>
}) {
  const expired = useExpired(proposal.expires_at)
  const [confirming, setConfirming] = useState(false)
  const created = state?.result ?? null
  const pending = state?.pending ?? false

  if (created) return <SupportCaseConfirmation caseId={created.case_id} replayed={created.replayed} pending={pending} error={state?.error ?? null} onReplay={() => void onApprove()} />

  return (
    <section aria-label="Proposed action" data-testid="approval-card" className="rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary ring-inset">
      <div className="flex items-start gap-4">
        <FeaturedIcon icon={FileCheck02} color="brand" theme="light" size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-md font-semibold text-primary">{ACTION_LABEL[proposal.payload.action]}?</h3>
            <StatusBadge look={recordStatus(expired ? 'EXPIRED' : proposal.status)} />
          </div>
          <p className="mt-1 text-sm text-secondary">{proposal.payload.reason}</p>
          <p className="mt-1 text-sm text-tertiary">{EFFECT}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button color="primary" size="md" onClick={() => setConfirming(true)} isDisabled={!canApprove || expired}>
              Review and approve
            </Button>
            <span className="text-xs text-tertiary">
              {expired ? 'This offer has expired. Ask again to get a new one.' : `Available until ${formatTime(proposal.expires_at)}`}
            </span>
          </div>
          {!canApprove && <p className="mt-2 text-xs text-tertiary">This identity can read but cannot approve actions.</p>}
          {state?.error && (
            <Alert tone="error" title="Approval failed" className="mt-4">
              {state.error}
            </Alert>
          )}
        </div>
      </div>
      <ConfirmModal proposal={proposal} merchant={merchant} isOpen={confirming} pending={pending} expired={expired} onClose={() => setConfirming(false)} onConfirm={() => void onApprove().then(() => setConfirming(false))} />
    </section>
  )
}

export function SupportCaseConfirmation({
  caseId,
  replayed,
  pending,
  error,
  onReplay,
}: {
  caseId: string
  replayed: boolean
  pending: boolean
  error: string | null
  onReplay: () => void
}) {
  return (
    <section aria-label="Servicing case" data-testid="approval-card" className="rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary ring-inset">
      <div className="flex items-start gap-4">
        <FeaturedIcon icon={CheckCircle} color="success" theme="light" size="md" />
        <div className="min-w-0 flex-1" role="status">
          <h3 className="text-md font-semibold text-primary">{replayed ? `Already created: case ${caseId}` : `Case ${caseId} created`}</h3>
          <p className="mt-1 text-sm text-tertiary">
            {replayed
              ? 'The repeat approval returned the original case. No second case was created.'
              : 'A servicing specialist will follow up.'}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-secondary pt-4">
        <Button color="secondary" size="sm" iconLeading={RefreshCw01} onClick={onReplay} isLoading={pending} showTextWhileLoading>
          Approve again
        </Button>
        <span className="text-xs text-tertiary">Demo: sends the same approval again to show it cannot create a second case.</span>
      </div>
      {error && (
        <Alert tone="error" title="Approval failed" className="mt-4">
          {error}
        </Alert>
      )}
    </section>
  )
}
