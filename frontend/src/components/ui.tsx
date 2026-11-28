import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { AdapterKind, ServerMeta } from '../api/types'
import type { Tone } from './format'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variants: Record<Variant, string> = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600',
  secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:text-slate-400',
  ghost: 'text-slate-700 hover:bg-slate-100 disabled:text-slate-400',
  danger: 'border border-rose-300 bg-white text-rose-800 hover:bg-rose-50',
}

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...props}
    />
  )
}

const tones: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-300',
  teal: 'bg-teal-50 text-teal-800 ring-teal-300',
  amber: 'bg-amber-50 text-amber-900 ring-amber-300',
  rose: 'bg-rose-50 text-rose-800 ring-rose-300',
  emerald: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
  indigo: 'bg-indigo-50 text-indigo-800 ring-indigo-300',
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tones[tone]}`}>{children}</span>
}

export function ModeBadge({ meta, adapter }: { meta: ServerMeta | null; adapter: AdapterKind }) {
  if (adapter === 'mock')
    return (
      <span data-testid="mode-badge" className="rounded bg-indigo-700 px-2 py-1 text-xs font-semibold tracking-wide text-white">
        UI MOCK · scripted data, no backend
      </span>
    )
  if (!meta) return <span data-testid="mode-badge" className="rounded bg-slate-200 px-2 py-1 text-xs text-slate-700">Connecting…</span>
  return meta.mode === 'live' ? (
    <span data-testid="mode-badge" className="rounded bg-teal-700 px-2 py-1 text-xs font-semibold tracking-wide text-white">
      LIVE MODEL · {meta.model}
    </span>
  ) : (
    <span data-testid="mode-badge" className="rounded bg-amber-500 px-2 py-1 text-xs font-semibold tracking-wide text-slate-950">
      FIXTURE MODE · deterministic, no LLM
    </span>
  )
}

export function Alert({ tone, title, children }: { tone: 'rose' | 'amber' | 'teal'; title: string; children?: ReactNode }) {
  const styles = {
    rose: 'border-rose-300 bg-rose-50 text-rose-900',
    amber: 'border-amber-300 bg-amber-50 text-amber-950',
    teal: 'border-teal-300 bg-teal-50 text-teal-900',
  }[tone]
  return (
    <div role={tone === 'rose' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-sm ${styles}`}>
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center">
      <p className="font-medium text-slate-800">{title}</p>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  )
}

export function Spinner({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-slate-600" role="status">
      <span aria-hidden className="h-3 w-3 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
      {label}
    </span>
  )
}

export function JsonBlock({ value }: { value: unknown }) {
  return (
    <pre className="max-h-40 overflow-auto rounded bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-100">{JSON.stringify(value, null, 2)}</pre>
  )
}
