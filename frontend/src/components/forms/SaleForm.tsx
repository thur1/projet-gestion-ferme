import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Lightbulb, ShieldAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useFarm } from '@/context/farm'
import { useBatchPerformance, useBatches, useFarmList } from '@/hooks/api'
import { api, ApiError } from '@/lib/api'
import { currencySymbol, date as fmtDate, isoToday, money, num } from '@/lib/format'
import type { Batch, HealthEvent } from '@/lib/types'

type Kind = 'animals' | 'eggs' | 'milk' | 'other'
type Pricing = 'head' | 'kg' | 'total'

const KIND_LABEL: Record<Kind, string> = { animals: 'Animaux', eggs: 'Œufs', milk: 'Lait', other: 'Autre' }
const TRAY = 30

function kindsFor(batch?: Batch): Kind[] {
  if (!batch) return ['animals']
  if (batch.species_production === 'eggs') return ['eggs', 'animals', 'other']
  if (batch.species_production === 'milk') return ['milk', 'animals', 'other']
  return ['animals', 'other']
}

/** Vente guidée : prix calculé, effectif mis à jour, délai d'attente vérifié, clôture possible. */
export function SaleForm({
  open,
  onOpenChange,
  batch: fixedBatch,
  lastWeightKg,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  batch?: Batch
  lastWeightKg?: number | null
}) {
  const { currency } = useFarm()
  const qc = useQueryClient()
  const { data: batches = [] } = useBatches({ status: 'active' })
  const [batchId, setBatchId] = useState(fixedBatch?.id ?? '')
  const batch = fixedBatch ?? batches.find((b) => b.id === batchId)
  const kinds = kindsFor(batch)

  const [chosenKind, setKind] = useState<Kind>(kinds[0])
  const kind = kinds.includes(chosenKind) ? chosenKind : kinds[0]
  const [day, setDay] = useState(isoToday())
  const [quantity, setQuantity] = useState('')
  const [pricing, setPricing] = useState<Pricing>('head')
  const [unitPrice, setUnitPrice] = useState('')
  const [total, setTotal] = useState('')
  // Poids saisi, sinon dernière pesée connue du lot (chargée de façon asynchrone)
  const [typedWeight, setWeight] = useState<string | null>(null)
  const weight = typedWeight ?? (lastWeightKg ? String(lastWeightKg) : '')
  const [trays, setTrays] = useState(true)
  const [closeBatch, setCloseBatch] = useState(false)
  const [reason, setReason] = useState<'sold' | 'slaughtered'>('sold')
  const [counterparty, setCounterparty] = useState('')
  const [reference, setReference] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const { data: health = [] } = useFarmList<HealthEvent>('health-events', { batch: batch?.id }, !!batch)
  const blocking = useMemo(
    () => health.find((e) => e.status === 'done' && e.withdrawal_end && e.withdrawal_end > day && e.date <= day),
    [health, day],
  )

  const qty = Number(quantity || 0)
  const price = Number(unitPrice || 0)
  // Quantité réellement vendue (œufs : plateaux convertis en unités)
  const units = kind === 'eggs' && trays ? qty * TRAY : qty
  const computed =
    pricing === 'total' || kind === 'other'
      ? Number(total || 0)
      : kind === 'animals' && pricing === 'kg'
        ? qty * Number(weight || 0) * price
        : qty * price

  // --- Prix conseillé : coûts non encore couverts par les ventes, + marge cible ---
  const { data: perf } = useBatchPerformance(batch?.id)
  const [margin, setMarginState] = useState(() => {
    try {
      return Number(localStorage.getItem('agritrack.margin') ?? 20)
    } catch {
      return 20
    }
  })
  const setMargin = (m: number) => {
    setMarginState(m)
    try {
      localStorage.setItem('agritrack.margin', String(m))
    } catch {
      /* stockage indisponible */
    }
  }
  const toRecover = perf ? Math.max(perf.expense - perf.income, 0) : 0
  const breakeven = (() => {
    if (!perf || !batch) return null
    if (kind === 'animals' && batch.current_count > 0) {
      const perHead = toRecover / batch.current_count
      if (pricing === 'kg') return Number(weight) > 0 ? perHead / Number(weight) : null
      if (pricing === 'total') return perHead * qty
      return perHead
    }
    if ((kind === 'eggs' || kind === 'milk') && perf.unit_cost?.value) {
      return kind === 'eggs' && trays ? perf.unit_cost.value * TRAY : perf.unit_cost.value
    }
    return null
  })()
  const suggested = breakeven !== null ? breakeven * (1 + margin / 100) : null
  const applySuggestion = () => {
    if (suggested === null) return
    const digits = suggested >= 100 ? 0 : 2
    if (pricing === 'total' && kind === 'animals') setTotal(suggested.toFixed(2))
    else setUnitPrice(suggested.toFixed(digits))
  }
  const per = kind === 'animals' ? (pricing === 'kg' ? '/ kg vif' : pricing === 'total' ? 'au total' : '/ tête') : kind === 'eggs' ? (trays ? '/ plateau' : '/ œuf') : '/ L'

  const unitLabel = kind === 'animals' ? 'têtes' : kind === 'eggs' ? (trays ? 'plateaux' : 'œufs') : kind === 'milk' ? 'L' : 'unités'
  const priceLabel =
    kind === 'animals' ? (pricing === 'kg' ? 'Prix au kg vif' : 'Prix par tête') : kind === 'eggs' ? (trays ? 'Prix du plateau' : 'Prix de l’œuf') : 'Prix du litre'

  const sell = useMutation<Batch, ApiError, Record<string, unknown>>({
    mutationFn: (body) => api.post(`batches/${batch!.id}/sell/`, body),
    onSuccess: (b) => {
      qc.invalidateQueries()
      toast.success(`Vente enregistrée · ${money(computed, currency)}`, {
        description: b.status === 'closed' ? `Lot ${b.code} clôturé.` : kind === 'animals' ? `${num(b.current_count)} animaux restants.` : undefined,
      })
      onOpenChange(false)
      setQuantity('')
      setUnitPrice('')
      setTotal('')
      setCloseBatch(false)
    },
    onError: (e) => {
      setErrors(e.fieldErrors)
      if (!Object.keys(e.fieldErrors).some((k) => k !== 'detail')) toast.error(e.message)
    },
  })

  const submit = () => {
    if (!batch) return setErrors({ batch: 'Choisissez un lot.' })
    if (units <= 0) return setErrors({ quantity: 'Indiquez la quantité vendue.' })
    if (computed <= 0) return setErrors({ amount: 'Indiquez le prix.' })
    sell.mutate({
      kind,
      date: day,
      quantity: kind === 'animals' ? Math.round(units) : units,
      amount: computed.toFixed(2),
      avg_weight_kg: kind === 'animals' && weight ? weight : null,
      counterparty,
      reference,
      close_batch: kind === 'animals' && closeBatch,
      closing_reason: reason,
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setErrors({})
        onOpenChange(o)
      }}
      title={batch ? `Vente · lot ${batch.code}` : 'Enregistrer une vente'}
      description="La recette est imputée au lot ; une vente d’animaux réduit son effectif."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={sell.isPending} disabled={!!blocking && kind !== 'other'}>
            Enregistrer {computed > 0 ? money(computed, currency) : 'la vente'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {!fixedBatch && (
          <Field label="Lot" error={errors.batch} className="sm:col-span-2" required>
            <Select value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">Sélectionner…</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.species_name} ({num(b.current_count)} têtes)</option>)}
            </Select>
          </Field>
        )}
        {kinds.length > 1 && (
          <div className="sm:col-span-2">
            <Segmented value={kind} onChange={(k) => { setKind(k); setCloseBatch(false) }} options={kinds.map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
          </div>
        )}
        {blocking && kind !== 'other' && (
          <p className="flex items-start gap-2 rounded-xl bg-danger-soft px-3.5 py-3 text-[13px] text-danger sm:col-span-2">
            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
            Délai d’attente en cours jusqu’au {fmtDate(blocking.withdrawal_end)} ({blocking.product || blocking.title}) : aucune vente de ce lot avant cette date.
          </p>
        )}
        <Field label="Date" error={errors.date} required>
          <Input type="date" value={day} max={isoToday()} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field
          label={`Quantité (${unitLabel})`}
          error={errors.quantity}
          hint={kind === 'animals' && batch ? `${num(batch.current_count)} animaux présents` : kind === 'eggs' && trays && qty ? `${num(units)} œufs` : undefined}
          required
        >
          <Input type="number" min={0} inputMode="decimal" value={quantity} disabled={closeBatch} onChange={(e) => setQuantity(e.target.value)} />
        </Field>

        {kind === 'eggs' && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" checked={trays} onChange={(e) => setTrays(e.target.checked)} />
            Compter en plateaux de {TRAY} œufs
          </label>
        )}

        {kind === 'animals' && (
          <div className="sm:col-span-2">
            <Segmented value={pricing} onChange={setPricing} options={[{ value: 'head', label: 'Prix par tête' }, { value: 'kg', label: 'Prix au kg vif' }, { value: 'total', label: 'Montant total' }]} />
          </div>
        )}
        {kind === 'animals' && pricing === 'kg' && (
          <Field label="Poids vif moyen" hint={lastWeightKg ? `Dernière pesée : ${num(lastWeightKg, 3)} kg` : undefined}>
            <Input type="number" min={0} step="0.001" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} suffix="kg" />
          </Field>
        )}
        {pricing === 'total' || kind === 'other' ? (
          <Field label={`Montant total (${currencySymbol(currency)})`} error={errors.amount} required>
            <Input type="number" min={0} step="0.01" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
          </Field>
        ) : (
          <Field label={`${priceLabel} (${currencySymbol(currency)})`} error={errors.amount} required>
            <Input type="number" min={0} step="0.01" inputMode="decimal" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
          </Field>
        )}

        {suggested !== null && kind !== 'other' && (
          <div className="space-y-2 rounded-xl border border-accent/30 bg-accent-soft/60 px-4 py-3 text-[13px] sm:col-span-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="flex items-center gap-1.5 font-semibold text-fg"><Lightbulb className="size-4 text-accent" /> Prix conseillé</p>
              <label className="ml-auto flex items-center gap-2 text-muted">
                Marge visée
                <Input type="number" min={0} max={500} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="h-8 w-20" suffix="%" />
              </label>
            </div>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="text-muted">
                <p>
                  Prix d’équilibre : <strong className="text-fg tabular">{money(breakeven, currency, breakeven! >= 100 ? 0 : 2)}</strong> {per}
                </p>
                <p className="text-xs">
                  {kind === 'animals'
                    ? `Coûts restant à couvrir : ${money(toRecover, currency)} pour ${num(batch?.current_count)} animaux présents.`
                    : `Coût de revient moyen du lot (${perf?.unit_cost?.label.toLowerCase()}).`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold tabular text-fg">{money(suggested, currency, suggested >= 100 ? 0 : 2)}</span>
                <span className="text-xs text-muted">{per}</span>
                <Button size="sm" variant="secondary" onClick={applySuggestion}>Appliquer</Button>
              </div>
            </div>
            {perf && perf.unpriced.length > 0 && (
              <p className="text-xs text-warning">Attention : des consommations sans prix ne sont pas comptées, le prix conseillé est sous-estimé.</p>
            )}
          </div>
        )}

        <div className="flex items-center justify-between rounded-xl bg-primary-soft px-4 py-3 sm:col-span-2">
          <span className="text-sm text-muted">Montant de la vente</span>
          <span className="text-xl font-semibold tabular text-primary">{money(computed, currency)}</span>
        </div>

        <Field label="Client">
          <Input value={counterparty} onChange={(e) => setCounterparty(e.target.value)} placeholder="Abattoir, grossiste…" />
        </Field>
        <Field label="Référence">
          <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="N° facture / bon" />
        </Field>

        {kind === 'animals' && batch && (
          <div className="space-y-2 rounded-xl border border-border p-3.5 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-4 accent-[hsl(var(--primary))]"
                checked={closeBatch}
                onChange={(e) => {
                  setCloseBatch(e.target.checked)
                  if (e.target.checked) setQuantity(String(batch.current_count))
                }}
              />
              Vendre tout le lot ({num(batch.current_count)} têtes) et le clôturer
            </label>
            {closeBatch && (
              <Select value={reason} onChange={(e) => setReason(e.target.value as 'sold' | 'slaughtered')} className="sm:w-60">
                <option value="sold">Motif : vente</option>
                <option value="slaughtered">Motif : abattage</option>
              </Select>
            )}
            {errors.close_batch && <p className="text-xs font-medium text-danger">{errors.close_batch}</p>}
          </div>
        )}
      </div>
    </Dialog>
  )
}
