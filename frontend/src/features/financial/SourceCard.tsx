import type { FC, ReactNode } from 'react'
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon'
import { cx } from '@/utils/cx'

/** DOM id for a cited source inside one turn. Turn-scoped, so the same record cited in two answers gets two ids. */
export function sourceAnchor(turnId: string, sourceId: string) {
  return `src-${turnId}-${sourceId.replace(/[^A-Za-z0-9-]/g, '_')}`
}

export function CitationNumber({ n }: { n: number | undefined }) {
  if (n === undefined) return null
  return (
    <span className="inline-flex size-5 items-center justify-center rounded-md bg-brand-secondary text-xs font-semibold text-brand-secondary tabular-nums">
      <span className="sr-only">Source </span>
      {n}
    </span>
  )
}

/** Frame shared by every evidence component: an icon, a title, an optional status, and the citation number. */
export function SourceCard({
  anchor,
  label,
  icon,
  title,
  subtitle,
  status,
  citation,
  children,
  className,
}: {
  anchor?: string
  label: string
  icon: FC<{ className?: string }>
  title: ReactNode
  subtitle?: ReactNode
  status?: ReactNode
  citation?: number
  children: ReactNode
  className?: string
}) {
  return (
    <article
      id={anchor}
      aria-label={label}
      tabIndex={-1}
      className={cx(
        'scroll-mt-24 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary ring-inset outline-hidden transition-shadow duration-300 target:ring-2 target:ring-brand data-[highlight=true]:ring-2 data-[highlight=true]:ring-brand',
        className,
      )}
    >
      <header className="flex items-start gap-3">
        <FeaturedIcon icon={icon} color="gray" theme="modern" size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-primary">{title}</p>
          {subtitle && <p className="text-xs text-tertiary">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {status}
          <CitationNumber n={citation} />
        </div>
      </header>
      <div className="mt-4">{children}</div>
    </article>
  )
}

export function Figure({ label, value, emphasis = false }: { label: string; value: ReactNode; emphasis?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-tertiary">{label}</dt>
      <dd className={cx('mt-0.5 tabular-nums', emphasis ? 'text-display-xs font-semibold text-primary' : 'text-sm font-medium text-secondary')}>{value}</dd>
    </div>
  )
}
