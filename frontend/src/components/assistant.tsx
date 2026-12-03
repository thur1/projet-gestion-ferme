import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, CircleHelp, KeyRound, Layers, Package, Sparkles, TriangleAlert } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/feedback'
import { Input, Textarea } from '@/components/ui/input'
import { useFarm } from '@/context/farm'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { money } from '@/lib/format'
import { BUILDING_KINDS, STOCK_CATEGORIES } from '@/lib/labels'

interface PBuilding { name: string; kind: string; capacity: number; notes: string }
interface PBatch {
  code: string; name: string; species_code: string; building_name: string | null; start_date: string | null
  initial_count: number; initial_age_days: number; breed: string; purchase_cost: number | null
}
interface PItem {
  name: string; category: string; unit: string; target_category: string; quantity: number
  unit_cost: number | null; reorder_level: number
}
interface Proposal {
  summary: string
  buildings: PBuilding[]
  batches: PBatch[]
  stock_items: PItem[]
  questions: string[]
  warnings?: string[]
}

const EXAMPLES = [
  'J’ai deux poulaillers de 3 000 places. Le 1er décembre j’ai reçu 2 800 poussins Cobb 500 dans le premier, payés 1 400 000 F CFA. J’ai 2 tonnes d’aliment démarrage à 350 F le kg.',
  'Élevage porcin : une maternité de 20 places avec 16 truies Large White et une porcherie d’engraissement de 150 places avec 120 porcs de 30 kg.',
  'Ferme laitière : une étable de 40 vaches Holstein, 5 tonnes de concentré, des vaccins contre la fièvre aphteuse.',
]

const AssistantContext = createContext<{ open: () => void; enabled: boolean }>({ open: () => {}, enabled: false })
export const useAssistant = () => useContext(AssistantContext)

const label = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { can } = useFarm()
  const { data } = useQuery({
    queryKey: ['assistant-status'],
    queryFn: () => api.get<{ enabled: boolean; model: string }>('assistant/status/'),
    staleTime: Infinity,
  })
  const value = useMemo(() => ({ open: () => setOpen(true), enabled: !!data?.enabled && can('manager') }), [data, can])
  return (
    <AssistantContext.Provider value={value}>
      {children}
      {can('manager') && <AssistantDialog open={open} onOpenChange={setOpen} enabled={!!data?.enabled} />}
    </AssistantContext.Provider>
  )
}

function Section({ icon: Icon, title, children }: { icon: typeof Layers; title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><Icon className="size-4 text-primary" /> {title}</p>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">{children}</ul>
    </div>
  )
}

function Row({ checked, onToggle, title, children }: { checked: boolean; onToggle: () => void; title: ReactNode; children?: ReactNode }) {
  return (
    <li className={cn('flex gap-3 px-3.5 py-3 transition', !checked && 'bg-surface-2 opacity-60')}>
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-1 size-4 shrink-0 accent-[hsl(var(--primary))]" aria-label="Inclure" />
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-medium">{title}</div>
        {children && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">{children}</div>}
      </div>
    </li>
  )
}

function NumberField({ value, onChange, suffix, invalid }: { value: number; onChange: (n: number) => void; suffix: string; invalid?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Input type="number" min={0} value={value || ''} placeholder="?" onChange={(e) => onChange(Number(e.target.value))} aria-invalid={invalid} className="h-8 w-24 text-[13px]" />
      {suffix}
    </span>
  )
}

function AssistantDialog({ open, onOpenChange, enabled }: { open: boolean; onOpenChange: (o: boolean) => void; enabled: boolean }) {
  const { farmId, farm, currency } = useFarm()
  const qc = useQueryClient()
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [excluded, setExcluded] = useState<Set<string>>(new Set())

  const reset = useCallback(() => {
    setProposal(null)
    setExcluded(new Set())
  }, [])
  const toggle = (key: string) => setExcluded((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n })
  const patch = <K extends 'buildings' | 'batches' | 'stock_items'>(kind: K, i: number, values: Partial<Proposal[K][number]>) =>
    setProposal((p) => p && { ...p, [kind]: p[kind].map((x, j) => (j === i ? { ...x, ...values } : x)) })

  const propose = async () => {
    setLoading(true)
    try {
      setProposal(await api.post<Proposal>('assistant/setup/propose/', { farm: farmId, description }))
      setExcluded(new Set())
    } catch (e) {
      toast.error((e as ApiError).message)
    } finally {
      setLoading(false)
    }
  }

  const apply = async () => {
    if (!proposal) return
    setApplying(true)
    const keep = <T,>(list: T[], kind: string) => list.filter((_, i) => !excluded.has(`${kind}-${i}`))
    const body = {
      ...proposal,
      buildings: keep(proposal.buildings, 'b'),
      batches: keep(proposal.batches, 'l'),
      stock_items: keep(proposal.stock_items, 's'),
    }
    delete body.warnings
    try {
      const res = await api.post<{ created: Record<string, number> }>('assistant/setup/apply/', { farm: farmId, proposal: body })
      await qc.invalidateQueries()
      const c = res.created
      toast.success('Configuration créée', { description: `${c.buildings} bâtiment(s), ${c.batches} lot(s), ${c.stock_items} article(s) de stock.` })
      onOpenChange(false)
      reset()
      setDescription('')
    } catch (e) {
      toast.error((e as ApiError).message)
    } finally {
      setApplying(false)
    }
  }

  const total = proposal ? proposal.buildings.length + proposal.batches.length + proposal.stock_items.length - excluded.size : 0

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { onOpenChange(o); if (!o) reset() }}
      size="lg"
      title={<span className="flex items-center gap-2"><Sparkles className="size-[18px] text-accent" /> Assistant de configuration</span>}
      description={proposal ? 'Vérifiez, ajustez puis confirmez : rien n’est créé sans votre accord.' : `Décrivez ${farm?.name ?? 'votre exploitation'} avec vos mots : l’assistant prépare bâtiments, lots et stocks.`}
      footer={
        !enabled ? (
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Fermer</Button>
        ) : proposal ? (
          <>
            <Button variant="secondary" onClick={reset}>Modifier la description</Button>
            <Button onClick={apply} loading={applying} disabled={total === 0}>Créer {total} élément(s)</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
            <Button onClick={propose} loading={loading} disabled={description.trim().length < 15}><Sparkles /> Préparer la configuration</Button>
          </>
        )
      }
    >
      {!enabled ? (
        <div className="space-y-3 text-sm text-muted">
          <p className="flex items-center gap-2 font-medium text-fg"><KeyRound className="size-4 text-accent" /> L’assistant IA n’est pas encore activé sur ce serveur.</p>
          <p>Il utilise Claude (Anthropic). Pour l’activer, l’administrateur ajoute une clé API dans <code className="rounded bg-surface-2 px-1 ring-1 ring-border">backend/.env</code> :</p>
          <pre className="rounded-xl bg-surface-2 p-3 text-[12.5px] text-fg ring-1 ring-border">ANTHROPIC_API_KEY=sk-ant-…</pre>
          <p>puis redémarre le serveur. La clé se crée sur platform.claude.com ; l’usage est facturé par Anthropic.</p>
        </div>
      ) : loading ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm text-muted"><Sparkles className="size-4 animate-pulse text-accent" /> L’assistant analyse votre description…</p>
          <Skeleton className="h-16" /><Skeleton className="h-24" /><Skeleton className="h-16" />
        </div>
      ) : !proposal ? (
        <div className="space-y-3">
          <Textarea
            rows={6}
            autoFocus
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={4000}
            placeholder="Ex. : j’ai un poulailler de 3 000 places et une porcherie de 200 places. J’ai reçu 2 500 poussins le 1er décembre…"
          />
          <div>
            <p className="mb-1.5 text-xs font-medium text-subtle">Exemples</p>
            <div className="flex flex-col gap-1.5">
              {EXAMPLES.map((ex) => (
                <button key={ex} onClick={() => setDescription(ex)} className="rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-left text-xs text-muted transition hover:border-primary/40 hover:text-fg">
                  {ex}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-subtle">Votre description est envoyée à Claude (Anthropic) pour être analysée. N’y mettez pas de données personnelles sensibles.</p>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="rounded-xl bg-primary-soft px-3.5 py-3 text-sm text-fg">{proposal.summary}</p>
          {proposal.warnings && proposal.warnings.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-warning-soft px-3.5 py-3 text-[13px] text-warning">
              {proposal.warnings.map((w) => <li key={w} className="flex gap-2"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{w}</li>)}
            </ul>
          )}
          {proposal.questions.length > 0 && (
            <ul className="space-y-1 rounded-xl bg-info-soft px-3.5 py-3 text-[13px] text-info">
              {proposal.questions.map((q) => <li key={q} className="flex gap-2"><CircleHelp className="mt-0.5 size-3.5 shrink-0" />{q}</li>)}
            </ul>
          )}
          {proposal.buildings.length > 0 && (
            <Section icon={Building2} title="Bâtiments">
              {proposal.buildings.map((b, i) => (
                <Row key={i} checked={!excluded.has(`b-${i}`)} onToggle={() => toggle(`b-${i}`)} title={<>{b.name} <span className="font-normal text-muted">· {label(BUILDING_KINDS, b.kind)}</span></>}>
                  Capacité <NumberField value={b.capacity} onChange={(n) => patch('buildings', i, { capacity: n })} suffix="têtes" invalid={!b.capacity} />
                </Row>
              ))}
            </Section>
          )}
          {proposal.batches.length > 0 && (
            <Section icon={Layers} title="Lots">
              {proposal.batches.map((l, i) => (
                <Row key={i} checked={!excluded.has(`l-${i}`)} onToggle={() => toggle(`l-${i}`)} title={<>{l.code} <span className="font-normal text-muted">· {l.name || l.species_code}{l.breed && ` · ${l.breed}`}</span></>}>
                  <NumberField value={l.initial_count} onChange={(n) => patch('batches', i, { initial_count: n })} suffix="têtes" invalid={!l.initial_count} />
                  <span>· {l.building_name ?? 'sans bâtiment'} · entrée {l.start_date ?? 'aujourd’hui'}</span>
                  {l.purchase_cost ? <span>· achat {money(l.purchase_cost, currency)}</span> : null}
                </Row>
              ))}
            </Section>
          )}
          {proposal.stock_items.length > 0 && (
            <Section icon={Package} title="Stocks">
              {proposal.stock_items.map((s, i) => (
                <Row key={i} checked={!excluded.has(`s-${i}`)} onToggle={() => toggle(`s-${i}`)} title={<>{s.name} <span className="font-normal text-muted">· {label(STOCK_CATEGORIES, s.category)}</span></>}>
                  En stock <NumberField value={s.quantity} onChange={(n) => patch('stock_items', i, { quantity: n })} suffix={s.unit} />
                  {s.unit_cost ? <span>· {money(s.unit_cost, currency, 2)}/{s.unit}</span> : <span>· prix à compléter plus tard</span>}
                </Row>
              ))}
            </Section>
          )}
        </div>
      )}
    </Dialog>
  )
}
