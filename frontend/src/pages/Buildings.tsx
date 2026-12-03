import { Building2, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useCreateParam } from '@/hooks/theme'
import { BuildingForm } from '@/components/forms/BuildingForm'
import { useAssistant } from '@/components/assistant'
import { PageHeader } from '@/components/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { EmptyState, Progress, Skeleton } from '@/components/ui/feedback'
import { useFarm } from '@/context/farm'
import { useBuildings, useRemove } from '@/hooks/api'
import { num, pct } from '@/lib/format'
import type { Building } from '@/lib/types'

export default function BuildingsPage() {
  const { can, full } = useFarm()
  const assistant = useAssistant()
  const { data = [], isLoading } = useBuildings()
  const [edit, setEdit] = useState<Building | undefined>()
  const [open, setOpen] = useState(false)
  useCreateParam(useCallback(() => { setEdit(undefined); setOpen(true) }, []))
  const remove = useRemove('buildings', { success: 'Bâtiment supprimé' })

  const capacity = data.filter((b) => b.is_active).reduce((s, b) => s + b.capacity, 0)
  const occupancy = data.reduce((s, b) => s + b.occupancy, 0)

  return (
    <>
      <PageHeader
        title="Bâtiments & unités"
        description={data.length ? `${data.length} unité(s) · ${num(occupancy)} têtes pour ${num(capacity)} places (${pct((occupancy / (capacity || 1)) * 100, 0)})` : 'Poulaillers, porcheries, étables, bassins…'}
        actions={
          (can('manager') && full) && (
            <>
              <Button variant="secondary" onClick={assistant.open}><Sparkles /> Assistant IA</Button>
              <Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Nouveau bâtiment</Button>
            </>
          )
        }
      />
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-2xl" />)}</div>
      ) : data.length === 0 ? (
        <Card><EmptyState icon={Building2} title="Aucun bâtiment" description="Déclarez vos unités d’élevage pour suivre leur occupation." action={(can('manager') && full) && <Button onClick={() => setOpen(true)}><Plus /> Ajouter</Button>} /></Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((b) => {
            const rate = (b.occupancy / b.capacity) * 100
            return (
              <Card key={b.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary"><Building2 className="size-5" /></span>
                    <div>
                      <p className="font-semibold">{b.name}</p>
                      <p className="text-[13px] text-muted">{b.kind_label}{b.code && ` · ${b.code}`}</p>
                    </div>
                  </div>
                  {!b.is_active && <Badge>Hors service</Badge>}
                  {b.is_active && rate > 100 && <Badge tone="danger">Surpeuplé</Badge>}
                </div>
                <div className="mt-5 flex items-end justify-between">
                  <div>
                    <p className="text-[13px] text-muted">Occupation</p>
                    <p className="mt-0.5 text-xl font-semibold tabular">{num(b.occupancy)} <span className="text-sm font-normal text-subtle">/ {num(b.capacity)}</span></p>
                  </div>
                  <p className="text-sm font-semibold tabular text-muted">{pct(rate, 0)}</p>
                </div>
                <Progress className="mt-2.5" value={rate} tone={rate > 100 ? 'danger' : rate > 90 ? 'warning' : 'primary'} />
                <div className="mt-4 flex items-center justify-between text-xs text-subtle">
                  <span>{b.active_batches} lot(s) en cours{b.area_m2 && ` · ${num(b.area_m2)} m²`}</span>
                  {(can('manager') && full) && (
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(b); setOpen(true) }}><Pencil /></Button>
                      <Confirm
                        title={`Supprimer ${b.name} ?`}
                        description="Impossible si des lots y sont rattachés."
                        onConfirm={() => remove.mutateAsync(b.id)}
                        trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Supprimer" onClick={o}><Trash2 /></Button>}
                      />
                    </div>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
      <BuildingForm open={open} onOpenChange={setOpen} building={edit} />
    </>
  )
}
