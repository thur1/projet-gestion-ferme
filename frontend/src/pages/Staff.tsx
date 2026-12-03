import { Banknote, Pencil, Phone, Plus, Users, Wallet } from 'lucide-react'
import { useState } from 'react'
import { EmployeeForm, PayDialog } from '@/components/forms/StaffForms'
import { Kpi } from '@/components/kpi'
import { PageHeader } from '@/components/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, Skeleton } from '@/components/ui/feedback'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useFarm } from '@/context/farm'
import { useEmployees } from '@/hooks/api'
import { date, money, moneyShort } from '@/lib/format'
import type { Employee } from '@/lib/types'

export default function StaffPage() {
  const { can, currency } = useFarm()
  const [status, setStatus] = useState<'active' | 'all'>('active')
  const { data = [], isLoading } = useEmployees()
  const [edit, setEdit] = useState<Employee | undefined>()
  const [open, setOpen] = useState(false)
  const [paying, setPaying] = useState<Employee | null>(null)

  if (!can('manager')) {
    return <Card><EmptyState icon={Users} title="Réservé aux gestionnaires" description="Les informations sur le personnel et les salaires sont confidentielles." /></Card>
  }

  const active = data.filter((e) => e.is_active)
  const monthly = active.reduce((s, e) => s + (e.pay_basis === 'monthly' ? Number(e.pay_rate) : Number(e.pay_rate) * 26), 0)
  const rows = status === 'active' ? active : data

  return (
    <>
      <PageHeader
        title="Personnel"
        description="Salariés de la ferme, lots qu’ils suivent et paye imputée aux coûts des lots."
        actions={<Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Nouveau salarié</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <Kpi label="Salariés en poste" icon={Users} value={active.length} loading={isLoading} />
        <Kpi label="Masse salariale mensuelle" icon={Wallet} value={moneyShort(monthly, currency)} hint="Journaliers comptés sur 26 jours" loading={isLoading} />
        <Kpi label="Payes versées (total)" icon={Banknote} value={moneyShort(data.reduce((s, e) => s + Number(e.total_paid ?? 0), 0), currency)} loading={isLoading} className="col-span-2 xl:col-span-1" />
      </div>
      <Card className="overflow-hidden">
        <div className="border-b border-border p-4">
          <Segmented value={status} onChange={setStatus} options={[{ value: 'active', label: 'En poste', count: active.length }, { value: 'all', label: 'Tous', count: data.length }]} />
        </div>
        {isLoading ? <div className="p-5"><Skeleton className="h-40" /></div> : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Aucun salarié"
            description="Ajoutez vos employés : leur paye sera répartie sur les lots qu’ils suivent pour calculer le vrai coût de revient."
            action={<Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Ajouter un salarié</Button>}
          />
        ) : (
          <Table>
            <thead><tr><Th>Salarié</Th><Th>Lots suivis</Th><Th align="right">Paye</Th><Th>Dernier paiement</Th><Th align="right">Total versé</Th><Th /></tr></thead>
            <tbody>
              {rows.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <p className="flex items-center gap-2 font-semibold">{e.full_name} {!e.is_active && <Badge>Parti</Badge>}</p>
                    <p className="text-xs text-muted">{[e.position, e.phone && <span key="p" className="inline-flex items-center gap-1"><Phone className="size-3" />{e.phone}</span>].filter(Boolean).map((x, i) => <span key={i}>{i > 0 && ' · '}{x}</span>)}</p>
                  </Td>
                  <Td>{e.batch_codes.length ? <div className="flex flex-wrap gap-1">{e.batch_codes.map((c) => <Badge key={c} tone="primary">{c}</Badge>)}</div> : <span className="text-subtle">Ferme (aucun lot)</span>}</Td>
                  <Td align="right">{money(e.pay_rate, currency)}<span className="text-xs text-subtle">{e.pay_basis === 'daily' ? ' / jour' : ' / mois'}</span></Td>
                  <Td className="text-muted">{e.last_paid ? date(e.last_paid) : 'Jamais'}</Td>
                  <Td align="right" className="font-medium">{money(e.total_paid ?? 0, currency)}</Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      {e.is_active && <Button size="sm" variant="soft" onClick={() => setPaying(e)}><Banknote /> Payer</Button>}
                      <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(e); setOpen(true) }}><Pencil /></Button>
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <EmployeeForm key={edit?.id ?? 'new'} open={open} onOpenChange={setOpen} employee={edit} />
      {paying && <PayDialog key={paying.id} open={!!paying} onOpenChange={(o) => !o && setPaying(null)} employee={paying} />}
    </>
  )
}
