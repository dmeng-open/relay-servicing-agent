import type { ReactNode } from 'react'
import { ModeBadge } from './mode-badge'

/** Every page opens the same way: title and one line of context on the left, actions and the mode badge on the right. */
export function PageHeader({ title, description, actions, titleHidden = false }: { title: string; description?: ReactNode; actions?: ReactNode; titleHidden?: boolean }) {
  return (
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-3 border-b border-secondary px-4 py-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center md:gap-x-4 md:px-8">
      <div className="min-w-0">
        <h1 className={titleHidden ? 'sr-only' : 'text-lg font-semibold text-primary md:text-display-xs'}>{title}</h1>
        {description && <div className="mt-0.5 text-sm text-tertiary">{description}</div>}
      </div>
      {/* One badge: beside the title on small screens, after the actions on wide ones. */}
      <div className="md:order-3">
        <ModeBadge />
      </div>
      {actions && <div className="col-span-2 flex items-center gap-3 md:order-2 md:col-span-1">{actions}</div>}
    </header>
  )
}
