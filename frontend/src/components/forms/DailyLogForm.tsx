import { Egg, HeartCrack, Milk, Scale, Wheat } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { useSave, useStockItems } from '@/hooks/api'
import { cn } from '@/lib/cn'
import { SPECIES_META } from '@/lib/labels'
import { logProfile } from '@/lib/log-profile'
import { date as formatDate, isoToday, num } from '@/lib/format'
import type { Batch, DailyLog } from '@/lib/types'
import { clean, handleApiError } from './util'

interface Values {
  date: string
  mortality: number
  culls: number
  feed_kg: string
  feed_item: string
  water_l: string
  eggs: number
  milk_l: string
  avg_weight_kg: string
  temperature_c: string
  notes: string
}

const FIELDS = ['date', 'mortality', 'culls', 'feed_kg', 'feed_item', 'water_l', 'eggs', 'milk_l', 'avg_weight_kg', 'temperature_c', 'notes']

function empty(date: string, feedItem = ''): Values {
  return { date, mortality: 0, culls: 0, feed_kg: '', feed_item: feedItem, water_l: '', eggs: 0, milk_l: '', avg_weight_kg: '', temperature_c: '', notes: '' }
}

function fromLog(log: DailyLog): Values {
  return {
    date: log.date, mortality: log.mortality, culls: log.culls, feed_kg: log.feed_kg, feed_item: log.feed_item ?? '',
    water_l: log.water_l ?? '', eggs: log.eggs, milk_l: log.milk_l === '0.00' ? '' : log.milk_l,
    avg_weight_kg: log.avg_weight_kg ?? '', temperature_c: log.temperature_c ?? '', notes: log.notes,
  }
}

/** Calcule le poids moyen à partir d'une pesée groupée (nombre d'animaux + poids total). */
function WeighingHelper({ hint, onResult }: { hint: string; onResult: (kg: number) => void }) {
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState('')
  const [total, setTotal] = useState('')
  const avg = Number(total) > 0 && Number(count) > 0 ? Number(total) / Number(count) : null
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1.5 text-xs font-semibold text-primary hover:underline">
        Calculer à partir d’une pesée
      </button>
    )
  }
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-surface p-2.5 ring-1 ring-border">
      <p className="text-[11.5px] leading-snug text-muted">{hint}</p>
      <div className="grid gap-2">
        <Input type="number" min={1} inputMode="numeric" placeholder="Nombre pesés" value={count} onChange={(e) => setCount(e.target.value)} className="h-9" />
        <Input type="number" min={0} step="0.01" inputMode="decimal" placeholder="Poids total" value={total} onChange={(e) => setTotal(e.target.value)} suffix="kg" className="h-9" />
      </div>
      <Button size="sm" variant="secondary" className="w-full" disabled={avg === null} onClick={() => { onResult(avg!); setOpen(false) }}>
        {avg !== null ? `Utiliser ${num(avg, 3)} kg` : 'Saisissez la pesée'}
      </Button>
    </div>
  )
}

function BigField({ icon: Icon, label, children, error, hint }: { icon: typeof Wheat; label: string; children: React.ReactNode; error?: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface-2/60 p-3.5">
      <label className="mb-2 flex items-center gap-2 text-[13px] font-medium text-muted">
        <Icon className="size-4 text-primary" /> {label}
      </label>
      {children}
      {error ? <p className="mt-1.5 text-xs font-medium text-danger">{error}</p> : hint ? <p className="mt-1.5 text-xs text-subtle">{hint}</p> : null}
    </div>
  )
}

export function DailyLogFields({
  batch,
  log,
  previous,
  defaultFeedItem,
  onSaved,
  submitLabel = 'Enregistrer la saisie',
  date,
  hideDate,
  stickySubmit,
}: {
  batch: Batch
  log?: DailyLog
  previous?: DailyLog
  defaultFeedItem?: string
  onSaved?: (log: DailyLog) => void
  submitLabel?: string
  date?: string
  hideDate?: boolean
  stickySubmit?: boolean
}) {
  const { data: feeds = [] } = useStockItems({ is_active: true })
  // Aliments : ceux destinés à l'espèce du lot d'abord ; les aliments destinés à une autre espèce sont exclus.
  const feedItems = feeds.filter(
    (i) => (i.category === 'feed' || i.category === 'supplement') && (!i.target_category || i.target_category === batch.species_category),
  )
  const suited = feedItems.filter((i) => i.target_category === batch.species_category)
  const generic = feedItems.filter((i) => !i.target_category)
  const feedOption = (i: (typeof feeds)[number]) => {
    const kg = i.unit.trim().toLowerCase() === 'kg'
    return (
      <option key={i.id} value={i.id} disabled={!kg}>
        {i.name} — {num(i.quantity, 0)} {i.unit} en stock{!kg ? ' (non décomptable : unité ≠ kg)' : ''}
      </option>
    )
  }
  const save = useSave<Record<string, unknown>, DailyLog>('daily-logs', {
    id: log?.id,
    invalidate: ['batches', 'stock-items', 'stock-movements'],
    success: log ? 'Saisie modifiée' : `Saisie enregistrée · ${batch.code}`,
    offline: { label: (b) => `Saisie ${batch.code} du ${formatDate(String(b.date), 'd MMM')}`, ref: () => batch.id },
  })
  const { register, handleSubmit, reset, setError, watch, setValue, formState: { errors, isSubmitting } } = useForm<Values>({
    defaultValues: log ? fromLog(log) : empty(date ?? isoToday(), defaultFeedItem),
  })

  useEffect(() => {
    reset(log ? fromLog(log) : empty(date ?? isoToday(), defaultFeedItem ?? previous?.feed_item ?? ''))
  }, [batch.id, log, date, defaultFeedItem, previous?.feed_item, reset])

  const production = batch.species_production
  const profile = logProfile(batch.species_category, production)
  // Champs avant « Observations » sur une grille de 3 colonnes : aliment, [eau], température, [poids]
  const fieldsBefore = 2 + (profile.water ? 1 : 0) + (production === 'eggs' || production === 'milk' ? 1 : 0)
  const obsSpan = (fieldsBefore % 3 === 0 ? 3 : 3 - (fieldsBefore % 3)) as 1 | 2 | 3
  const feedKg = Number(watch('feed_kg') || 0)
  const feedItem = watch('feed_item')
  const big = 'h-12 text-lg font-semibold'

  const submit = handleSubmit(async (v) => {
    try {
      const body = clean(
        { ...v, batch: batch.id, feed_kg: v.feed_kg || '0', milk_l: v.milk_l || '0', eggs: v.eggs || 0, mortality: v.mortality || 0, culls: v.culls || 0 },
        ['feed_item', 'water_l', 'avg_weight_kg', 'temperature_c'],
      )
      const saved = await save.mutateAsync(body)
      onSaved?.(saved)
      if (!log) reset(empty(v.date, v.feed_item))
    } catch (e) {
      handleApiError(e, setError, FIELDS)
    }
  })

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className={hideDate ? 'flex' : 'grid gap-3 sm:grid-cols-[200px_1fr]'}>
        {hideDate ? (
          <input type="hidden" {...register('date')} />
        ) : (
          <Field label="Date" error={errors.date?.message}>
            <Input type="date" max={isoToday()} {...register('date', { required: true })} />
          </Field>
        )}
        <div className="flex flex-1 flex-wrap items-end gap-x-3 text-[13px] text-muted">
          Effectif présent : <strong className="ml-1 text-fg tabular">{num(batch.current_count)}</strong>
          {previous && <span className="ml-auto text-xs text-subtle">Dernière saisie : {formatDate(previous.date, 'EEEE d MMMM')}</span>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <BigField icon={HeartCrack} label="Mortalité" error={errors.mortality?.message} hint={previous ? `Veille : ${previous.mortality}` : undefined}>
          <Input type="number" min={0} inputMode="numeric" className={big} {...register('mortality', { valueAsNumber: true, min: 0 })} />
        </BigField>
        <BigField icon={HeartCrack} label={profile.cullsLabel} error={errors.culls?.message} hint={profile.cullsHint}>
          <Input type="number" min={0} inputMode="numeric" className={big} {...register('culls', { valueAsNumber: true, min: 0 })} />
        </BigField>
        <BigField icon={Wheat} label="Aliment distribué (kg)" error={errors.feed_kg?.message} hint={previous ? `Veille : ${num(previous.feed_kg, 1)} kg` : profile.feedHint}>
          <Input type="number" min={0} step="0.1" inputMode="decimal" className={big} {...register('feed_kg')} />
        </BigField>
        {production === 'eggs' ? (
          <BigField icon={Egg} label="Œufs ramassés" error={errors.eggs?.message} hint={previous ? `Veille : ${num(previous.eggs)}` : undefined}>
            <Input type="number" min={0} inputMode="numeric" className={big} {...register('eggs', { valueAsNumber: true, min: 0 })} />
          </BigField>
        ) : production === 'milk' ? (
          <BigField icon={Milk} label="Lait (L)" error={errors.milk_l?.message} hint={previous ? `Veille : ${num(previous.milk_l, 1)} L` : undefined}>
            <Input type="number" min={0} step="0.1" inputMode="decimal" className={big} {...register('milk_l')} />
          </BigField>
        ) : (
          <BigField icon={Scale} label={profile.weightLabel} error={errors.avg_weight_kg?.message} hint={profile.weightHint}>
            <Input type="number" min={0} step="0.001" inputMode="decimal" className={big} placeholder="Facultatif" {...register('avg_weight_kg')} />
            <WeighingHelper hint={profile.sampleHint} onResult={(kg) => setValue('avg_weight_kg', kg.toFixed(3))} />
          </BigField>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label="Aliment prélevé du stock"
          error={errors.feed_item?.message}
          className="sm:col-span-1"
          hint={
            feedItems.length === 0
              ? undefined
              : feedKg > 0 && !feedItem
                ? 'Sans article choisi, cet aliment n’est ni décompté du stock ni compté dans la marge du lot.'
                : 'Entre parenthèses : quantité en stock, issue de vos livraisons enregistrées dans Stocks.'
          }
        >
          <Select {...register('feed_item')}>
            <option value="">Non suivi en stock</option>
            {suited.length > 0 && (
              <optgroup label={`Aliments ${SPECIES_META[batch.species_category].label.toLowerCase()}`}>{suited.map(feedOption)}</optgroup>
            )}
            {generic.length > 0 && <optgroup label="Autres aliments">{generic.map(feedOption)}</optgroup>}
          </Select>
          {feedItems.length === 0 && (
            <p className="text-xs text-subtle">
              Aucun aliment en stock.{' '}
              <Link to="/stocks?nouveau=article" className="font-semibold text-primary hover:underline">Ajouter un aliment</Link>{' '}
              pour décompter automatiquement les quantités distribuées et calculer le coût alimentaire.
            </p>
          )}
        </Field>
        {profile.water && (
          <Field label="Eau bue" hint="Lecture du compteur d’eau (facultatif) : une baisse brutale signale souvent un problème sanitaire" error={errors.water_l?.message}>
            <Input type="number" min={0} step="0.1" inputMode="decimal" {...register('water_l')} suffix="L" />
          </Field>
        )}
        <Field label={profile.tempLabel} error={errors.temperature_c?.message}>
          <Input type="number" step="0.1" inputMode="decimal" {...register('temperature_c')} suffix="°C" />
        </Field>
        {(production === 'eggs' || production === 'milk') && (
          <Field label={profile.weightLabel} hint={profile.weightHint} error={errors.avg_weight_kg?.message}>
            <Input type="number" min={0} step="0.001" inputMode="decimal" {...register('avg_weight_kg')} suffix="kg" />
          </Field>
        )}
        <Field label="Observations" className={{ 1: 'sm:col-span-1', 2: 'sm:col-span-2', 3: 'sm:col-span-3' }[obsSpan]}>
          <Textarea rows={2} placeholder="Comportement, incident, intervention…" {...register('notes')} />
        </Field>
      </div>

      <div
        className={cn(
          'flex justify-end',
          stickySubmit &&
            'sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-10 -mx-5 border-t border-border bg-surface/90 px-5 py-3 backdrop-blur lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none',
        )}
      >
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full sm:w-auto">
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}

export function DailyLogDialog({ open, onOpenChange, batch, log }: { open: boolean; onOpenChange: (o: boolean) => void; batch: Batch; log?: DailyLog }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={log ? `Modifier la saisie du ${log.date}` : `Nouvelle saisie · ${batch.code}`} size="lg">
      <DailyLogFields batch={batch} log={log} onSaved={() => onOpenChange(false)} />
    </Dialog>
  )
}
