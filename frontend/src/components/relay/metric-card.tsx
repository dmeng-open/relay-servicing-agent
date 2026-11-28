import type { ReactNode } from 'react'
import { cx } from '@/utils/cx'

/** A measured number with its label and the context needed to read it (count out of total, target). */
export function MetricCard({ label, value, detail, footer, tone = 'neutral' }: { label: string; value: ReactNode; detail?: ReactNode; footer?: ReactNode; tone?: 'neutral' | 'good' | 'bad' }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-primary p-5 shadow-xs ring-1 ring-secondary ring-inset">
      <p className="text-sm font-medium text-tertiary">{label}</p>
      <p className={cx('text-display-xs font-semibold tabular-nums', tone === 'bad' ? 'text-error-primary' : 'text-primary')}>{value}</p>
      {detail && <p className="text-sm text-tertiary">{detail}</p>}
      {footer && <div className="mt-auto pt-1">{footer}</div>}
    </div>
  )
}
