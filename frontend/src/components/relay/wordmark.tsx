import { cx } from '@/utils/cx'

/** Relay's mark: two offset rounded squares, one handing off to the other. Original artwork. */
export function RelayMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cx('size-8 shrink-0', className)}>
      <rect width="32" height="32" rx="8" className="fill-brand-solid" />
      <rect x="7" y="7" width="12" height="12" rx="3.5" className="fill-white/45" />
      <rect x="13" y="13" width="12" height="12" rx="3.5" className="fill-white" />
    </svg>
  )
}

export function Wordmark({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <RelayMark />
      {!collapsed && <span className="text-lg font-semibold tracking-tight text-primary">Relay</span>}
    </span>
  )
}
