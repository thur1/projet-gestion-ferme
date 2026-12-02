import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useFarm } from '@/context/farm'
import { useBatches, useSave } from '@/hooks/api'
import { isoToday, currencySymbol } from '@/lib/format'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '@/lib/labels'
import type { Transaction } from '@/lib/types'
import { clean, handleApiError } from './util'

export function TransactionForm({ open, onOpenChange, tx, batchId }: { open: boolean; onOpenChange: (o: boolean) => void; tx?: Transaction; batchId?: string }) {
  const { farmId, currency } = useFarm()
  const { data: batches = [] } = useBatches()
  const save = useSave<Record<string, unknown>>('transactions', { id: tx?.id, success: tx ? 'Opération modifiée' : 'Opération enregistrée' })
  const { register, handleSubmit, watch, setValue, setError, formState: { errors, isSubmitting } } = useForm({
    values: tx
      ? { kind: tx.kind, category: tx.category, date: tx.date, label: tx.label, amount: tx.amount, quantity: tx.quantity ?? '', batch: tx.batch ?? '', counterparty: tx.counterparty, reference: tx.reference, notes: tx.notes }
      : { kind: 'expense' as 'expense' | 'income', category: 'feed', date: isoToday(), label: '', amount: '', quantity: '', batch: batchId ?? '', counterparty: '', reference: '', notes: '' },
  })
  const kind = watch('kind')
  const category = watch('category')
  const linkedBatch = watch('batch')
  const autoWarning =
    kind === 'expense' && linkedBatch
      ? category === 'feed' || category === 'health'
        ? 'Les aliments et produits prélevés du stock (saisies, soins) et les soins avec un coût sont déjà comptés automatiquement dans ce lot. N’enregistrez ici qu’un achat non suivi en stock, sinon il sera compté deux fois.'
        : category === 'labor'
          ? 'Le salaire des employés affectés à ce lot est déjà imputé automatiquement (Personnel). N’ajoutez ici qu’un coût de main-d’œuvre ponctuel (tâcheron, prestataire).'
          : category === 'animals'
            ? 'L’achat des animaux est géré par le « prix d’achat par tête » du lot (Modifier le lot).'
            : null
      : null
  const categories = kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES

  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(clean({ ...v, farm: farmId }, ['batch', 'quantity']))
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['kind', 'category', 'date', 'label', 'amount', 'quantity', 'batch', 'counterparty', 'reference'])
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={tx ? 'Modifier l’opération' : 'Nouvelle opération'}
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
            value={kind}
            onChange={(v) => {
              setValue('kind', v)
              setValue('category', v === 'income' ? 'sale_animals' : 'feed')
            }}
            options={[
              { value: 'expense', label: 'Dépense' },
              { value: 'income', label: 'Recette' },
            ]}
          />
        </div>
        <Field label="Libellé" error={errors.label?.message} className="sm:col-span-2" required>
          <Input {...register('label', { required: 'Requis' })} aria-invalid={!!errors.label} />
        </Field>
        <Field label="Catégorie" error={errors.category?.message}>
          <Select {...register('category')}>
            {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
        </Field>
        <Field label={`Montant (${currencySymbol(currency)})`} error={errors.amount?.message} required>
          <Input type="number" min={0} step="0.01" inputMode="decimal" {...register('amount', { required: 'Requis' })} aria-invalid={!!errors.amount} />
        </Field>
        <Field label="Date" required>
          <Input type="date" {...register('date', { required: true })} />
        </Field>
        <Field label="Lot (imputation)" hint="Pour calculer la marge par lot">
          <Select {...register('batch')}>
            <option value="">Charges / produits de structure</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.code}{b.status === 'closed' ? ' (clôturé)' : ''}</option>)}
          </Select>
        </Field>
        <Field label={kind === 'income' ? 'Client' : 'Fournisseur'}>
          <Input {...register('counterparty')} />
        </Field>
        <Field label="Référence">
          <Input placeholder="N° facture" {...register('reference')} />
        </Field>
        <Field label="Quantité" hint="Têtes, œufs, litres…">
          <Input type="number" min={0} step="0.001" {...register('quantity')} />
        </Field>
        {autoWarning && (
          <p className="rounded-xl bg-warning-soft px-3.5 py-2.5 text-[13px] text-warning sm:col-span-2">{autoWarning}</p>
        )}
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
