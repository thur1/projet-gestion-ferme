import { useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { SpeciesIcon } from '@/components/species'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { useFarm } from '@/context/farm'
import { useBatches, useSave } from '@/hooks/api'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { currencySymbol, isoToday, money, num } from '@/lib/format'
import type { Employee } from '@/lib/types'
import { clean, handleApiError } from './util'

export function EmployeeForm({ open, onOpenChange, employee }: { open: boolean; onOpenChange: (o: boolean) => void; employee?: Employee }) {
  const { farmId, currency } = useFarm()
  const { data: batches = [] } = useBatches({ status: 'active' })
  const save = useSave<Record<string, unknown>>('employees', { id: employee?.id, success: employee ? 'Fiche mise à jour' : 'Salarié ajouté' })
  const [lots, setLots] = useState<string[]>(employee?.batches ?? [])
  const { register, handleSubmit, watch, setError, formState: { errors, isSubmitting } } = useForm({
    values: employee
      ? { first_name: employee.first_name, last_name: employee.last_name, position: employee.position, phone: employee.phone, pay_basis: employee.pay_basis, pay_rate: employee.pay_rate, start_date: employee.start_date ?? '', end_date: employee.end_date ?? '', is_active: employee.is_active, notes: employee.notes }
      : { first_name: '', last_name: '', position: '', phone: '', pay_basis: 'monthly' as Employee['pay_basis'], pay_rate: '', start_date: '', end_date: '', is_active: true, notes: '' },
  })
  const basis = watch('pay_basis')
  const toggle = (id: string) => setLots((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))

  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(clean({ ...v, farm: farmId, batches: lots, is_active: !v.end_date || v.end_date >= isoToday() }, ['start_date', 'end_date']))
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['first_name', 'last_name', 'position', 'phone', 'pay_basis', 'pay_rate', 'start_date'])
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => { if (o) setLots(employee?.batches ?? []); onOpenChange(o) }}
      title={employee ? `Modifier ${employee.full_name}` : 'Nouveau salarié'}
      description="Sa paye peut être répartie entre les lots qu’il suit, pour un coût de revient complet."
      size="lg"
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button><Button onClick={submit} loading={isSubmitting}>Enregistrer</Button></>}
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Prénom" error={errors.first_name?.message} required><Input {...register('first_name', { required: 'Requis' })} /></Field>
        <Field label="Nom"><Input {...register('last_name')} /></Field>
        <Field label="Poste"><Input placeholder="Ouvrier avicole, vacher…" {...register('position')} /></Field>
        <Field label="Téléphone"><Input type="tel" {...register('phone')} /></Field>
        <Field label="Mode de paye">
          <Select {...register('pay_basis')}>
            <option value="monthly">Salaire mensuel</option>
            <option value="daily">Paye à la journée</option>
          </Select>
        </Field>
        <Field label={`${basis === 'daily' ? 'Montant par jour' : 'Salaire mensuel'} (${currencySymbol(currency)})`} error={errors.pay_rate?.message} required>
          <Input type="number" min={0} step="0.01" inputMode="decimal" {...register('pay_rate', { required: 'Requis' })} />
        </Field>
        <Field label="Date d’embauche"><Input type="date" {...register('start_date')} /></Field>
        <Field label="Date de départ" hint="Arrête l’imputation de son salaire aux lots">
          <Input type="date" {...register('end_date')} />
        </Field>
        <div className="sm:col-span-2">
          <p className="text-[13px] font-medium">Lots suivis</p>
          <p className="mb-2 text-xs text-muted">
            Son salaire est imputé automatiquement à ces lots, réparti à parts égales chaque jour où ils sont en cours. Sans lot, il reste
            une charge de la ferme.
          </p>
          {batches.length === 0 ? (
            <p className="text-xs text-subtle">Aucun lot en cours.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {batches.map((b) => (
                <button
                  type="button"
                  key={b.id}
                  onClick={() => toggle(b.id)}
                  className={cn('flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[13px] transition', lots.includes(b.id) ? 'border-primary bg-primary-soft text-primary' : 'border-border hover:bg-surface-2')}
                >
                  <SpeciesIcon category={b.species_category} size="sm" className="size-5 rounded-md [&_svg]:size-3" />
                  {b.code}
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} {...register('notes')} /></Field>
      </form>
    </Dialog>
  )
}

export function PayDialog({ open, onOpenChange, employee }: { open: boolean; onOpenChange: (o: boolean) => void; employee: Employee }) {
  const { currency } = useFarm()
  const qc = useQueryClient()
  const daily = employee.pay_basis === 'daily'
  const [day, setDay] = useState(isoToday())
  const [period, setPeriod] = useState(() => format(new Date(), 'MMMM yyyy', { locale: fr }))
  const [days, setDays] = useState('')
  const [amount, setAmount] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const computed = amount ? Number(amount) : daily ? Number(employee.pay_rate) * Number(days || 0) : Number(employee.pay_rate)
  const lots = employee.batch_codes

  const pay = useMutation<unknown[], ApiError, Record<string, unknown>>({
    mutationFn: (body) => api.post(`employees/${employee.id}/pay/`, body),
    onSuccess: () => {
      qc.invalidateQueries()
      toast.success(`Paye enregistrée · ${money(computed, currency)}`, {
        description: 'Enregistrée en trésorerie (Finances).',
      })
      onOpenChange(false)
    },
    onError: (e) => {
      setErrors(e.fieldErrors)
      toast.error(e.message)
    },
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Payer ${employee.full_name}`}
      description={`${employee.pay_basis_label} : ${money(employee.pay_rate, currency)}${daily ? ' par jour' : ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button
            loading={pay.isPending}
            disabled={computed <= 0}
            onClick={() => pay.mutate({ date: day, period, days: days || null, amount: amount || null })}
          >
            Enregistrer {money(computed, currency)}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Période" hint="Ex. novembre 2026, semaine 48">
          <Input value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <Field label="Date du paiement"><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        {daily && (
          <Field label="Jours travaillés" error={errors.days}>
            <Input type="number" min={0} step="0.5" value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        )}
        <Field label={`Montant (${currencySymbol(currency)})`} hint="Laisser vide pour le montant prévu (prime, avance : saisir le total)" error={errors.amount}>
          <Input type="number" min={0} step="0.01" placeholder={String(daily ? '' : employee.pay_rate)} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <p className="rounded-xl bg-info-soft px-3.5 py-2.5 text-[13px] text-info sm:col-span-2">
          Ce paiement est enregistré en <strong>trésorerie</strong>. Le coût de {employee.first_name} est déjà imputé
          automatiquement {lots.length ? `aux lots ${lots.join(', ')}` : 'aux charges de la ferme (aucun lot suivi)'}, jour par jour : il
          n’est pas compté deux fois.
        </p>
        {daily && Number(days) > 0 && !amount && (
          <p className="text-xs text-subtle sm:col-span-2">{num(days)} j × {money(employee.pay_rate, currency)} = {money(computed, currency)}</p>
        )}
      </div>
    </Dialog>
  )
}
