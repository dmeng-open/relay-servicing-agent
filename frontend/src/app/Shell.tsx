import { useState, type FC } from 'react'
import { BarChartSquare02, ChevronLeftDouble, ChevronRightDouble, MessageChatSquare, Rows01, Users01 } from '@untitledui/icons'
import { Link as AriaLink, RouterProvider } from 'react-aria-components'
import { Outlet, useHref, useLocation, useNavigate } from 'react-router'
import { MobileNavigationHeader } from '@/components/application/app-navigation/base-components/mobile-header'
import { NavItemBase } from '@/components/application/app-navigation/base-components/nav-item'
import { Avatar } from '@/components/base/avatar/avatar'
import { ButtonUtility } from '@/components/base/buttons/button-utility'
import { Tooltip } from '@/components/base/tooltip/tooltip'
import { Wordmark } from '@/components/relay/wordmark'
import { cx } from '@/utils/cx'
import type { Principal } from '../api/types'
import { useApp } from './context'

interface NavLinkItem {
  label: string
  href: string
  icon: FC<{ className?: string }>
}

const NAV: { label: string; items: NavLinkItem[] }[] = [
  {
    label: 'Customer',
    items: [
      { label: 'Workspace', href: '/', icon: MessageChatSquare },
      { label: 'Personal Agent', href: '/personal-agent', icon: Users01 },
    ],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Agent Runs', href: '/runs', icon: Rows01 },
      { label: 'Evaluations', href: '/evaluations', icon: BarChartSquare02 },
    ],
  },
]

const ROLE_LABEL: Record<Principal['role'], string> = { customer: 'Customer', operator: 'Operator', delegate: 'Personal agent' }
const COLLAPSE_KEY = 'relay.sidebar.collapsed'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

function AccountCard({ principal, collapsed }: { principal: Principal | null; collapsed: boolean }) {
  if (!principal) return null
  const avatar = <Avatar size="md" initials={initials(principal.display_name)} />
  if (collapsed)
    return (
      <div className="flex justify-center" aria-label={`Signed in as ${principal.display_name}, ${ROLE_LABEL[principal.role]}`}>
        {avatar}
      </div>
    )
  return (
    <div className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-secondary ring-inset" data-testid="account-card">
      {avatar}
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-primary">{principal.display_name}</p>
        <p className="truncate text-sm text-tertiary">{ROLE_LABEL[principal.role]}</p>
      </div>
    </div>
  )
}

function Navigation({ collapsed, activePath, onToggle }: { collapsed: boolean; activePath: string; onToggle?: () => void }) {
  const { principal } = useApp()
  return (
    <div className="flex h-full flex-col bg-primary">
      <div className={cx('flex h-16 items-center', collapsed ? 'justify-center' : 'px-5')}>
        <Wordmark collapsed={collapsed} />
      </div>
      <nav aria-label="Primary" className={cx('flex-1 overflow-y-auto pt-2', collapsed ? 'px-3' : 'px-4')}>
        {NAV.map((group) => (
          <div key={group.label} className="pb-5">
            {collapsed ? (
              <hr className="mx-2 mb-2 border-secondary first:hidden" />
            ) : (
              <p className="px-2 pb-1.5 text-xs font-semibold text-quaternary">{group.label}</p>
            )}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  {collapsed ? (
                    <Tooltip title={item.label} placement="right">
                      <AriaLink
                        href={item.href}
                        aria-label={item.label}
                        aria-current={activePath === item.href ? 'page' : undefined}
                        className={cx(
                          'flex size-11 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2 focus-visible:outline-offset-2',
                          activePath === item.href && 'bg-secondary text-fg-quaternary_hover',
                        )}
                      >
                        <item.icon className="size-5" />
                      </AriaLink>
                    </Tooltip>
                  ) : (
                    <NavItemBase type="link" href={item.href} icon={item.icon} current={activePath === item.href}>
                      {item.label}
                    </NavItemBase>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className={cx('flex flex-col gap-4 py-4', collapsed ? 'px-3' : 'px-4')}>
        {!collapsed && <p className="px-2 text-xs text-quaternary">Fictional customers and policies. No real money moves.</p>}
        <AccountCard principal={principal} collapsed={collapsed} />
        {onToggle && (
          <div className={cx('flex', collapsed ? 'justify-center' : 'justify-end')}>
            <ButtonUtility
              size="xs"
              color="tertiary"
              icon={collapsed ? ChevronRightDouble : ChevronLeftDouble}
              tooltip={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              onClick={onToggle}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export function Shell() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1')
  const toggle = () =>
    setCollapsed((value) => {
      localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1')
      return !value
    })

  return (
    <RouterProvider navigate={(to) => void navigate(to)} useHref={useHref}>
      <div className="flex h-dvh flex-col bg-primary text-primary lg:flex-row">
        <a
          href="#main"
          className="sr-only rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-brand-secondary shadow-lg focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
        >
          Skip to content
        </a>
        <MobileNavigationHeader key={pathname}>
          <Navigation collapsed={false} activePath={pathname} />
        </MobileNavigationHeader>
        <aside
          className={cx(
            'hidden shrink-0 border-r border-secondary transition-[width] duration-200 ease-out lg:block',
            collapsed ? 'w-[72px]' : 'w-[272px]',
          )}
        >
          <Navigation collapsed={collapsed} activePath={pathname} onToggle={toggle} />
        </aside>
        <main id="main" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col bg-primary outline-hidden">
          <Outlet />
        </main>
      </div>
    </RouterProvider>
  )
}
