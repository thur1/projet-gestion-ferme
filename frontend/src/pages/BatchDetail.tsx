import {
  ArrowLeft,
  ClipboardPen,
  Egg,
  HandCoins,
  HeartPulse,
  Lock,
  Milk,
  MoreHorizontal,
  Pencil,
  Plus,
  Scale,
  Trash2,
  TriangleAlert,
  Undo2,
  Wallet,
  Wheat,
} from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { TrendChart } from '@/components/charts/charts'
import { BatchForm } from '@/components/forms/BatchForm'
import { CloseBatchDialog } from '@/components/forms/CloseBatchDialog'
import { DailyLogDialog } from '@/components/forms/DailyLogForm'
import { HealthForm } from '@/components/forms/HealthForm'
import { SaleForm } from '@/components/forms/SaleForm'
import { ReproForm } from '@/components/forms/ReproForm'
import { TransactionForm } from '@/components/forms/TransactionForm'
import { COST_COLORS, CostBreakdown, UnpricedWarning } from '@/components/costs'
import { Kpi } from '@/components/kpi'
import { SpeciesIcon } from '@/components/species'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useFarm } from '@/context/farm'
import {
  useBatch,
  useBatchLedger,
  useBatchPerformance,
  useDailyLogs,
  useHealthEvents,
  useRemove,
  useReproEvents,
} from '@/hooks/api'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { date, money, num, pct, moneyShort } from '@/lib/format'
import { CLOSING_REASONS } from '@/lib/labels'
import type { Batch, BatchPerformance, DailyLog, LedgerLine } from '@/lib/types'

type Tab = 'performance' | 'journal' | 'sante' | 'repro' | 'economie'

function PerformanceCharts({ perf }: { perf: BatchPerformance }) {
  const series = perf.series ?? []
  if (!series.length) return <EmptyState icon={ClipboardPen} title="Pas encore de saisie" description="Les courbes apparaîtront après les premiers relevés." />
  const weights = series.filter((s) => s.avg_weight_kg)
  const mortality = series.reduce<{ date: string; mortality: number; cumul: number }[]>(
    (acc, s) => [...acc, { date: s.date, mortality: s.mortality, cumul: (acc.at(-1)?.cumul ?? 0) + s.mortality }],
    [],
  )
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {perf.production === 'eggs' && (
        <Card className="xl:col-span-2">
          <CardHeader title="Production d’œufs" description="Œufs ramassés et taux de ponte journalier" />
          <div className="px-2 pb-3 pt-2">
            <TrendChart data={series} series={[
              { key: 'eggs', label: 'Œufs', digits: 0, type: 'bar', color: 'hsl(var(--chart-2))' },
              { key: 'laying_rate', label: 'Taux de ponte', unit: '%', digits: 1, type: 'line', axis: 'right', color: 'hsl(var(--chart-1))' },
            ]} />
          </div>
        </Card>
      )}
      {perf.production === 'milk' && (
        <Card className="xl:col-span-2">
          <CardHeader title="Production laitière" description="Litres par jour" />
          <div className="px-2 pb-3 pt-2">
            <TrendChart data={series} series={[{ key: 'milk_l', label: 'Lait', unit: 'L', digits: 0, color: 'hsl(var(--chart-3))' }]} />
          </div>
        </Card>
      )}
      {weights.length > 0 && (
        <Card>
          <CardHeader title="Courbe de croissance" description="Poids moyen mesuré" />
          <div className="px-2 pb-3 pt-2">
            <TrendChart data={weights} series={[{ key: 'avg_weight_kg', label: 'Poids moyen', unit: 'kg', digits: 3, type: 'line' }]} height={240} />
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Alimentation" description="Aliment distribué par jour" />
        <div className="px-2 pb-3 pt-2">
          <TrendChart data={series} series={[{ key: 'feed_kg', label: 'Aliment', unit: 'kg', digits: 0 }]} height={240} />
        </div>
      </Card>
      <Card className={cn(weights.length === 0 && 'xl:col-span-1')}>
        <CardHeader title="Mortalité" description="Pertes journalières et cumul" />
        <div className="px-2 pb-3 pt-2">
          <TrendChart data={mortality} height={240} series={[
            { key: 'mortality', label: 'Pertes du jour', digits: 0, type: 'bar', color: 'hsl(var(--chart-4))' },
            { key: 'cumul', label: 'Cumul', digits: 0, type: 'line', axis: 'right', color: 'hsl(var(--chart-5))' },
          ]} />
        </div>
      </Card>
    </div>
  )
}

function Journal({ batch }: { batch: Batch }) {
  const { can } = useFarm()
  const { data = [], isLoading } = useDailyLogs({ batch: batch.id })
  const [edit, setEdit] = useState<DailyLog | undefined>()
  const [open, setOpen] = useState(false)
  const remove = useRemove('daily-logs', { invalidate: ['batches', 'stock-items'], success: 'Saisie supprimée' })
  const prod = batch.species_production
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Journal d’élevage"
        description={`${data.length} relevé(s)`}
        action={can('worker') && batch.status === 'active' && <Button size="sm" onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Saisie</Button>}
      />
      <div className="mt-3">
        {isLoading ? <div className="p-5"><Skeleton className="h-40" /></div> : data.length === 0 ? (
          <EmptyState icon={ClipboardPen} title="Aucune saisie" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th align="right">Mortalité</Th>
                <Th align="right">Sorties</Th>
                <Th align="right">Aliment</Th>
                {prod === 'eggs' && <Th align="right">Œufs</Th>}
                {prod === 'milk' && <Th align="right">Lait</Th>}
                <Th align="right">Poids</Th>
                <Th>Observations</Th>
                <Th>Saisi par</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {data.map((l) => (
                <Tr key={l.id}>
                  <Td className="font-medium">{date(l.date, 'EEE d MMM')}</Td>
                  <Td align="right" className={cn(l.mortality > 0 && 'font-semibold text-danger')}>{l.mortality}</Td>
                  <Td align="right">{l.culls || '—'}</Td>
                  <Td align="right">{num(l.feed_kg, 1)} kg</Td>
                  {prod === 'eggs' && <Td align="right">{num(l.eggs)}</Td>}
                  {prod === 'milk' && <Td align="right">{num(l.milk_l, 1)} L</Td>}
                  <Td align="right">{l.avg_weight_kg ? `${num(l.avg_weight_kg, 3)} kg` : '—'}</Td>
                  <Td className="max-w-[240px] truncate text-muted">{l.notes || '—'}</Td>
                  <Td className="text-muted">{l.recorded_by ?? '—'}</Td>
                  <Td align="right">
                    {can('worker') && batch.status === 'active' && (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(l); setOpen(true) }}><Pencil /></Button>
                        {can('manager') && (
                          <Confirm
                            title="Supprimer cette saisie ?"
                            description="La consommation de stock associée sera annulée."
                            onConfirm={() => remove.mutateAsync(l.id)}
                            trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Supprimer" onClick={o}><Trash2 /></Button>}
                          />
                        )}
                      </div>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      <DailyLogDialog open={open} onOpenChange={setOpen} batch={batch} log={edit} />
    </Card>
  )
}

function HealthTab({ batch }: { batch: Batch }) {
  const { can, finance, currency } = useFarm()
  const { data = [] } = useHealthEvents({ batch: batch.id })
  const [open, setOpen] = useState(false)
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Historique sanitaire" action={can('worker') && <Button size="sm" onClick={() => setOpen(true)}><Plus /> Événement</Button>} />
      <div className="mt-3">
        {data.length === 0 ? <EmptyState icon={HeartPulse} title="Aucun événement sanitaire" /> : (
          <Table>
            <thead><tr><Th>Date</Th><Th>Type</Th><Th>Intitulé</Th><Th>Produit</Th><Th>Délai d’attente</Th>{finance && <Th align="right">Coût</Th>}<Th>Statut</Th></tr></thead>
            <tbody>
              {data.map((e) => (
                <Tr key={e.id}>
                  <Td>{date(e.date)}</Td>
                  <Td>{e.kind_label}</Td>
                  <Td className="font-medium">{e.title}</Td>
                  <Td className="text-muted">{e.product || '—'}</Td>
                  <Td>{e.withdrawal_end ? `jusqu’au ${date(e.withdrawal_end)}` : '—'}</Td>
                  {finance && <Td align="right">{e.cost ? money(e.cost, currency) : '—'}</Td>}
                  <Td><Badge tone={e.status === 'done' ? 'success' : e.status === 'planned' ? 'info' : 'neutral'}>{e.status_label}</Badge></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      <HealthForm open={open} onOpenChange={setOpen} batchId={batch.id} />
    </Card>
  )
}

function ReproTab({ batch }: { batch: Batch }) {
  const { can } = useFarm()
  const { data = [] } = useReproEvents({ batch: batch.id })
  const [open, setOpen] = useState(false)
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Reproduction" action={can('worker') && <Button size="sm" onClick={() => setOpen(true)}><Plus /> Événement</Button>} />
      <div className="mt-3">
        {data.length === 0 ? <EmptyState icon={HeartPulse} title="Aucun événement" /> : (
          <Table>
            <thead><tr><Th>Date</Th><Th>Événement</Th><Th>Femelle</Th><Th>Détail</Th><Th>Prévision</Th></tr></thead>
            <tbody>
              {data.map((e) => (
                <Tr key={e.id}>
                  <Td>{date(e.date)}</Td>
                  <Td className="font-medium">{e.kind_label}</Td>
                  <Td>{e.female_id || '—'}</Td>
                  <Td className="text-muted">
                    {e.kind === 'birth' ? `${e.born_alive} vivants · ${e.stillborn} mort-nés` : e.kind === 'weaning' ? `${e.weaned} sevrés` : e.result_label || e.male_id || '—'}
                  </Td>
                  <Td>{e.expected_date ? date(e.expected_date) : '—'}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>
      <ReproForm open={open} onOpenChange={setOpen} batchId={batch.id} />
    </Card>
  )
}

function EconomyTab({ batch, perf, onEditBatch }: { batch: Batch; perf?: BatchPerformance; onEditBatch: () => void }) {
  const { currency, can } = useFarm()
  const { data: ledger = [], isLoading } = useBatchLedger(batch.id)
  const [open, setOpen] = useState(false)
  const [family, setFamily] = useState<'all' | LedgerLine['family'] | 'income'>('all')
  const rows = ledger.filter((l) => family === 'all' || (family === 'income' ? l.kind === 'income' : l.kind === 'expense' && l.family === family))
  const missingPurchase = !batch.purchase_unit_cost
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="p-5">
        <h3 className="text-[15px] font-semibold">Compte de résultat du lot</h3>
        <dl className="mt-4 space-y-3 text-sm">
          <div className="flex justify-between"><dt className="text-muted">Recettes (ventes)</dt><dd className="font-medium tabular text-success">{money(perf?.income, currency)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Coûts totaux</dt><dd className="font-medium tabular">− {money(perf?.expense, currency)}</dd></div>
          <div className="flex justify-between border-t border-border pt-3 text-[15px]"><dt className="font-semibold">{(perf?.income ?? 0) > 0 ? 'Bénéfice du lot' : 'Résultat provisoire'}</dt><dd className={cn('font-semibold tabular', (perf?.margin ?? 0) < 0 ? 'text-danger' : 'text-success')}>{money(perf?.margin, currency)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Par tête (effectif initial)</dt><dd className="tabular">{money(perf?.margin_per_head, currency, 2)}</dd></div>
          {perf?.unit_cost && <div className="flex justify-between"><dt className="text-muted">{perf.unit_cost.label}</dt><dd className="tabular">{money(perf.unit_cost.value, currency, 2)}</dd></div>}
        </dl>
        {perf && (
          <div className="mt-5 space-y-3">
            <p className="text-[13px] font-semibold">Répartition des coûts</p>
            <CostBreakdown perf={perf} currency={currency} />
            <UnpricedWarning perf={perf} />
          </div>
        )}
        <div className="mt-5 rounded-xl bg-surface-2 p-3.5 text-xs leading-relaxed text-muted ring-1 ring-border">
          <p className="font-semibold text-fg">Comment est calculée la marge ?</p>
          <p className="mt-1">
            <strong>Résultat = ventes − (achat des animaux + alimentation + santé + main-d’œuvre + autres charges).</strong>
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li><strong>Recettes</strong> : ventes imputées au lot dans Finances.</li>
            <li><strong>Achat des animaux</strong> : effectif initial × prix d’achat par tête (modifiable dans le lot).</li>
            <li><strong>Main-d’œuvre</strong> : salaire des employés affectés au lot, réparti automatiquement jour par jour.</li>
            <li><strong>Santé</strong> : produits prélevés du stock et coût des soins (honoraires).</li>
            <li><strong>Consommations</strong> : aliments et produits vétérinaires prélevés du stock lors des saisies et des soins, valorisés au coût moyen d’achat.</li>
          </ul>
          <p className="mt-1.5">Tant qu’aucune vente n’est enregistrée, la marge est négative : elle reflète les coûts déjà engagés.</p>
        </div>
      </Card>
      <div className="space-y-4 lg:col-span-2">
        {missingPurchase && (
          <div className="flex flex-col gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-[13px] sm:flex-row sm:items-center">
            <TriangleAlert className="size-4 shrink-0 text-warning" />
            <p className="flex-1 text-fg/80">
              <strong className="text-fg">Prix d’achat des animaux non renseigné.</strong> Sans lui, le coût de revient et la marge du lot sont sous-estimés.
            </p>
            {can('manager') && <Button size="sm" variant="secondary" onClick={onEditBatch}>Renseigner le prix</Button>}
          </div>
        )}
        <Card className="overflow-hidden">
          <CardHeader
            title="Journal des recettes et des coûts"
            description="Tout ce qui compose le résultat du lot, enregistré automatiquement depuis les saisies, soins, stocks, salariés et ventes."
            action={can('manager') && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus /> Autre dépense</Button>}
          />
          <div className="mt-3 overflow-x-auto px-5">
            <Segmented
              value={family}
              onChange={setFamily}
              options={[
                { value: 'all', label: 'Tout', count: ledger.length },
                { value: 'income', label: 'Recettes' },
                { value: 'animals', label: 'Achat' },
                { value: 'feed', label: 'Aliment' },
                { value: 'health', label: 'Santé' },
                { value: 'labor', label: 'Main-d’œuvre' },
                { value: 'other', label: 'Autres' },
              ]}
            />
          </div>
          <div className="mt-3">
            {isLoading ? <div className="p-5"><Skeleton className="h-40" /></div> : rows.length === 0 ? (
              <EmptyState icon={Wallet} title="Aucune ligne" description="Les coûts apparaissent dès la première saisie, le premier soin ou l’affectation d’un salarié." />
            ) : (
              <Table>
                <thead><tr><Th>Date</Th><Th>Libellé</Th><Th>Origine</Th><Th align="right">Montant</Th></tr></thead>
                <tbody>
                  {rows.map((l, idx) => (
                    <Tr key={`${l.origin}-${l.transaction ?? idx}`}>
                      <Td className="text-muted">{l.period ? date(`${l.period}-01`, 'MMM yyyy') : date(l.date)}</Td>
                      <Td className="whitespace-normal">
                        <p className="flex items-center gap-2 font-medium">
                          <span className="size-2 shrink-0 rounded-full" style={{ background: l.kind === 'income' ? 'hsl(var(--success))' : COST_COLORS[l.family] }} />
                          {l.label}
                        </p>
                        {l.unpriced && <p className="text-xs text-warning">Article sans prix d’achat : coût non compté</p>}
                      </Td>
                      <Td className="whitespace-normal"><Badge tone={l.editable ? 'neutral' : 'info'} className="whitespace-normal">{l.source}</Badge></Td>
                      <Td align="right" className={cn('font-medium', l.kind === 'income' && 'text-success')}>
                        {l.kind === 'income' ? '+' : '−'} {money(l.amount, currency)}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
          <p className="border-t border-border px-5 py-3 text-xs text-subtle">
            Aliments et produits : quantités prélevées du stock × prix moyen d’achat, regroupées par mois. Main-d’œuvre : salaire des
            employés affectés au lot, réparti jour par jour entre leurs lots. N’utilisez « Autre dépense » que pour ce qui n’est pas déjà suivi (transport, énergie dédiée…).
          </p>
        </Card>
      </div>
      <TransactionForm open={open} onOpenChange={setOpen} batchId={batch.id} />
    </div>
  )
}

export default function BatchDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { can, currency, finance } = useFarm()
  const { data: batch, isLoading, error } = useBatch(id)
  const { data: perf } = useBatchPerformance(id)
  const [tab, setTab] = useState<Tab>('performance')
  const [edit, setEdit] = useState(false)
  const [closing, setClosing] = useState(false)
  const [selling, setSelling] = useState(false)
  const remove = useRemove('batches', { success: 'Lot supprimé' })
  const reopen = useMutation({
    mutationFn: () => api.post(`batches/${id}/reopen/`),
    onSuccess: () => {
      qc.invalidateQueries()
      toast.success('Lot rouvert')
    },
  })

  if (error) return <ErrorState message={(error as Error).message} />
  if (isLoading || !batch) return <div className="space-y-4"><Skeleton className="h-20" /><Skeleton className="h-32" /><Skeleton className="h-80" /></div>

  const prod = batch.species_production
  const showRepro = ['breeding', 'milk', 'mixed'].includes(prod)
  const closingLabel = CLOSING_REASONS.find((r) => r.value === batch.closing_reason)?.label

  return (
    <>
      <Link to="/lots" className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Lots
      </Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <SpeciesIcon category={batch.species_category} size="lg" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{batch.code}</h1>
              <Badge tone={batch.status === 'active' ? 'success' : 'neutral'} dot>{batch.status_label}</Badge>
              {batch.breed && <Badge>{batch.breed}</Badge>}
            </div>
            <p className="mt-1 text-sm text-muted">
              {batch.name && `${batch.name} · `}{batch.species_name} · {batch.building_name ?? 'sans bâtiment'} · entré le {date(batch.start_date)}
              {batch.end_date && ` · clôturé le ${date(batch.end_date)} (${closingLabel})`}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {batch.status === 'active' && can('manager') && finance && (
            <Button variant="secondary" onClick={() => setSelling(true)}><HandCoins /> Vendre</Button>
          )}
          {batch.status === 'active' && can('worker') && (
            <Link to={`/saisie?lot=${batch.id}`}><Button><ClipboardPen /> Saisie</Button></Link>
          )}
          {can('manager') && (
            <Menu>
              <MenuTrigger asChild><Button variant="secondary" size="icon" aria-label="Actions"><MoreHorizontal /></Button></MenuTrigger>
              <MenuContent>
                <MenuItem icon={<Pencil />} onSelect={() => setEdit(true)}>Modifier</MenuItem>
                {batch.status === 'active' ? (
                  <MenuItem icon={<Lock />} onSelect={() => setClosing(true)}>Clôturer le lot</MenuItem>
                ) : (
                  <MenuItem icon={<Undo2 />} onSelect={() => reopen.mutate()}>Rouvrir le lot</MenuItem>
                )}
                <Confirm
                  title={`Supprimer le lot ${batch.code} ?`}
                  description="Toutes les saisies, événements et imputations du lot seront supprimés. Préférez la clôture pour conserver l’historique."
                  onConfirm={async () => {
                    await remove.mutateAsync(batch.id)
                    navigate('/lots')
                  }}
                  trigger={(o) => <MenuItem icon={<Trash2 />} danger onSelect={o}>Supprimer</MenuItem>}
                />
              </MenuContent>
            </Menu>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Effectif présent" icon={HeartPulse} loading={!perf} value={num(perf?.current_count)} unit={`/ ${num(batch.initial_count)}`} hint={perf && `${perf.age_days} jours d’âge · ${perf.duration_days} j en lot`} />
        <Kpi label="Mortalité cumulée" icon={HeartPulse} loading={!perf} value={pct(perf?.mortality_rate, 2)} hint={perf && `${num(perf.mortality)} pertes · ${num(perf.culls)} réformes · ${num(perf.sold)} vendus`} />
        {prod === 'eggs' ? (
          <Kpi label="Taux de ponte moyen" icon={Egg} loading={!perf} value={pct(perf?.laying_rate)} hint={perf && `${num(perf.eggs_total)} œufs au total`} />
        ) : prod === 'milk' ? (
          <Kpi label="Lait / tête / jour" icon={Milk} loading={!perf} value={num(perf?.milk_per_head_day_l, 1)} unit="L" hint={perf && `${num(perf.milk_total_l)} L au total`} />
        ) : (
          <Kpi label="GMQ · Indice de conso." icon={Scale} loading={!perf} value={perf?.adg_g ? `${num(perf.adg_g)} g` : '—'} unit={perf?.fcr ? `· IC ${num(perf.fcr, 2)}` : undefined} hint={perf?.last_weight_kg ? `Dernier poids ${num(perf.last_weight_kg, 3)} kg` : 'Aucune pesée'} />
        )}
        {!finance ? (
          <Kpi label="Aliment distribué" icon={Wheat} loading={!perf} value={num(perf?.feed_total_kg)} unit="kg" hint={perf?.feed_per_head_day_g ? `${num(perf.feed_per_head_day_g)} g/tête/jour` : undefined} />
        ) : perf && perf.income === 0 && batch.status === 'active' ? (
          <Kpi
            label="Coûts engagés"
            icon={Wallet}
            value={moneyShort(perf.expense, currency)}
            hint={<button className="underline decoration-dotted underline-offset-2 hover:text-fg" onClick={() => setTab('economie')}>Marge calculée à la vente · détail</button>}
          />
        ) : (
          <Kpi
            label="Marge du lot"
            icon={Wallet}
            loading={!perf}
            value={moneyShort(perf?.margin, currency)}
            hint={<button className="underline decoration-dotted underline-offset-2 hover:text-fg" onClick={() => setTab('economie')}>{perf?.unit_cost ? `${perf.unit_cost.label} : ${money(perf.unit_cost.value, currency, 2)}` : 'Voir le calcul'}</button>}
          />
        )}
      </div>

      <div className="mb-4 mt-6 overflow-x-auto">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'performance', label: 'Performances' },
            { value: 'journal', label: 'Journal', count: perf?.logs_count },
            { value: 'sante', label: 'Santé' },
            ...(showRepro ? [{ value: 'repro' as Tab, label: 'Reproduction' }] : []),
            ...(finance ? [{ value: 'economie' as Tab, label: 'Économie' }] : []),
          ]}
        />
      </div>
      {tab === 'performance' && (perf ? <PerformanceCharts perf={perf} /> : <Skeleton className="h-80" />)}
      {tab === 'journal' && <Journal batch={batch} />}
      {tab === 'sante' && <HealthTab batch={batch} />}
      {tab === 'repro' && <ReproTab batch={batch} />}
      {tab === 'economie' && finance && <EconomyTab batch={batch} perf={perf} onEditBatch={() => setEdit(true)} />}

      <p className="mt-6 flex items-center gap-1.5 text-xs text-subtle"><Wheat className="size-3.5" /> Aliment total : {num(perf?.feed_total_kg)} kg {perf?.feed_per_head_day_g && `· ${num(perf.feed_per_head_day_g)} g/tête/jour`}</p>

      <BatchForm open={edit} onOpenChange={setEdit} batch={batch} />
      <CloseBatchDialog open={closing} onOpenChange={setClosing} batch={batch} />
      <SaleForm open={selling} onOpenChange={setSelling} batch={batch} lastWeightKg={perf?.last_weight_kg} />
    </>
  )
}
