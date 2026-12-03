import { Baby, CalendarHeart, HeartHandshake, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { ReproForm } from '@/components/forms/ReproForm'
import { Kpi } from '@/components/kpi'
import { PageHeader } from '@/components/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { EmptyState, Skeleton } from '@/components/ui/feedback'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useFarm } from '@/context/farm'
import { useRemove, useReproEvents } from '@/hooks/api'
import { date, isoToday, num, relative } from '@/lib/format'
import type { ReproductionEvent } from '@/lib/types'

export default function ReproductionPage() {
  const { can } = useFarm()
  const { data = [], isLoading } = useReproEvents()
  const [edit, setEdit] = useState<ReproductionEvent | undefined>()
  const [open, setOpen] = useState(false)
  const remove = useRemove('reproduction-events')

  const today = isoToday()
  const upcoming = data.filter((e) => e.expected_date && e.expected_date >= isoToday(-3)).sort((a, b) => a.expected_date!.localeCompare(b.expected_date!))
  const births = data.filter((e) => e.kind === 'birth')
  const bornAlive = births.reduce((s, e) => s + e.born_alive, 0)
  const stillborn = births.reduce((s, e) => s + e.stillborn, 0)
  const services = data.filter((e) => e.kind === 'insemination' || e.kind === 'mating').length
  const checks = data.filter((e) => e.kind === 'pregnancy_check')
  const positive = checks.filter((e) => e.result === 'positive').length

  return (
    <>
      <PageHeader
        title="Reproduction"
        description="Chaleurs, inséminations, diagnostics, mises bas et sevrages."
        actions={can('worker') && <Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Événement</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Mises bas attendues" icon={CalendarHeart} value={upcoming.length} hint="Prochaines échéances" loading={isLoading} />
        <Kpi label="Saillies / IA" icon={HeartHandshake} value={services} hint={checks.length ? `${Math.round((positive / checks.length) * 100)} % de diagnostics positifs` : undefined} loading={isLoading} />
        <Kpi label="Nés vivants" icon={Baby} value={num(bornAlive)} hint={births.length ? `${num(bornAlive / births.length, 1)} par mise bas` : undefined} loading={isLoading} />
        <Kpi label="Mortinatalité" icon={Baby} value={bornAlive + stillborn ? `${num((stillborn / (bornAlive + stillborn)) * 100, 1)} %` : '—'} goodWhen="down" loading={isLoading} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="h-fit">
          <CardHeader title="Calendrier des mises bas" description="Calculé d’après la durée de gestation" />
          <ul className="p-3">
            {upcoming.length === 0 && <p className="px-3 py-8 text-center text-sm text-muted">Aucune mise bas prévue.</p>}
            {upcoming.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2">
                <div>
                  <p className="text-[13.5px] font-medium">{e.female_id || e.batch_code}</p>
                  <p className="text-xs text-muted">{e.batch_code} · {e.kind_label.toLowerCase()} du {date(e.date, 'd MMM')}</p>
                </div>
                <Badge tone={e.expected_date! <= isoToday(7) ? 'warning' : 'info'}>{date(e.expected_date, 'd MMM')} · {e.expected_date! < today ? 'dépassée' : relative(e.expected_date)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader title="Historique" description={`${data.length} événement(s)`} />
          <div className="mt-3">
            {isLoading ? <div className="p-5"><Skeleton className="h-60" /></div> : data.length === 0 ? (
              <EmptyState icon={Baby} title="Aucun événement" description="Les lots reproducteurs et laitiers apparaissent ici." />
            ) : (
              <Table>
                <thead><tr><Th>Date</Th><Th>Lot</Th><Th>Événement</Th><Th>Femelle</Th><Th>Détail</Th><Th /></tr></thead>
                <tbody>
                  {data.map((e) => (
                    <Tr key={e.id}>
                      <Td>{date(e.date)}</Td>
                      <Td>{e.batch_code}</Td>
                      <Td className="font-medium">{e.kind_label}</Td>
                      <Td>{e.female_id || '—'}</Td>
                      <Td className="text-muted">
                        {e.kind === 'birth' ? `${e.born_alive} vivants · ${e.stillborn} mort-nés`
                          : e.kind === 'weaning' ? `${e.weaned} sevrés`
                          : e.kind === 'pregnancy_check' ? <Badge tone={e.result === 'positive' ? 'success' : e.result === 'negative' ? 'danger' : 'neutral'}>{e.result_label || '—'}</Badge>
                          : e.expected_date ? `Prévue le ${date(e.expected_date)}` : e.male_id || '—'}
                      </Td>
                      <Td align="right">
                        {can('worker') && (
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(e); setOpen(true) }}><Pencil /></Button>
                            {can('manager') && <Confirm title="Supprimer cet événement ?" onConfirm={() => remove.mutateAsync(e.id)} trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Supprimer" onClick={o}><Trash2 /></Button>} />}
                          </div>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
        </Card>
      </div>
      <ReproForm open={open} onOpenChange={setOpen} event={edit} />
    </>
  )
}
