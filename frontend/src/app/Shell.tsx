import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { ModeBadge } from '../components/ui'
import { useApp } from './context'

const NAV = [
  { to: '/', label: 'Workspace', note: 'Customer view' },
  { to: '/runs', label: 'Agent Runs', note: 'Operator' },
  { to: '/evaluations', label: 'Evaluations', note: 'Operator' },
  { to: '/personal-agent', label: 'Personal Agent', note: 'Delegated, read-only' },
]

export function Shell() {
  const { api, meta, metaError } = useApp()
  const [navOpen, setNavOpen] = useState(false)

  return (
    <div className="flex h-dvh flex-col bg-slate-100 text-slate-900 lg:flex-row">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
        <span className="font-semibold">Relay</span>
        <button
          type="button"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
          aria-expanded={navOpen}
          aria-controls="primary-nav"
          onClick={() => setNavOpen((open) => !open)}
        >
          Menu
        </button>
      </header>
      <nav
        id="primary-nav"
        aria-label="Primary"
        className={`${navOpen ? 'block' : 'hidden'} w-full shrink-0 border-b border-slate-200 bg-white lg:block lg:w-[220px] lg:border-b-0 lg:border-r`}
      >
        <div className="hidden px-5 pb-2 pt-5 lg:block">
          <p className="text-lg font-semibold tracking-tight">Relay</p>
          <p className="text-xs text-slate-500">Fictional servicing demo</p>
        </div>
        <ul className="space-y-1 p-3">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end
                onClick={() => setNavOpen(false)}
                className={({ isActive }) =>
                  `block rounded-md px-3 py-2 text-sm ${isActive ? 'bg-teal-50 font-semibold text-teal-900' : 'text-slate-700 hover:bg-slate-100'}`
                }
              >
                {item.label}
                <span className="block text-xs font-normal text-slate-500">{item.note}</span>
              </NavLink>
            </li>
          ))}
        </ul>
        <p className="hidden px-5 py-4 text-xs leading-relaxed text-slate-500 lg:block">
          All customers, loans and policies are fictional. No real money moves.
        </p>
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2">
          <ModeBadge meta={meta} adapter={api.kind} />
          {metaError && <span className="text-xs text-rose-700">Backend unavailable: {metaError}</span>}
        </div>
        <main id="main" className="flex min-h-0 flex-1 flex-col">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
