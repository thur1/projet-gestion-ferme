import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useFarm } from '@/context/farm'
import { useBatches, useSave, useStockItems } from '@/hooks/api'
import { isoToday, money, num, currencySymbol } from '@/lib/format'
import { SPECIES_META, STOCK_CATEGORIES, STOCK_UNITS } from '@/lib/labels'
import type { SpeciesCategory, StockItem } from '@/lib/types'
import { clean, handleApiError } from './util'

export function StockItemForm({ open, onOpenChange, item }: { open: boolean; onOpenChange: (o: boolean) => void; item?: StockItem }) {
  const { farmId, currency } = useFarm()
  const save = useSave<Record<string, unknown>>('stock-items', { id: item?.id, invalidate: ['stock-movements'], success: item ? 'Article mis à jour' : 'Article créé' })
  const { register, handleSubmit, setError, watch, formState: { errors, isSubmitting } } = useForm({
    values: item
      ? { set_unit_cost: Number(item.avg_unit_cost) ? item.avg_unit_cost : '', name: item.name, category: item.category, unit: item.unit, target_category: item.target_category, reorder_level: item.reorder_level, supplier: item.supplier, notes: item.notes, is_active: item.is_active, initial_quantity: '', initial_unit_cost: '' }
      : { set_unit_cost: '', name: '', category: 'feed', unit: 'kg', target_category: '', reorder_level: '0', supplier: '', notes: '', is_active: true, initial_quantity: '', initial_unit_cost: '' },
  })
  const isFeed = ['feed', 'supplement'].includes(watch('category'))
  const submit = handleSubmit(async (v) => {
    try {
      const body: Record<string, unknown> = clean({ ...v, farm: farmId, target_category: isFeed ? v.target_category : '' }, ['initial_quantity', 'initial_unit_cost'])
      if (item || !body.initial_quantity) {
        delete body.initial_quantity
        delete body.initial_unit_cost
      }
      // Prix de référence : seulement s'il a changé (revalorise les sorties enregistrées sans prix)
      if (!item || v.set_unit_cost === '' || Number(v.set_unit_cost) === Number(item.avg_unit_cost)) delete body.set_unit_cost
      await save.mutateAsync(body)
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['name', 'category', 'unit', 'reorder_level', 'supplier', 'initial_quantity', 'initial_unit_cost'])
    }
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={item ? `Modifier ${item.name}` : 'Nouvel article'}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={isSubmitting}>Enregistrer</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Désignation" error={errors.name?.message} className="sm:col-span-2" required>
          <Input {...register('name', { required: 'Requis' })} aria-invalid={!!errors.name} />
        </Field>
        <Field label="Catégorie">
          <Select {...register('category')}>
            {STOCK_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
        </Field>
        <Field
          label="Unité de stock"
          hint={isFeed ? 'En kg, l’aliment est décompté automatiquement des saisies journalières.' : 'Unité dans laquelle vous comptez cet article.'}
        >
          <Select {...register('unit', { required: true })}>
            {STOCK_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            {item && !STOCK_UNITS.includes(item.unit) && <option value={item.unit}>{item.unit}</option>}
          </Select>
        </Field>
        {isFeed && (
          <Field label="Destiné à" hint="Seuls les aliments de l’espèce du lot (ou « toutes espèces ») sont proposés en saisie.">
            <Select {...register('target_category')}>
              <option value="">Toutes espèces</option>
              {(Object.keys(SPECIES_META) as SpeciesCategory[]).map((c) => <option key={c} value={c}>{SPECIES_META[c].label}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Seuil d’alerte" error={errors.reorder_level?.message} hint="Alerte quand le stock passe sous ce niveau">
          <Input type="number" min={0} step="0.001" {...register('reorder_level')} />
        </Field>
        <Field label="Fournisseur habituel">
          <Input {...register('supplier')} />
        </Field>
        {!item && (
          <>
            <Field label="Quantité actuellement en stock" error={errors.initial_quantity?.message} hint="Inventaire de départ ; les livraisons suivantes passent par « Mouvement ».">
              <Input type="number" min={0} step="0.001" {...register('initial_quantity')} />
            </Field>
            <Field label={`Prix d’achat unitaire (${currencySymbol(currency)})`} error={errors.initial_unit_cost?.message} hint="Indispensable pour chiffrer le coût de l’aliment dans chaque lot.">
              <Input type="number" min={0} step="0.0001" {...register('initial_unit_cost')} />
            </Field>
          </>
        )}
        {item && (
          <Field
            label={`Prix unitaire de référence (${currencySymbol(currency)} / ${item.unit})`}
            className="sm:col-span-2"
            hint={
              item.unpriced_outflows > 0
                ? `${num(item.unpriced_outflows, 2)} ${item.unit} ont été consommés sans prix : ils seront valorisés à ce prix et imputés aux lots.`
                : 'Coût moyen pondéré, mis à jour automatiquement à chaque livraison avec prix.'
            }
          >
            <Input type="number" min={0} step="0.0001" inputMode="decimal" {...register('set_unit_cost')} />
          </Field>
        )}
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} {...register('notes')} />
        </Field>
        {item && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" {...register('is_active')} /> Article actif
          </label>
        )}
      </form>
    </Dialog>
  )
}

type Kind = 'in' | 'out' | 'loss' | 'adjustment'

export function MovementForm({ open, onOpenChange, itemId, defaultKind = 'in' }: { open: boolean; onOpenChange: (o: boolean) => void; itemId?: string; defaultKind?: Kind }) {
  const { currency, full } = useFarm()
  const { data: items = [] } = useStockItems({ is_active: true })
  const { data: batches = [] } = useBatches({ status: 'active' })
  const save = useSave<Record<string, unknown>>('stock-movements', { invalidate: ['stock-items', 'transactions'], success: 'Mouvement enregistré' })
  const { register, handleSubmit, watch, setValue, setError, formState: { errors, isSubmitting } } = useForm({
    values: { kind: defaultKind as Kind, item: itemId ?? '', date: isoToday(), quantity: '', unit_cost: '', batch: '', reference: '', reason: '', record_expense: true },
  })
  const kind = watch('kind')
  const item = items.find((i) => i.id === watch('item'))
  const qty = Number(watch('quantity') || 0)
  const cost = Number(watch('unit_cost') || 0)

  const submit = handleSubmit(async (v) => {
    try {
      const body = clean({ ...v, record_expense: v.kind === 'in' && v.record_expense && !!v.unit_cost }, ['unit_cost', 'batch'])
      await save.mutateAsync(body)
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['item', 'date', 'quantity', 'unit_cost', 'batch', 'reference', 'reason'])
    }
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Mouvement de stock"
      description="Les mouvements forment un journal immuable ; une erreur se corrige par annulation."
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
            onChange={(v) => setValue('kind', v)}
            options={[
              ...(full ? [{ value: 'in' as Kind, label: 'Entrée' }] : []),
              { value: 'out', label: 'Sortie' },
              { value: 'loss', label: 'Perte' },
              ...(full ? [{ value: 'adjustment' as Kind, label: 'Inventaire' }] : []),
            ]}
          />
        </div>
        <Field label="Article" error={errors.item?.message} className="sm:col-span-2" required>
          <Select {...register('item', { required: 'Requis' })} aria-invalid={!!errors.item}>
            <option value="">Sélectionner…</option>
            {items.map((i) => <option key={i.id} value={i.id}>{i.name} — {num(i.quantity, 2)} {i.unit}</option>)}
          </Select>
        </Field>
        <Field label="Date" required>
          <Input type="date" {...register('date', { required: true })} />
        </Field>
        <Field label={kind === 'adjustment' ? 'Quantité comptée' : 'Quantité'} error={errors.quantity?.message} required>
          <Input type="number" min={0} step="0.001" inputMode="decimal" {...register('quantity', { required: 'Requis' })} aria-invalid={!!errors.quantity} suffix={item?.unit} />
        </Field>
        {kind === 'in' && (
          <>
            <Field label={`Prix unitaire (${currencySymbol(currency)})`} error={errors.unit_cost?.message}>
              <Input type="number" min={0} step="0.0001" inputMode="decimal" {...register('unit_cost')} />
            </Field>
            <Field label="Référence (BL, facture)">
              <Input {...register('reference')} />
            </Field>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 px-3.5 py-3 text-sm sm:col-span-2">
              <span className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" {...register('record_expense')} />
                Enregistrer la dépense en finances
              </span>
              {qty > 0 && cost > 0 && <strong className="tabular">{money(qty * cost, currency, 2)}</strong>}
            </label>
          </>
        )}
        {kind === 'out' && (
          <Field label="Affecter à un lot" hint={full ? 'Le coût sera imputé au lot' : 'Obligatoire : votre accès est limité à certains lots'}>
            <Select {...register('batch', { required: !full })}>
              {full && <option value="">Aucun</option>}
              {batches.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Motif" className={kind === 'out' ? '' : 'sm:col-span-2'}>
          <Input {...register('reason')} />
        </Field>
      </form>
    </Dialog>
  )
}
