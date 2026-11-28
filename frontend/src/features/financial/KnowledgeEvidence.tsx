import { useState } from 'react'
import { AlertTriangle, BookOpen01 } from '@untitledui/icons'
import { Badge, BadgeWithIcon } from '@/components/base/badges/badges'
import { Button } from '@/components/base/buttons/button'
import type { Cite } from './AccountEvidence'
import type { PolicyRecord } from './records'
import { CitationNumber } from './SourceCard'

const PREVIEW_CHARS = 160

/** Customers see the rule and where it came from. Ranks and scores stay on the operator's Retrieval Inspector. */
export function KnowledgeCitation({ policy, cite }: { policy: PolicyRecord; cite: Cite }) {
  const [open, setOpen] = useState(false)
  const long = policy.excerpt.length > PREVIEW_CHARS
  const text = open || !long ? policy.excerpt : `${policy.excerpt.slice(0, PREVIEW_CHARS).trimEnd()}…`
  const thirdParty = policy.trust === 'third_party'
  return (
    <article
      id={cite.anchor(policy.sourceId)}
      tabIndex={-1}
      aria-label={policy.title}
      className="scroll-mt-24 border-l-2 border-brand py-1 pl-4 outline-hidden data-[highlight=true]:rounded-r-lg data-[highlight=true]:bg-brand-primary"
      data-third-party={thirdParty || undefined}
    >
      <header className="flex flex-wrap items-center gap-2">
        <BookOpen01 className="size-4 text-fg-brand-secondary" aria-hidden />
        <h4 className="text-sm font-semibold text-primary">{policy.title}</h4>
        <CitationNumber n={cite.number(policy.sourceId)} />
      </header>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {thirdParty ? (
          <BadgeWithIcon type="pill-color" color="warning" size="sm" iconLeading={AlertTriangle}>
            Third-party source, not Relay policy
          </BadgeWithIcon>
        ) : (
          <Badge type="pill-color" color="brand" size="sm">
            Relay policy
          </Badge>
        )}
        {policy.version !== null && <span className="text-xs text-quaternary">Version {policy.version}</span>}
      </div>
      <blockquote className="mt-2 text-sm leading-6 text-secondary">{text}</blockquote>
      {long && (
        <Button color="link-color" size="sm" className="mt-1" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? 'Show less' : 'Read full passage'}
        </Button>
      )}
    </article>
  )
}

export function KnowledgeEvidence({ policies, cite }: { policies: PolicyRecord[]; cite: Cite }) {
  if (policies.length === 0) return null
  return (
    <div className="flex flex-col gap-4">
      {policies.map((p) => (
        <KnowledgeCitation key={p.sourceId} policy={p} cite={cite} />
      ))}
    </div>
  )
}
