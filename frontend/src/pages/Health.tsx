import { CalendarClock, Download, ShieldAlert, Stethoscope, Pencil, Plus, Syringe, Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useCreateParam } from '@/hooks/theme'
import { toast } from 'sonner'
import { HealthForm } from '@/components/forms/HealthForm'
import { Kpi } from '@/components/kpi'
import { PageHeader } from '@/components/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { EmptyState, Skeleton } from '@/components/ui/feedback'
import { Input, Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useFarm } from '@/context/farm'
import { useHealthEvents, useRemove } from '@/hooks/api'
import { download } from '@/lib/api'
import { cn } from '@/lib/cn'
import { date, isoToday } from '@/lib/format'
import { HEALTH_KINDS } from '@/lib/labels'
import type { HealthEvent } from '@/lib/types'

export default function HealthPage() {
  const { can, farmId, farm } = useFarm()
  const [status, setStatus] = useState<'all' | 'planned' | 'done'>('all')
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<HealthEvent | undefined>()
  const [open, setOpen] = useState(false)
  const { data = [], isLoading } = useHealthEvents()
  useCreateParam(useCallback(() => { setEdit(undefined); setOpen(true) }, []))
  const remove = useRemove('health-events', { invalidate: ['stock-items'], success: 'Événement supprimé' })

  const today = isoToday()
  const planned = data.filter((e) => e.status === 'planned')
  const overdue = planned.filter((e) => e.date < today)
  const withdrawal = data.filter((e) => e.withdrawal_end && e.withdrawal_end >= today)
  const vaccinations = data.filter((e) => e.kind === 'vaccination' && e.status === 'done' && e.date >= isoToday(-90))

  const rows = data.filter(
    (e) =>
      (status === 'all' || e.status === status) &&
      (!kind || e.kind === kind) &&
      (!search || `${e.title} ${e.product} ${e.batch_code} ${e.veterinarian}`.toLowerCase().includes(search.toLowerCase())),
  )

  return (
    <>
      <PageHeader
        title="Santé & registre sanitaire"
        description="Vaccinations, traitements, maladies et visites — traçabilité complète."
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => download('exports/registre-sanitaire.csv', { farm: farmId }, `registre-sanitaire-${farm?.code || 'ferme'}.csv`).catch((e) => toast.error(e.message))}
            >
              <Download /> Exporter le registre
            </Button>
            {can('worker') && <Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Événement</Button>}
          </>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Interventions planifiées" icon={CalendarClock} value={planned.length} hint={overdue.length ? <span className="font-medium text-danger">{overdue.length} en retard</span> : 'Aucun retard'} loading={isLoading} />
        <Kpi label="Délais d’attente actifs" icon={ShieldAlert} value={withdrawal.length} hint="Ventes à bloquer" loading={isLoading} />
        <Kpi label="Vaccinations (90 j)" icon={Syringe} value={vaccinations.length} loading={isLoading} />
        <Kpi label="Événements enregistrés" icon={Stethoscope} value={data.length} loading={isLoading} />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
          <Segmented value={status} onChange={setStatus} options={[{ value: 'all', label: 'Tous' }, { value: 'planned', label: 'Planifiés', count: planned.length }, { value: 'done', label: 'Réalisés' }]} />
          <div className="flex flex-1 gap-3 lg:justify-end">
            <Select value={kind} onChange={(e) => setKind(e.target.value)} className="w-48">
              <option value="">Tous les types</option>
              {HEALTH_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </Select>
            <Input placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} className="lg:max-w-xs" />
          </div>
        </div>
        {isLoading ? <div className="p-5"><Skeleton className="h-60" /></div> : rows.length === 0 ? (
          <EmptyState icon={Stethoscope} title="Aucun événement" description="Enregistrez vaccinations, traitements et observations." />
        ) : (
          <Table>
            <thead>
              <tr><Th>Date</Th><Th>Type</Th><Th>Intitulé</Th><Th>Lot</Th><Th>Produit · posologie</Th><Th>Délai d’attente</Th><Th>Statut</Th><Th /></tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const late = e.status === 'planned' && e.date < today
                return (
                  <Tr key={e.id}>
                    <Td className={cn('font-medium', late && 'text-danger')}>{date(e.date)}</Td>
                    <Td>{e.kind_label}</Td>
                    <Td>
                      <p className="font-medium">{e.title}</p>
                      {e.veterinarian && <p className="text-xs text-muted">{e.veterinarian}</p>}
                    </Td>
                    <Td>{e.batch_code ?? <span className="text-muted">Ferme</span>}</Td>
                    <Td className="max-w-[260px] truncate text-muted">{[e.product, e.dose].filter(Boolean).join(' · ') || '—'}</Td>
                    <Td>
                      {e.withdrawal_end ? (
                        <Badge tone={e.withdrawal_end >= today ? 'warning' : 'neutral'}>{e.withdrawal_end >= today ? 'jusqu’au ' : 'terminé '}{date(e.withdrawal_end, 'd MMM')}</Badge>
                      ) : '—'}
                    </Td>
                    <Td><Badge tone={late ? 'danger' : e.status === 'done' ? 'success' : e.status === 'planned' ? 'info' : 'neutral'} dot>{late ? 'En retard' : e.status_label}</Badge></Td>
                    <Td align="right">
                      {can('worker') && (
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(e); setOpen(true) }}><Pencil /></Button>
                          {can('manager') && (
                            <Confirm title="Supprimer cet événement ?" onConfirm={() => remove.mutateAsync(e.id)} trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Supprimer" onClick={o}><Trash2 /></Button>} />
                          )}
                        </div>
                      )}
                    </Td>
                  </Tr>
                )
              })}
            </tbody>
          </Table>
        )}
      </Card>
      <HealthForm open={open} onOpenChange={setOpen} event={edit} />
    </>
  )
}
