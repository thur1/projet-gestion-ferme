import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useFarm } from '@/context/farm'
import { useBatches, useSave, useStockItems } from '@/hooks/api'
import { currencySymbol, isoToday, num } from '@/lib/format'
import { HEALTH_KINDS } from '@/lib/labels'
import type { HealthEvent } from '@/lib/types'
import { clean, handleApiError } from './util'

interface Values {
  status: 'planned' | 'done' | 'cancelled'
  kind: string
  date: string
  batch: string
  title: string
  product: string
  dose: string
  animals_count: string
  veterinarian: string
  withdrawal_days: number
  next_due_date: string
  stock_item: string
  stock_quantity: string
  cost: string
  notes: string
}
const FIELDS = ['status', 'kind', 'date', 'batch', 'title', 'product', 'dose', 'animals_count', 'veterinarian', 'withdrawal_days', 'next_due_date', 'stock_item', 'stock_quantity', 'cost', 'notes']

export function HealthForm({ open, onOpenChange, event, batchId }: { open: boolean; onOpenChange: (o: boolean) => void; event?: HealthEvent; batchId?: string }) {
  const { farmId, full, currency } = useFarm()
  const { data: batches = [] } = useBatches({ status: 'active' })
  const { data: items = [] } = useStockItems({ is_active: true })
  const products = items.filter((i) => ['medicine', 'vaccine', 'supplement', 'hygiene'].includes(i.category))
  const save = useSave<Record<string, unknown>>('health-events', { id: event?.id, invalidate: ['stock-items', 'stock-movements', 'transactions'], success: event ? 'Événement mis à jour' : 'Événement enregistré' })

  const { register, handleSubmit, watch, setValue, setError, formState: { errors, isSubmitting } } = useForm<Values>({
    values: event
      ? {
          status: event.status, kind: event.kind, date: event.date, batch: event.batch ?? '', title: event.title, product: event.product,
          dose: event.dose, animals_count: event.animals_count?.toString() ?? '', veterinarian: event.veterinarian,
          withdrawal_days: event.withdrawal_days, next_due_date: event.next_due_date ?? '', stock_item: event.stock_item ?? '',
          stock_quantity: event.stock_quantity ?? '', cost: event.cost ?? '', notes: event.notes,
        }
      : {
          status: 'done', kind: 'vaccination', date: isoToday(), batch: batchId ?? '', title: '', product: '', dose: '', animals_count: '',
          veterinarian: '', withdrawal_days: 0, next_due_date: '', stock_item: '', stock_quantity: '', cost: '', notes: '',
        },
  })
  const status = watch('status')
  const stockItem = watch('stock_item')
  const selected = products.find((p) => p.id === stockItem)

  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(clean({ ...v, farm: farmId }, ['batch', 'animals_count', 'next_due_date', 'stock_item', 'stock_quantity', 'cost']))
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, FIELDS)
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={event ? 'Modifier l’événement sanitaire' : 'Nouvel événement sanitaire'}
      description="Toutes les interventions sont tracées dans le registre sanitaire."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={isSubmitting}>Enregistrer</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Segmented
            value={status}
            onChange={(v) => setValue('status', v)}
            options={[
              { value: 'done', label: 'Réalisé' },
              { value: 'planned', label: 'Planifié' },
              ...(event ? [{ value: 'cancelled' as const, label: 'Annulé' }] : []),
            ]}
          />
        </div>
        <Field label="Type" required>
          <Select {...register('kind')}>
            {HEALTH_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </Select>
        </Field>
        <Field label={status === 'planned' ? 'Date prévue' : 'Date'} error={errors.date?.message} required>
          <Input type="date" {...register('date', { required: 'Requis' })} />
        </Field>
        <Field label="Intitulé" error={errors.title?.message} className="sm:col-span-2" required>
          <Input placeholder="Vaccination Newcastle, toux, visite…" {...register('title', { required: 'Requis' })} aria-invalid={!!errors.title} />
        </Field>
        <Field label="Lot concerné" error={errors.batch?.message} hint="Laisser vide pour toute la ferme">
          <Select {...register('batch')}>
            {full ? <option value="">Toute la ferme</option> : <option value="">Sélectionner un lot…</option>}
            {batches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.species_name}</option>)}
          </Select>
        </Field>
        <Field label="Animaux concernés" error={errors.animals_count?.message}>
          <Input type="number" min={0} inputMode="numeric" {...register('animals_count')} />
        </Field>
        <Field label="Produit">
          <Input {...register('product')} />
        </Field>
        <Field label="Posologie / voie">
          <Input placeholder="1 dose / sujet, eau de boisson…" {...register('dose')} />
        </Field>
        <Field label="Prélever du stock" error={errors.stock_item?.message} hint="Décompté lorsque l’événement est réalisé">
          <Select {...register('stock_item')}>
            <option value="">Non</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({num(p.quantity, 2)} {p.unit})</option>)}
          </Select>
        </Field>
        <Field label="Quantité prélevée" error={errors.stock_quantity?.message}>
          <Input type="number" min={0} step="0.001" inputMode="decimal" disabled={!stockItem} {...register('stock_quantity')} suffix={selected?.unit} />
        </Field>
        <Field
          label={`Coût hors stock (${currencySymbol(currency)})`}
          error={errors.cost?.message}
          hint="Honoraires, produit acheté pour l’occasion… Enregistré automatiquement comme dépense santé du lot une fois le soin réalisé. Les produits prélevés du stock sont déjà comptés."
          className="sm:col-span-2"
        >
          <Input type="number" min={0} step="0.01" inputMode="decimal" placeholder="Optionnel" {...register('cost')} />
        </Field>
        <Field label="Vétérinaire">
          <Input {...register('veterinarian')} />
        </Field>
        <Field label="Délai d’attente" error={errors.withdrawal_days?.message} hint="Viande / lait / œufs">
          <Input type="number" min={0} inputMode="numeric" {...register('withdrawal_days', { valueAsNumber: true })} suffix="jours" />
        </Field>
        <Field label="Rappel prévu le">
          <Input type="date" {...register('next_due_date')} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
