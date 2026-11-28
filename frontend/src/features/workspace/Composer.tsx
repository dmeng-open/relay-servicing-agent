import { useEffect, useRef } from 'react'
import { ArrowUp, StopCircle } from '@untitledui/icons'
import { Button } from '@/components/base/buttons/button'
import { cx } from '@/utils/cx'

export const MAX_MESSAGE = 2000

interface Props {
  draft: string
  onDraft: (text: string) => void
  onSubmit: () => void
  onStop: (() => void) | null
  busy: boolean
  disabled: boolean
  reconnecting: boolean
}

/** Enter sends, Shift+Enter adds a line. The box grows with the text up to about six lines. */
export function Composer({ draft, onDraft, onSubmit, onStop, busy, disabled, reconnecting }: Props) {
  const box = useRef<HTMLTextAreaElement>(null)
  const tooLong = draft.length > MAX_MESSAGE
  const nearLimit = draft.length > MAX_MESSAGE * 0.9

  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`
  }, [draft])

  const help = tooLong
    ? `Message is too long (${draft.length}/${MAX_MESSAGE}).`
    : reconnecting
      ? 'Reconnecting to the run…'
      : nearLimit
        ? `${draft.length}/${MAX_MESSAGE} characters`
        : 'Enter to send, Shift+Enter for a new line.'

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
      className="rounded-2xl bg-primary p-2 shadow-lg ring-1 ring-primary ring-inset transition-shadow focus-within:ring-2 focus-within:ring-brand"
    >
      <label htmlFor="composer" className="sr-only">
        Message
      </label>
      <textarea
        id="composer"
        ref={box}
        rows={1}
        value={draft}
        onChange={(e) => onDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            onSubmit()
          }
        }}
        placeholder="Ask about your loan, a refund or a charge"
        aria-describedby="composer-help"
        aria-invalid={tooLong || undefined}
        className="block w-full resize-none bg-transparent px-3 pt-2 pb-1 text-md text-primary outline-hidden placeholder:text-placeholder focus-visible:outline-none"
      />
      <div className="flex items-center justify-between gap-3 pl-3">
        <p id="composer-help" className={cx('text-xs', tooLong ? 'text-error-primary' : 'text-quaternary')} aria-live="polite">
          {help}
        </p>
        <div className="flex items-center gap-2">
          {onStop && (
            <Button color="secondary" size="sm" iconLeading={StopCircle} onClick={onStop}>
              Stop
            </Button>
          )}
          <Button type="submit" color="primary" size="sm" iconTrailing={ArrowUp} isDisabled={busy || disabled || !draft.trim() || tooLong}>
            {busy ? 'Working' : 'Send'}
          </Button>
        </div>
      </div>
    </form>
  )
}
