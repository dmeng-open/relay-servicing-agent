import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle, InfoCircle } from '@untitledui/icons'
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon'
import { cx } from '@/utils/cx'

type Tone = 'error' | 'warning' | 'success' | 'info'

const ICON = { error: AlertCircle, warning: AlertTriangle, success: CheckCircle, info: InfoCircle }
const COLOR = { error: 'error', warning: 'warning', success: 'success', info: 'brand' } as const

/** Inline alert built from Untitled UI tokens and FeaturedIcon. Errors are announced immediately, others politely. */
export function Alert({ tone, title, children, actions, className }: { tone: Tone; title: string; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex gap-3 rounded-xl bg-primary p-4 shadow-xs ring-1 ring-secondary ring-inset', className)}
    >
      <FeaturedIcon icon={ICON[tone]} color={COLOR[tone]} theme="outline" size="sm" className="mt-0.5 ml-1" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-secondary">{title}</p>
        {children && <div className="mt-1 text-sm text-tertiary">{children}</div>}
        {actions && <div className="mt-3 flex flex-wrap gap-3">{actions}</div>}
      </div>
    </div>
  )
}
