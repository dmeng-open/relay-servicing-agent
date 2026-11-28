import { BadgeWithDot } from '@/components/base/badges/badges'
import { Tooltip, TooltipTrigger } from '@/components/base/tooltip/tooltip'
import { useApp } from '../../app/context'

/** Which engine answers. Comes from GET /v1/meta, never from a UI setting, so fixture results can't pass as live ones. */
export function ModeBadge() {
  const { api, meta, metaError } = useApp()
  const look =
    api.kind === 'mock'
      ? { color: 'blue' as const, label: 'UI mock', detail: 'Scripted data in the browser. No backend.' }
      : metaError
        ? { color: 'error' as const, label: 'Backend unavailable', detail: metaError }
        : !meta
          ? { color: 'gray' as const, label: 'Connecting', detail: 'Reading /v1/meta' }
          : meta.mode === 'live'
            ? { color: 'success' as const, label: 'Live model', detail: `Answers come from ${meta.model}.` }
            : { color: 'warning' as const, label: 'Fixture mode', detail: 'Deterministic rules stand in for the model. No LLM calls.' }
  return (
    <Tooltip title={look.label} description={look.detail} placement="bottom">
      <TooltipTrigger className="cursor-default rounded-full outline-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2">
        <span data-testid="mode-badge" className="sr-only">
          {look.label}: {look.detail}
        </span>
        <span aria-hidden>
          <BadgeWithDot type="modern" color={look.color} size="md">
            {look.label}
          </BadgeWithDot>
        </span>
      </TooltipTrigger>
    </Tooltip>
  )
}
