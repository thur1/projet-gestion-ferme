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
import { Segmented } from '@/components/ui/segmented'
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
      ? { first_name: employee.first_name, last_name: employee.last_name, position: employee.position, phone: employee.phone, pay_basis: employee.pay_basis, pay_rate: employee.pay_rate, start_date: employee.start_date ?? '', is_active: employee.is_active, notes: employee.notes }
      : { first_name: '', last_name: '', position: '', phone: '', pay_basis: 'monthly' as Employee['pay_basis'], pay_rate: '', start_date: '', is_active: true, notes: '' },
  })
  const basis = watch('pay_basis')
  const toggle = (id: string) => setLots((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))

  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(clean({ ...v, farm: farmId, batches: lots }, ['start_date']))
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
        {employee && (
          <label className="flex items-center gap-2 self-end pb-2.5 text-sm">
            <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" {...register('is_active')} /> En poste
          </label>
        )}
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-[13px] font-medium">Lots suivis</p>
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
  const [allocation, setAllocation] = useState<'batches' | 'farm'>(employee.batches.length ? 'batches' : 'farm')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const computed = amount ? Number(amount) : daily ? Number(employee.pay_rate) * Number(days || 0) : Number(employee.pay_rate)
  const lots = employee.batch_codes

  const pay = useMutation<unknown[], ApiError, Record<string, unknown>>({
    mutationFn: (body) => api.post(`employees/${employee.id}/pay/`, body),
    onSuccess: () => {
      qc.invalidateQueries()
      toast.success(`Paye enregistrée · ${money(computed, currency)}`, {
        description: allocation === 'batches' ? `Répartie sur ${lots.join(', ')}` : 'Imputée aux charges de la ferme',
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
            onClick={() => pay.mutate({ date: day, period, days: days || null, amount: amount || null, allocation })}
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
        <div className="space-y-2 sm:col-span-2">
          <p className="text-[13px] font-medium">Imputation du coût</p>
          <Segmented
            value={allocation}
            onChange={setAllocation}
            options={[{ value: 'batches', label: 'Répartir sur ses lots' }, { value: 'farm', label: 'Charges de la ferme' }]}
          />
          <p className="text-xs text-muted">
            {allocation === 'batches'
              ? lots.length
                ? `${money(computed / lots.length, currency)} imputés à chacun des lots : ${lots.join(', ')}.`
                : 'Ce salarié ne suit aucun lot : rattachez-lui des lots dans sa fiche.'
              : 'Le coût compte dans le résultat de la ferme, sans être imputé à un lot.'}
          </p>
          {errors.allocation && <p className="text-xs font-medium text-danger">{errors.allocation}</p>}
        </div>
        {daily && Number(days) > 0 && !amount && (
          <p className="text-xs text-subtle sm:col-span-2">{num(days)} j × {money(employee.pay_rate, currency)} = {money(computed, currency)}</p>
        )}
      </div>
    </Dialog>
  )
}
