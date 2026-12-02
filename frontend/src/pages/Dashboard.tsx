import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  Egg,
  HeartPulse,
  Layers,
  Milk,
  Wallet,
  Wheat,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { AlertList } from '@/components/alerts'
import { Donut, TrendChart, type Serie } from '@/components/charts/charts'
import { Kpi } from '@/components/kpi'
import { Onboarding } from '@/components/onboarding'
import { PageHeader } from '@/components/page'
import { SpeciesIcon } from '@/components/species'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState, ErrorState, Progress, Skeleton } from '@/components/ui/feedback'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useAuth } from '@/context/auth'
import { useFarm } from '@/context/farm'
import { useAgenda, useDashboard } from '@/hooks/api'
import { cn } from '@/lib/cn'
import { compact, date, delta, money, num, pct, moneyShort } from '@/lib/format'
import type { Dashboard } from '@/lib/types'

const METRICS: { key: 'feed_kg' | 'eggs' | 'milk_l' | 'mortality'; label: string; serie: Serie }[] = [
  { key: 'feed_kg', label: 'Aliment', serie: { key: 'feed_kg', label: 'Aliment distribué', unit: 'kg', digits: 0 } },
  { key: 'eggs', label: 'Œufs', serie: { key: 'eggs', label: 'Œufs ramassés', digits: 0, color: 'hsl(var(--chart-2))' } },
  { key: 'milk_l', label: 'Lait', serie: { key: 'milk_l', label: 'Lait produit', unit: 'L', digits: 0, color: 'hsl(var(--chart-3))' } },
  { key: 'mortality', label: 'Mortalité', serie: { key: 'mortality', label: 'Mortalité', digits: 0, type: 'bar', color: 'hsl(var(--chart-4))' } },
]

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir'
}

function ProductionChart({ data }: { data: Dashboard }) {
  const available = METRICS.filter((m) => m.key === 'feed_kg' || m.key === 'mortality' || data.series.some((s) => s[m.key] > 0))
  const [metric, setMetric] = useState(available[0]?.key ?? 'feed_kg')
  const current = METRICS.find((m) => m.key === metric) ?? METRICS[0]
  return (
    <Card className="xl:col-span-2">
      <CardHeader
        title="Évolution journalière"
        description={`${data.period_days} derniers jours · toutes espèces`}
        action={<Segmented value={metric} onChange={setMetric} options={available.map((m) => ({ value: m.key, label: m.label }))} />}
      />
      <div className="px-2 pb-3 pt-2 sm:px-3">
        <TrendChart data={data.series as unknown as Record<string, unknown>[]} series={[current.serie]} height={280} />
      </div>
    </Card>
  )
}

function Agenda() {
  const { data, isLoading } = useAgenda()
  const items = (data ?? []).slice(0, 6)
  const TYPE = { health: 'Santé', reminder: 'Rappel', birth: 'Naissance', batch_end: 'Sortie' } as const
  return (
    <Card>
      <CardHeader title="À venir" description="Interventions et échéances" action={<CalendarClock className="size-4 text-subtle" />} />
      <div className="px-2 pb-3">
        {isLoading ? (
          <div className="space-y-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : items.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted">Aucune échéance planifiée.</p>
        ) : (
          <ul>
            {items.map((it, i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2">
                <div className={cn('w-12 shrink-0 rounded-lg py-1 text-center ring-1', it.overdue ? 'bg-danger-soft text-danger ring-danger/20' : 'bg-surface-2 ring-border')}>
                  <div className="text-[10px] font-semibold uppercase leading-none">{date(it.date, 'MMM')}</div>
                  <div className="text-base font-semibold leading-tight tabular">{date(it.date, 'd')}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium">{it.title}</p>
                  <p className="truncate text-xs text-muted">
                    {TYPE[it.type]} {it.batch && `· ${it.batch}`} {it.subtitle && `· ${it.subtitle}`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  )
}

export default function DashboardPage() {
  const [days, setDays] = useState(30)
  const { user } = useAuth()
  const { farm, currency, farms, isLoading: farmsLoading, finance, full } = useFarm()
  const { data, isLoading, error, refetch } = useDashboard(days)
  const navigate = useNavigate()
  const loading = isLoading || !data

  if (!farmsLoading && farms.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Layers}
          title="Aucune ferme accessible"
          description="Créez une ferme ou demandez à un gestionnaire de vous y donner accès."
          action={<Link to="/parametres?tab=fermes"><Button>Créer une ferme</Button></Link>}
        />
      </Card>
    )
  }

  const c = data?.current
  const p = data?.previous
  const hasEggs = (c?.eggs ?? 0) > 0
  const hasMilk = (c?.milk_l ?? 0) > 0

  return (
    <>
      <PageHeader
        eyebrow={date(new Date(), 'EEEE d MMMM yyyy')}
        title={`${greeting()}, ${user?.first_name || ''}`.trim()}
        description={farm ? (full ? `Vue d’ensemble de ${farm.name}` : `Vos lots à ${farm.name}`) : undefined}
        actions={
          <Segmented
            value={days}
            onChange={setDays}
            options={[
              { value: 7, label: '7 j' },
              { value: 30, label: '30 j' },
              { value: 90, label: '90 j' },
            ]}
          />
        }
      />
      {data && full && <Onboarding hasLogs={data.series.some((s) => s.feed_kg > 0 || s.mortality > 0 || s.eggs > 0 || s.milk_l > 0)} />}
      {error && <ErrorState message={(error as Error).message} onRetry={() => refetch()} />}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi
          label="Cheptel présent"
          icon={Layers}
          loading={loading}
          value={compact(data?.headcount)}
          unit="têtes"
          hint={data && `${data.active_batches} lots actifs · occupation ${pct(data.occupancy_rate, 0)}`}
        />
        <Kpi
          label="Mortalité"
          icon={HeartPulse}
          loading={loading}
          value={pct(c?.mortality_rate, 2)}
          deltaPct={c && p ? delta(c.mortality, p.mortality) : null}
          goodWhen="down"
          hint={c && `${num(c.mortality)} pertes · vs période préc.`}
        />
        {hasEggs ? (
          <Kpi
            label="Taux de ponte"
            icon={Egg}
            loading={loading}
            value={pct(c?.laying_rate, 1)}
            deltaPct={c && p ? delta(c.eggs, p.eggs) : null}
            hint={c && `${compact(c.eggs)} œufs`}
          />
        ) : hasMilk ? (
          <Kpi label="Lait produit" icon={Milk} loading={loading} value={compact(c?.milk_l)} unit="L" deltaPct={c && p ? delta(c.milk_l, p.milk_l) : null} />
        ) : (
          <Kpi label="Aliment distribué" icon={Wheat} loading={loading} value={compact(c?.feed_kg)} unit="kg" deltaPct={c && p ? delta(c.feed_kg, p.feed_kg) : null} goodWhen="down" />
        )}
        {finance ? <Kpi
          label="Recettes − dépenses"
          icon={Wallet}
          loading={loading}
          value={moneyShort(c?.margin, currency)}
          deltaPct={c && p ? delta(c.margin, p.margin) : null}
          hint={c && `Trésorerie de la période · ${money(c.income, currency)} de recettes`}
        /> : (
          <Kpi label="Aliment distribué" icon={Wheat} loading={loading} value={compact(c?.feed_kg)} unit="kg" deltaPct={c && p ? delta(c.feed_kg, p.feed_kg) : null} goodWhen="down" />
        )}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        {data ? <ProductionChart data={data} /> : <Skeleton className="h-[360px] xl:col-span-2" />}
        <Card className="flex flex-col">
          <CardHeader
            title="Alertes"
            description="Points nécessitant votre attention"
            action={data && data.alerts.length > 0 && <Badge tone={data.alerts.some((a) => a.level === 'critical') ? 'danger' : 'warning'}>{data.alerts.length}</Badge>}
          />
          <div className="scrollbar-thin mt-2 max-h-[318px] flex-1 overflow-y-auto">
            {!data ? (
              <div className="space-y-2 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
            ) : data.alerts.length ? (
              <AlertList alerts={data.alerts} compact />
            ) : (
              <EmptyState icon={CircleCheck} title="Tout est en ordre" description="Aucune alerte active." />
            )}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="overflow-hidden xl:col-span-3">
          <CardHeader
            title="Lots en cours"
            description="Performances techniques et économiques"
            action={
              <Link to="/lots">
                <Button variant="ghost" size="sm">
                  Tous les lots <ArrowRight />
                </Button>
              </Link>
            }
          />
          <div className="mt-3">
            {!data ? (
              <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
            ) : data.batches.length === 0 ? (
              <EmptyState icon={Layers} title="Aucun lot actif" action={<Link to="/lots"><Button size="sm">Créer un lot</Button></Link>} />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Lot</Th>
                    <Th align="right">Effectif</Th>
                    <Th align="right">Âge</Th>
                    <Th align="right">Mortalité</Th>
                    <Th align="right">Indicateur clé</Th>
                    {finance && <Th align="right">Marge</Th>}
                  </tr>
                </thead>
                <tbody>
                  {data.batches.map((b) => (
                    <Tr key={b.batch} onClick={() => navigate(`/lots/${b.batch}`)}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <SpeciesIcon category={b.species_category ?? 'other'} size="sm" />
                          <div>
                            <p className="font-semibold">{b.code}</p>
                            <p className="text-xs text-muted">{b.species_name} {b.building_name && `· ${b.building_name}`}</p>
                          </div>
                        </div>
                      </Td>
                      <Td align="right">{num(b.current_count)}</Td>
                      <Td align="right">{num(b.age_days)} j</Td>
                      <Td align="right">
                        <span className={cn((b.mortality_rate ?? 0) > 5 && 'font-semibold text-danger')}>{pct(b.mortality_rate, 2)}</span>
                      </Td>
                      <Td align="right">
                        {b.production === 'eggs' ? (
                          <span>ponte {pct(b.laying_rate)}</span>
                        ) : b.production === 'milk' ? (
                          <span>{num(b.milk_per_head_day_l, 1)} L/j/tête</span>
                        ) : b.fcr ? (
                          <span>IC {num(b.fcr, 2)} · {num(b.adg_g, 0)} g/j</span>
                        ) : (
                          <span className="text-subtle">—</span>
                        )}
                      </Td>
                      {finance && (
                        <Td align="right" className={cn('font-medium', (b.margin ?? 0) < 0 ? 'text-danger' : 'text-success')}>
                          {money(b.margin, currency)}
                        </Td>
                      )}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
        </Card>

      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Répartition du cheptel" description="Par espèce" />
            {data && data.by_category.length > 0 ? (
              <div className="flex items-center gap-4 px-5 pb-5 pt-2">
                <div className="w-[120px] shrink-0">
                  <Donut data={data.by_category.map((c) => ({ label: c.label, value: c.headcount }))} height={120} />
                </div>
                <ul className="min-w-0 flex-1 space-y-2.5">
                  {data.by_category.map((cat) => (
                    <li key={cat.category}>
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="flex items-center gap-2 font-medium">
                          <SpeciesIcon category={cat.category} size="sm" className="size-5 rounded-md [&_svg]:size-3" />
                          {cat.label}
                        </span>
                        <span className="tabular text-muted">{num(cat.headcount)}</span>
                      </div>
                      <Progress className="mt-1.5" value={(cat.headcount / (data.headcount || 1)) * 100} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="p-5"><Skeleton className="h-28" /></div>
            )}
          </Card>
          <Agenda />
      </div>
    </>
  )
}
