import { CalendarDays, Layers, Plus, Search, Sparkles } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useCreateParam } from '@/hooks/theme'
import { Link } from 'react-router'
import { BatchForm } from '@/components/forms/BatchForm'
import { useAssistant } from '@/components/assistant'
import { PageHeader } from '@/components/page'
import { SpeciesIcon } from '@/components/species'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, Progress, Skeleton } from '@/components/ui/feedback'
import { Input, Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useFarm } from '@/context/farm'
import { useBatches } from '@/hooks/api'
import { cn } from '@/lib/cn'
import { date, daysAgo, isoToday, num, pct } from '@/lib/format'
import { SPECIES_META } from '@/lib/labels'
import type { Batch, SpeciesCategory } from '@/lib/types'

function BatchCard({ b }: { b: Batch }) {
  const survival = (b.current_count / b.initial_count) * 100
  const mortality = 100 - survival
  const stale = b.status === 'active' && (!b.last_log_date || b.last_log_date < isoToday(-1))
  return (
    <Link to={`/lots/${b.id}`} className="group">
      <Card className="h-full p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-pop">
        <div className="flex items-start gap-3">
          <SpeciesIcon category={b.species_category} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-[15px] font-semibold">{b.code}</p>
              {b.status === 'closed' && <Badge>Clôturé</Badge>}
            </div>
            <p className="truncate text-[13px] text-muted">{b.name || b.species_name}</p>
          </div>
          {b.status === 'active' && (
            <Badge tone={stale ? 'warning' : 'success'} dot>
              {stale ? 'À saisir' : 'À jour'}
            </Badge>
          )}
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3 text-[13px]">
          <div>
            <p className="text-subtle">Effectif</p>
            <p className="mt-0.5 font-semibold tabular">{num(b.current_count)}</p>
          </div>
          <div>
            <p className="text-subtle">Âge</p>
            <p className="mt-0.5 font-semibold tabular">{num(b.age_days)} j</p>
          </div>
          <div>
            <p className="text-subtle">Pertes</p>
            <p className={cn('mt-0.5 font-semibold tabular', mortality > 5 && 'text-danger')}>{pct(mortality, 1)}</p>
          </div>
        </div>
        <Progress className="mt-4" value={survival} tone={mortality > 5 ? 'warning' : 'primary'} />
        <div className="mt-4 flex items-center justify-between text-xs text-subtle">
          <span className="flex items-center gap-1.5 truncate">
            <CalendarDays className="size-3.5" /> Entrée le {date(b.start_date)}
          </span>
          <span className="truncate">{b.building_name ?? b.species_name}</span>
        </div>
        {b.status === 'active' && (
          <p className="mt-1 text-xs text-subtle">Dernière saisie : {daysAgo(b.last_log_date)}</p>
        )}
      </Card>
    </Link>
  )
}

export default function BatchesPage() {
  const { can, full } = useFarm()
  const assistant = useAssistant()
  const [status, setStatus] = useState<'active' | 'closed' | 'all'>('active')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const { data = [], isLoading } = useBatches()
  useCreateParam(useCallback(() => setOpen(true), []))

  const counts = useMemo(
    () => ({ active: data.filter((b) => b.status === 'active').length, closed: data.filter((b) => b.status === 'closed').length }),
    [data],
  )
  const categories = [...new Set(data.map((b) => b.species_category))]
  const filtered = data.filter(
    (b) =>
      (status === 'all' || b.status === status) &&
      (!category || b.species_category === category) &&
      (!search || `${b.code} ${b.name} ${b.breed} ${b.species_name}`.toLowerCase().includes(search.toLowerCase())),
  )

  return (
    <>
      <PageHeader
        title="Lots & troupeaux"
        description="Chaque lot suit un groupe d’animaux de son entrée à sa sortie."
        actions={
          can('manager') && full && (
            <>
              <Button variant="secondary" onClick={assistant.open}><Sparkles /> Assistant IA</Button>
              <Button onClick={() => setOpen(true)}><Plus /> Nouveau lot</Button>
            </>
          )
        }
      />
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'active', label: 'En cours', count: counts.active },
            { value: 'closed', label: 'Clôturés', count: counts.closed },
            { value: 'all', label: 'Tous', count: data.length },
          ]}
        />
        <div className="flex flex-1 gap-3 lg:justify-end">
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-44">
            <option value="">Toutes espèces</option>
            {categories.map((c) => <option key={c} value={c}>{SPECIES_META[c as SpeciesCategory].label}</option>)}
          </Select>
          <div className="relative flex-1 lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input placeholder="Rechercher un lot…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}</div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title={data.length ? 'Aucun lot ne correspond' : 'Aucun lot pour le moment'}
            description={data.length ? 'Modifiez les filtres de recherche.' : 'Créez votre premier lot pour commencer le suivi.'}
            action={!data.length && can('manager') && full && <Button onClick={() => setOpen(true)}><Plus /> Créer un lot</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((b) => <BatchCard key={b.id} b={b} />)}</div>
      )}
      <BatchForm open={open} onOpenChange={setOpen} />
    </>
  )
}
