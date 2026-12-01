import { CircleCheck, ClipboardPen, CloudUpload } from 'lucide-react'
import { usePendingWrites } from '@/components/offline-sync'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { DailyLogFields } from '@/components/forms/DailyLogForm'
import { PageHeader } from '@/components/page'
import { SpeciesIcon } from '@/components/species'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState, Skeleton } from '@/components/ui/feedback'
import { Input } from '@/components/ui/input'
import { useFarm } from '@/context/farm'
import { useBatches, useDailyLogs } from '@/hooks/api'
import { cn } from '@/lib/cn'
import { date, isoToday, num } from '@/lib/format'

export default function QuickEntryPage() {
  const { can } = useFarm()
  const [params, setParams] = useSearchParams()
  const [day, setDay] = useState(isoToday())
  const { data: batches = [], isLoading } = useBatches({ status: 'active' })
  const { data: dayLogs = [] } = useDailyLogs({ date: day })
  const { data: recent = [] } = useDailyLogs({ date__gte: isoToday(-7) })

  const pending = usePendingWrites()
  const queued = useMemo(
    () => new Set(pending.filter((p) => p.path === 'daily-logs/' && p.body.date === day).map((p) => p.ref)),
    [pending, day],
  )
  const done = useMemo(() => new Set([...dayLogs.map((l) => l.batch), ...queued]), [dayLogs, queued])
  const selectedId = params.get('lot') ?? ''
  const selected = batches.find((b) => b.id === selectedId)

  useEffect(() => {
    if (!selectedId && batches.length) {
      const next = batches.find((b) => !done.has(b.id)) ?? batches[0]
      setParams({ lot: next.id }, { replace: true })
    }
  }, [batches, done, selectedId, setParams])

  const previous = recent.filter((l) => l.batch === selectedId && l.date < day).sort((a, b) => b.date.localeCompare(a.date))[0]
  const existing = dayLogs.find((l) => l.batch === selectedId)

  const goNext = () => {
    const next = batches.find((b) => b.id !== selectedId && !done.has(b.id))
    if (next) setParams({ lot: next.id })
  }

  if (!can('worker')) {
    return <Card><EmptyState icon={ClipboardPen} title="Accès en lecture seule" description="Votre rôle ne permet pas la saisie." /></Card>
  }

  return (
    <>
      <PageHeader
        title="Saisie du jour"
        description="Relevé rapide par lot : pertes, alimentation, production, pesées."
        actions={<Input type="date" value={day} max={isoToday()} onChange={(e) => setDay(e.target.value)} className="w-44" />}
      />
      <div className="grid gap-4 lg:grid-cols-[320px_1fr] [&>*]:min-w-0">
        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader title="Lots actifs" description={`${done.size}/${batches.length} saisis le ${date(day, 'd MMM')}`} />
          <div className="mx-5 mt-2 h-1.5 overflow-hidden rounded-full bg-fg/[0.07]">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${batches.length ? (done.size / batches.length) * 100 : 0}%` }} />
          </div>
          <ul className="scrollbar-thin flex gap-2 overflow-x-auto p-3 lg:block lg:max-h-[60vh] lg:space-y-1 lg:overflow-y-auto">
            {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-48 shrink-0 lg:w-auto" />)}
            {batches.map((b) => (
              <li key={b.id} className="shrink-0">
                <button
                  onClick={() => setParams({ lot: b.id })}
                  className={cn(
                    'flex w-56 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition lg:w-full',
                    b.id === selectedId ? 'bg-primary-soft ring-1 ring-primary/30' : 'hover:bg-surface-2',
                  )}
                >
                  <SpeciesIcon category={b.species_category} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold">{b.code}</span>
                    <span className="block truncate text-xs text-muted">{num(b.current_count)} têtes · {b.building_name ?? b.species_name}</span>
                  </span>
                  {queued.has(b.id) ? (
                    <span title="En attente de synchronisation"><CloudUpload className="size-[18px] text-info" /></span>
                  ) : (
                    done.has(b.id) && <CircleCheck className="size-[18px] text-success" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          {selected ? (
            <>
              <div className="flex items-center gap-3 border-b border-border px-5 py-4">
                <SpeciesIcon category={selected.species_category} />
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold tracking-tight">{selected.code} <span className="font-normal text-muted">· {selected.species_name}</span></h2>
                  <p className="text-[13px] text-muted">
                    {existing ? 'Saisie existante — vous la modifiez.' : `Âge ${num(selected.age_days)} jours · ${selected.building_name ?? 'sans bâtiment'}`}
                  </p>
                </div>
              </div>
              <div className="p-5">
                <DailyLogFields
                  key={`${selected.id}-${day}-${existing?.id ?? 'new'}`}
                  batch={selected}
                  log={existing}
                  previous={previous}
                  date={day}
                  hideDate
                  stickySubmit
                  submitLabel={existing ? 'Mettre à jour' : 'Enregistrer et passer au suivant'}
                  onSaved={() => !existing && goNext()}
                />
              </div>
            </>
          ) : (
            <EmptyState icon={ClipboardPen} title="Aucun lot actif" description="Créez un lot pour commencer les saisies." />
          )}
        </Card>
      </div>
    </>
  )
}
