import { Command } from 'cmdk'
import {
  Baby,
  Building2,
  ClipboardPen,
  HandCoins,
  History,
  LayoutDashboard,
  Layers,
  LogOut,
  Moon,
  Package,
  PackagePlus,
  Plus,
  Search,
  Settings,
  Sparkles,
  Stethoscope,
  Sun,
  Wallet,
  Warehouse,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useAssistant } from '@/components/assistant'
import { SpeciesIcon } from '@/components/species'
import { useAuth } from '@/context/auth'
import { useFarm } from '@/context/farm'
import { useBatches } from '@/hooks/api'
import { useTheme } from '@/hooks/theme'
import { num } from '@/lib/format'

const PaletteContext = createContext<{ open: () => void }>({ open: () => {} })
export const usePalette = () => useContext(PaletteContext)

const PAGES: { to: string; label: string; icon: LucideIcon; keywords?: string }[] = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, keywords: 'accueil kpi' },
  { to: '/saisie', label: 'Saisie du jour', icon: ClipboardPen, keywords: 'journal relevé mortalité aliment' },
  { to: '/lots', label: 'Lots & troupeaux', icon: Layers, keywords: 'bandes' },
  { to: '/batiments', label: 'Bâtiments', icon: Building2, keywords: 'poulailler étable porcherie' },
  { to: '/sante', label: 'Santé', icon: Stethoscope, keywords: 'vaccin traitement registre sanitaire' },
  { to: '/reproduction', label: 'Reproduction', icon: Baby, keywords: 'insémination mise bas' },
  { to: '/stocks', label: 'Stocks', icon: Package, keywords: 'aliment médicament inventaire' },
  { to: '/finances', label: 'Finances', icon: Wallet, keywords: 'dépense recette marge rentabilité' },
  { to: '/personnel', label: 'Personnel', icon: Users, keywords: 'salariés employés paye salaire' },
  { to: '/activite', label: 'Journal d’activité', icon: History, keywords: 'audit historique' },
  { to: '/parametres', label: 'Paramètres', icon: Settings, keywords: 'profil membres équipe' },
]

function Item({ icon: Icon, children, onSelect, value, hint }: { icon?: LucideIcon; children: ReactNode; onSelect: () => void; value: string; hint?: string }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-fg outline-none data-[selected=true]:bg-primary-soft data-[selected=true]:text-primary [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-subtle data-[selected=true]:[&_svg]:text-primary"
    >
      {Icon && <Icon />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="text-xs text-subtle">{hint}</span>}
    </Command.Item>
  )
}

const group = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-subtle'

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { farms, farm, select, can, full, finance } = useFarm()
  const { logout } = useAuth()
  const { dark, toggle } = useTheme()
  const { data: batches = [] } = useBatches()
  const assistant = useAssistant()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const run = useCallback((fn: () => void) => {
    setOpen(false)
    fn()
  }, [])

  const value = useMemo(() => ({ open: () => setOpen(true) }), [])

  return (
    <PaletteContext.Provider value={value}>
      {children}
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Palette de commandes"
        overlayClassName="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] animate-fade-in"
        contentClassName="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-pop animate-fade-in"
      >
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="size-4 text-subtle" />
          <Command.Input placeholder="Rechercher un lot, une page, une action…" className="h-14 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-subtle" />
          <kbd className="rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-subtle">Échap</kbd>
        </div>
        <Command.List className="scrollbar-thin max-h-[min(60vh,440px)] overflow-y-auto p-2">
          <Command.Empty className="py-10 text-center text-sm text-muted">Aucun résultat.</Command.Empty>

          {can('worker') && (
            <Command.Group heading="Actions rapides" className={group}>
              <Item value="saisie du jour relevé" icon={ClipboardPen} onSelect={() => run(() => navigate('/saisie'))}>Faire la saisie du jour</Item>
              <Item value="nouvel événement sanitaire vaccin traitement" icon={Stethoscope} onSelect={() => run(() => navigate('/sante?nouveau=1'))}>Enregistrer un soin / vaccin</Item>
              <Item value="mouvement de stock livraison achat" icon={PackagePlus} onSelect={() => run(() => navigate('/stocks?nouveau=1'))}>Mouvement de stock</Item>
              {can('manager') && full && <Item value="assistant ia configuration intelligence artificielle" icon={Sparkles} onSelect={() => run(assistant.open)}>Configurer avec l’assistant IA</Item>}
              {can('manager') && full && <Item value="nouveau lot bande" icon={Plus} onSelect={() => run(() => navigate('/lots?nouveau=1'))}>Créer un lot</Item>}
              {can('manager') && finance && <Item value="vente vendre animaux oeufs lait recette" icon={HandCoins} onSelect={() => run(() => navigate('/finances?nouveau=vente'))}>Enregistrer une vente</Item>}
              {can('manager') && finance && <Item value="nouvelle opération dépense recette" icon={Wallet} onSelect={() => run(() => navigate('/finances?nouveau=1'))}>Nouvelle opération financière</Item>}
            </Command.Group>
          )}

          {batches.length > 0 && (
            <Command.Group heading="Lots" className={group}>
              {batches.map((b) => (
                <Command.Item
                  key={b.id}
                  value={`lot ${b.code} ${b.name} ${b.species_name} ${b.building_name ?? ''}`}
                  onSelect={() => run(() => navigate(`/lots/${b.id}`))}
                  className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm outline-none data-[selected=true]:bg-primary-soft"
                >
                  <SpeciesIcon category={b.species_category} size="sm" />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{b.code}</span> <span className="text-muted">· {b.name || b.species_name}</span>
                  </span>
                  <span className="text-xs text-subtle">{b.status === 'active' ? `${num(b.current_count)} têtes` : 'Clôturé'}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          <Command.Group heading="Navigation" className={group}>
            {PAGES.filter((p) => (p.to !== '/finances' || finance) && (p.to !== '/personnel' || (finance && full && can('manager'))) && (p.to !== '/activite' || (full && can('manager')))).map((p) => (
              <Item key={p.to} value={`${p.label} ${p.keywords ?? ''}`} icon={p.icon} onSelect={() => run(() => navigate(p.to))}>
                {p.label}
              </Item>
            ))}
          </Command.Group>

          {farms.length > 1 && (
            <Command.Group heading="Changer de ferme" className={group}>
              {farms.map((f) => (
                <Item key={f.id} value={`ferme ${f.name} ${f.location}`} icon={Warehouse} hint={f.id === farm?.id ? 'active' : undefined} onSelect={() => run(() => select(f.id))}>
                  {f.name}
                </Item>
              ))}
            </Command.Group>
          )}

          <Command.Group heading="Préférences" className={group}>
            <Item value="thème sombre clair apparence" icon={dark ? Sun : Moon} onSelect={() => run(toggle)}>{dark ? 'Passer en thème clair' : 'Passer en thème sombre'}</Item>
            <Item value="déconnexion quitter" icon={LogOut} onSelect={() => run(() => logout())}>Se déconnecter</Item>
          </Command.Group>
        </Command.List>
        <div className="flex items-center gap-4 border-t border-border bg-surface-2/60 px-4 py-2.5 text-[11.5px] text-subtle">
          <span><kbd className="font-sans">↑↓</kbd> naviguer</span>
          <span><kbd className="font-sans">↵</kbd> ouvrir</span>
          <span className="ml-auto">Astuce : appuyez sur <kbd className="font-sans">/</kbd> n’importe où</span>
        </div>
      </Command.Dialog>
    </PaletteContext.Provider>
  )
}
