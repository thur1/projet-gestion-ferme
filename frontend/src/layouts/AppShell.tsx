import * as D from '@radix-ui/react-dialog'
import { useQuery } from '@tanstack/react-query'
import {
  Baby,
  Bell,
  Building2,
  Check,
  ChevronsUpDown,
  ClipboardPen,
  History,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Package,
  Plus,
  Search,
  Settings,
  Stethoscope,
  Sun,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { AlertList } from '@/components/alerts'
import { AssistantProvider } from '@/components/assistant'
import { CommandPaletteProvider, usePalette } from '@/components/command'
import { DemoBanner } from '@/components/demo-banner'
import { ErrorBoundary } from '@/components/error-boundary'
import { Logo } from '@/components/logo'
import { OfflineSync } from '@/components/offline-sync'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/feedback'
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from '@/components/ui/menu'
import { useAuth } from '@/context/auth'
import { useFarm } from '@/context/farm'
import { useTheme } from '@/hooks/theme'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { ROLE_LABEL } from '@/lib/labels'
import type { Alert } from '@/lib/types'

interface NavEntry {
  to: string
  label: string
  icon: LucideIcon
  /** Affiché seulement si l'accès de l'utilisateur le permet. */
  show?: (a: ReturnType<typeof useFarm>) => boolean
}

const NAV: { title: string; items: NavEntry[] }[] = [
  {
    title: 'Pilotage',
    items: [
      { to: '/', label: 'Tableau de bord', icon: LayoutDashboard },
      { to: '/saisie', label: 'Saisie du jour', icon: ClipboardPen, show: (a) => a.can('worker') },
    ],
  },
  {
    title: 'Élevage',
    items: [
      { to: '/lots', label: 'Lots & troupeaux', icon: Layers },
      { to: '/batiments', label: 'Bâtiments', icon: Building2 },
      { to: '/sante', label: 'Santé', icon: Stethoscope },
      { to: '/reproduction', label: 'Reproduction', icon: Baby },
    ],
  },
  {
    title: 'Gestion',
    items: [
      { to: '/stocks', label: 'Stocks', icon: Package },
      { to: '/finances', label: 'Finances', icon: Wallet, show: (a) => a.finance },
      { to: '/personnel', label: 'Personnel', icon: Users, show: (a) => a.can('manager') && a.finance && a.full },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/activite', label: 'Journal d’activité', icon: History, show: (a) => a.can('manager') && a.full },
      { to: '/parametres', label: 'Paramètres', icon: Settings },
    ],
  },
]

const MOBILE_NAV: NavEntry[] = [
  { to: '/', label: 'Accueil', icon: LayoutDashboard },
  { to: '/lots', label: 'Lots', icon: Layers },
  { to: '/saisie', label: 'Saisie', icon: Plus },
  { to: '/sante', label: 'Santé', icon: Stethoscope },
  { to: '/stocks', label: 'Stocks', icon: Package },
]

function FarmSwitcher() {
  const { farms, farm, select } = useFarm()
  const navigate = useNavigate()
  return (
    <Menu>
      <MenuTrigger className="focus-ring flex w-full items-center gap-3 rounded-xl bg-white/[0.06] px-3 py-2.5 text-left ring-1 ring-white/10 transition hover:bg-white/10">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/90 text-[13px] font-bold text-white">
          {(farm?.code || farm?.name || '?').slice(0, 2).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-sidebar-fg">{farm?.name ?? 'Aucune ferme'}</span>
          <span className="block truncate text-xs text-sidebar-muted">{farm?.organization_name}</span>
        </span>
        <ChevronsUpDown className="size-4 text-sidebar-muted" />
      </MenuTrigger>
      <MenuContent align="start" className="w-[248px]">
        <MenuLabel>Vos fermes</MenuLabel>
        {farms.map((f) => (
          <MenuItem key={f.id} onSelect={() => select(f.id)} icon={f.id === farm?.id ? <Check /> : <span className="size-4" />}>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{f.name}</span>
              <span className="block truncate text-xs text-subtle">
                {f.active_batches} lot(s) actif(s) · {f.location || f.organization_name}
              </span>
            </span>
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={<Plus />} onSelect={() => navigate('/parametres?tab=fermes')}>
          Gérer les fermes
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const access = useFarm()
  const { farm } = access
  const { dark, toggle } = useTheme()
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-fg">
      <div className="px-5 pb-4 pt-5">
        <Logo light />
      </div>
      <div className="px-3">
        <FarmSwitcher />
      </div>
      <nav className="scrollbar-thin mt-4 flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {NAV.map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted/80">{group.title}</p>
            <ul className="space-y-0.5">
              {group.items.filter((i) => !i.show || i.show(access)).map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={to === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition',
                        isActive
                          ? 'bg-sidebar-active text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]'
                          : 'text-sidebar-muted hover:bg-white/[0.05] hover:text-sidebar-fg',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={cn('size-[18px]', isActive ? 'text-emerald-300' : 'text-sidebar-muted group-hover:text-sidebar-fg')} />
                        {label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/[0.07] p-3">
        <Menu>
          <MenuTrigger className="focus-ring flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-white/[0.05]">
            <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-700 text-[13px] font-semibold text-white">
              {(user?.first_name?.[0] ?? user?.email[0] ?? '?').toUpperCase()}
              {(user?.last_name?.[0] ?? '').toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{user?.full_name}</span>
              <span className="block truncate text-xs text-sidebar-muted">{farm?.role ? ROLE_LABEL[farm.role] : user?.email}</span>
            </span>
            <ChevronsUpDown className="size-4 text-sidebar-muted" />
          </MenuTrigger>
          <MenuContent align="start" className="w-[240px]">
            <MenuLabel>{user?.email}</MenuLabel>
            <MenuItem
              icon={<Settings />}
              onSelect={() => {
                navigate('/parametres?tab=profil')
                onNavigate?.()
              }}
            >
              Mon profil
            </MenuItem>
            <MenuItem icon={dark ? <Sun /> : <Moon />} onSelect={toggle}>
              {dark ? 'Thème clair' : 'Thème sombre'}
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={<LogOut />} danger onSelect={() => logout()}>
              Se déconnecter
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  )
}

function AlertsBell() {
  const { farmId } = useFarm()
  const { data = [] } = useQuery({
    queryKey: ['dashboard', 'alerts', farmId],
    queryFn: () => api.get<Alert[]>('analytics/alerts/', { farm: farmId }),
    enabled: !!farmId,
    refetchInterval: 5 * 60_000,
  })
  const critical = data.filter((a) => a.level !== 'info').length
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Alertes" className="relative">
          <Bell />
          {data.length > 0 && (
            <span
              className={cn(
                'absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-bg',
                critical ? 'bg-danger' : 'bg-info',
              )}
            >
              {data.length}
            </span>
          )}
        </Button>
      </MenuTrigger>
      <MenuContent className="w-[min(380px,calc(100vw-24px))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">Alertes</p>
          <span className="text-xs text-subtle">{data.length} active(s)</span>
        </div>
        <div className="scrollbar-thin max-h-[420px] overflow-y-auto">
          {data.length ? <AlertList alerts={data} compact /> : <EmptyState icon={Check} title="Tout est en ordre" description="Aucune alerte pour cette ferme." />}
        </div>
      </MenuContent>
    </Menu>
  )
}

export function AppShell() {
  return (
    <AssistantProvider>
      <CommandPaletteProvider>
        <Shell />
      </CommandPaletteProvider>
    </AssistantProvider>
  )
}

function SearchButton() {
  const { open } = usePalette()
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
  return (
    <>
      <button
        onClick={open}
        className="focus-ring hidden h-9 w-72 items-center gap-2.5 whitespace-nowrap rounded-xl border border-border bg-surface px-3 text-[13px] text-subtle shadow-sm transition hover:border-fg/20 hover:text-muted md:flex"
      >
        <Search className="size-4" />
        <span className="truncate">Rechercher un lot, une action…</span>
        <kbd className="ml-auto shrink-0 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium">{mac ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      <Button variant="ghost" size="icon" className="md:hidden" onClick={open} aria-label="Rechercher">
        <Search />
      </Button>
    </>
  )
}

/** Rappelle à l'utilisateur que son accès est restreint. */
function ScopeChip() {
  const { limitedLots, finance, full } = useFarm()
  if (full && finance) return null
  const parts = [limitedLots !== null ? `${limitedLots} lot(s)` : null, !finance ? 'sans finances' : null].filter(Boolean)
  return (
    <span
      className="hidden items-center gap-1.5 whitespace-nowrap rounded-full bg-info-soft px-2.5 py-1 text-xs font-medium text-info sm:inline-flex"
      title="Votre accès est limité par l’administrateur de l’exploitation."
    >
      <Lock className="size-3.5" /> Accès limité · {parts.join(' · ')}
    </span>
  )
}

function ThemeButton() {
  const { dark, toggle } = useTheme()
  return (
    <Button variant="ghost" size="icon" className="hidden sm:inline-flex" onClick={toggle} aria-label={dark ? 'Thème clair' : 'Thème sombre'} title={dark ? 'Thème clair' : 'Thème sombre'}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}

function Shell() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const { can } = useFarm()

  return (
    <div className="min-h-dvh lg:pl-[264px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] lg:block">
        <SidebarContent />
      </aside>

      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-black/50 data-[state=open]:animate-fade-in lg:hidden" />
          <D.Content className="fixed inset-y-0 left-0 z-50 w-[284px] max-w-[86vw] shadow-pop focus:outline-none lg:hidden">
            <D.Title className="sr-only">Navigation</D.Title>
            <D.Description className="sr-only">Menu principal</D.Description>
            <D.Close className="absolute right-3 top-5 z-10 rounded-lg p-1.5 text-sidebar-muted hover:text-sidebar-fg" aria-label="Fermer">
              <X className="size-5" />
            </D.Close>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </D.Content>
        </D.Portal>
      </D.Root>

      <header className="sticky top-0 z-20 border-b border-border/80 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-2 px-4 sm:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">
            <MenuIcon />
          </Button>
          <Logo className="lg:hidden [&_span]:text-[15px]" />
          <SearchButton />
          <ScopeChip />
          <div className="flex-1" />
          <OfflineSync />
          <ThemeButton />
          <AlertsBell />
          {can('worker') && location.pathname !== '/saisie' && (
            <Link to="/saisie" className="hidden sm:block">
              <Button size="sm">
                <ClipboardPen /> Saisie du jour
              </Button>
            </Link>
          )}
        </div>
      </header>

      <DemoBanner />

      <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </motion.div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
        <ul className={cn('grid', can('worker') ? 'grid-cols-5' : 'grid-cols-4')}>
          {MOBILE_NAV.filter((n) => n.to !== '/saisie' || can('worker')).map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn('flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium', isActive ? 'text-primary' : 'text-subtle')
                }
              >
                {to === '/saisie' ? (
                  <span className="-mt-5 grid size-12 place-items-center rounded-2xl bg-primary text-primary-fg shadow-pop">
                    <Icon className="size-6" />
                  </span>
                ) : (
                  <Icon className="size-5" />
                )}
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
