import type { FC } from 'react'
import { BankNote01, Calendar, CoinsStacked01, RefreshCcw01, ReceiptCheck } from '@untitledui/icons'
import { FeaturedIcon } from '@/components/foundations/featured-icon/featured-icon'

/**
 * Each question maps to an intent the agent handles (refund, duplicate charge, payment), so none of them
 * promises something Relay can't do.
 */
const SUGGESTIONS: { text: string; icon: FC<{ className?: string }> }[] = [
  { text: 'Why is my payment still due after returning a purchase?', icon: RefreshCcw01 },
  { text: 'Can you check my refund status?', icon: ReceiptCheck },
  { text: 'Was I charged twice?', icon: CoinsStacked01 },
  { text: 'When is my next payment?', icon: Calendar },
  { text: 'How much do I still owe?', icon: BankNote01 },
]

export function Welcome({ firstName, scenarioNote, onAsk, disabled }: { firstName: string | null; scenarioNote: string | null; onAsk: (text: string) => void; disabled: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-8 pt-6 md:pt-16">
      <div>
        <h2 className="text-display-xs font-semibold text-primary md:text-display-sm">{firstName ? `Hi ${firstName}, what can I help with?` : 'What can I help with?'}</h2>
        <p className="mt-3 max-w-xl text-md text-tertiary">
          Relay reads your loan, refund and payment records, checks the matching policy, and shows the source for every fact. If it can&apos;t prove an
          answer, it hands you to a specialist.
        </p>
        {scenarioNote && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs text-tertiary">
            <span className="font-semibold text-secondary">Demo scenario</span>
            {scenarioNote}
          </p>
        )}
      </div>
      <section aria-label="Suggested questions">
        <h3 className="text-sm font-semibold text-tertiary">Try asking</h3>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {SUGGESTIONS.map(({ text, icon }) => (
            <li key={text}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAsk(text)}
                className="flex h-full w-full cursor-pointer items-center gap-3 rounded-xl bg-primary p-3 text-left text-sm font-medium text-secondary shadow-xs ring-1 ring-secondary transition ring-inset hover:bg-primary_hover hover:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FeaturedIcon icon={icon} color="gray" theme="modern" size="sm" />
                {text}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
