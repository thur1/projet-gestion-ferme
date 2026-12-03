import { Plus, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { useFarm } from '@/context/farm'
import { useBuildings, useSave, useSpecies } from '@/hooks/api'
import { currencySymbol, isoToday, money, num } from '@/lib/format'
import { BUILDING_FIT, buildingFits, SPECIES_META } from '@/lib/labels'
import type { Batch, SpeciesCategory } from '@/lib/types'
import { BuildingForm } from './BuildingForm'
import { clean, handleApiError } from './util'

interface Values {
  code: string
  name: string
  species: string
  building: string
  breed: string
  start_date: string
  initial_count: number
  initial_age_days: number
  initial_avg_weight_kg: string
  target_end_date: string
  notes: string
  purchase_unit_cost: string
}

const FIELDS = ['code', 'name', 'species', 'building', 'breed', 'start_date', 'initial_count', 'initial_age_days', 'initial_avg_weight_kg', 'target_end_date', 'notes', 'purchase_unit_cost']

export function BatchForm({ open, onOpenChange, batch }: { open: boolean; onOpenChange: (o: boolean) => void; batch?: Batch }) {
  const { farmId, currency, can } = useFarm()
  const [newBuilding, setNewBuilding] = useState(false)
  const [pendingBuilding, setPendingBuilding] = useState<string | null>(null)
  const navigate = useNavigate()
  const { data: species = [] } = useSpecies()
  const { data: buildings = [] } = useBuildings({ is_active: true })
  const save = useSave<Record<string, unknown>, Batch>('batches', { id: batch?.id, success: batch ? 'Lot mis à jour' : 'Lot créé' })
  const { register, handleSubmit, setError, watch, setValue, formState: { errors, isSubmitting } } = useForm<Values>({
    values: batch
      ? {
          code: batch.code, name: batch.name, species: batch.species, building: batch.building ?? '', breed: batch.breed,
          start_date: batch.start_date, initial_count: batch.initial_count, initial_age_days: batch.initial_age_days,
          initial_avg_weight_kg: batch.initial_avg_weight_kg ?? '', target_end_date: batch.target_end_date ?? '', notes: batch.notes,
          purchase_unit_cost: batch.purchase_unit_cost ?? '',
        }
      : { code: '', name: '', species: '', building: '', breed: '', start_date: isoToday(), initial_count: '' as unknown as number, initial_age_days: 0, initial_avg_weight_kg: '', target_end_date: '', notes: '', purchase_unit_cost: '' },
  })

  const grouped = Object.entries(
    species.reduce<Record<string, typeof species>>((acc, s) => ((acc[s.category] ??= []).push(s), acc), {}),
  )

  // Sélectionne le bâtiment créé à la volée dès qu'il apparaît dans la liste rechargée.
  useEffect(() => {
    if (pendingBuilding && buildings.some((b) => b.id === pendingBuilding)) {
      setValue('building', pendingBuilding)
      setPendingBuilding(null)
    }
  }, [buildings, pendingBuilding, setValue])

  const category = species.find((sp) => sp.id === watch('species'))?.category
  const fitting = buildings.filter((b) => buildingFits(b.kind, category))
  const others = buildings.filter((b) => !buildingFits(b.kind, category))
  const building = buildings.find((b) => b.id === watch('building'))
  const free = building ? building.capacity - building.occupancy + (batch?.building === building.id ? batch.current_count : 0) : null
  const count = Number(watch('initial_count') || 0)
  const unitPrice = Number(watch('purchase_unit_cost') || 0)
  const option = (b: (typeof buildings)[number]) => (
    <option key={b.id} value={b.id}>
      {b.name} — {num(Math.max(b.capacity - b.occupancy, 0))} place(s) libre(s) sur {num(b.capacity)}
    </option>
  )

  const submit = handleSubmit(async (v) => {
    try {
      const body: Record<string, unknown> = clean({ ...v, farm: farmId }, ['building', 'initial_avg_weight_kg', 'target_end_date', 'purchase_unit_cost'])
      const res = await save.mutateAsync(body)
      onOpenChange(false)
      if (!batch) navigate(`/lots/${res.id}`)
    } catch (e) {
      handleApiError(e, setError, FIELDS)
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={batch ? `Modifier le lot ${batch.code}` : 'Nouveau lot'}
      description="Un lot regroupe des animaux de même espèce conduits ensemble."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={isSubmitting}>{batch ? 'Enregistrer' : 'Créer le lot'}</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Code du lot" error={errors.code?.message} hint="Ex. PC-2612" required>
          <Input {...register('code', { required: 'Requis' })} aria-invalid={!!errors.code} />
        </Field>
        <Field label="Désignation">
          <Input placeholder="Bande de décembre" {...register('name')} />
        </Field>
        <Field label="Espèce / production" error={errors.species?.message} required>
          <Select {...register('species', { required: 'Requis' })} aria-invalid={!!errors.species} disabled={!!batch}>
            <option value="">Sélectionner…</option>
            {grouped.map(([cat, list]) => (
              <optgroup key={cat} label={SPECIES_META[cat as SpeciesCategory]?.label}>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field
          label="Bâtiment"
          error={errors.building?.message}
          hint={
            buildings.length === 0
              ? 'Aucun bâtiment déclaré : créez-le avec le bouton +.'
              : !category
                ? 'Choisissez d’abord l’espèce.'
                : fitting.length === 0
                  ? `Aucun bâtiment adapté (${SPECIES_META[category].label.toLowerCase()}) : créez-en un avec le bouton +.`
                  : 'Les bâtiments adaptés à l’espèce sont proposés en premier.'
          }
        >
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Select {...register('building')}>
                <option value="">Aucun</option>
                {fitting.length > 0 && (
                  <optgroup label={category ? `Adaptés : ${SPECIES_META[category].label.toLowerCase()}` : 'Bâtiments'}>{fitting.map(option)}</optgroup>
                )}
                {others.length > 0 && <optgroup label="Autres bâtiments">{others.map(option)}</optgroup>}
              </Select>
            </div>
            {can('manager') && (
              <Button type="button" variant="secondary" size="icon" className="size-10" title="Créer un bâtiment" aria-label="Créer un bâtiment" onClick={() => setNewBuilding(true)}>
                <Plus />
              </Button>
            )}
          </div>
        </Field>
        <Field label="Race / souche">
          <Input placeholder="Ross 308, Large White…" {...register('breed')} />
        </Field>
        <Field label="Date d’entrée" error={errors.start_date?.message} required>
          <Input type="date" {...register('start_date', { required: 'Requis' })} />
        </Field>
        <Field label="Effectif initial" error={errors.initial_count?.message} required>
          <Input type="number" min={1} inputMode="numeric" {...register('initial_count', { valueAsNumber: true, min: { value: 1, message: 'Au moins 1' } })} aria-invalid={!!errors.initial_count} suffix="têtes" />
        </Field>
        {free !== null && count > free && (
          <p className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-[13px] text-warning sm:col-span-2">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {building?.name} n’a que {num(Math.max(free, 0))} place(s) libre(s) : l’effectif saisi dépasse sa capacité.
          </p>
        )}
        <Field label="Âge à l’entrée" error={errors.initial_age_days?.message}>
          <Input type="number" min={0} inputMode="numeric" {...register('initial_age_days', { valueAsNumber: true })} suffix="jours" />
        </Field>
        <Field label="Poids moyen à l’entrée" error={errors.initial_avg_weight_kg?.message}>
          <Input type="number" step="0.001" min={0} inputMode="decimal" {...register('initial_avg_weight_kg')} suffix="kg" />
        </Field>
        <Field label="Sortie prévue">
          <Input type="date" {...register('target_end_date')} />
        </Field>
        <Field
          label={`Prix d’achat par tête (${currencySymbol(currency)})`}
          error={errors.purchase_unit_cost?.message}
          hint={
            unitPrice > 0 && count > 0
              ? `Total : ${money(unitPrice * count, currency)} — enregistré automatiquement comme dépense « achat des animaux » du lot.`
              : 'Prix payé par animal (poussin, porcelet, alevin…). La dépense du lot est créée et tenue à jour automatiquement.'
          }
        >
          <Input type="number" min={0} step="0.01" inputMode="decimal" placeholder="Ex. 450" {...register('purchase_unit_cost')} />
        </Field>
        <div className="hidden sm:block" />
        <Field label="Notes" className="sm:col-span-2">
          <Textarea {...register('notes')} />
        </Field>
      </form>
      <BuildingForm
        open={newBuilding}
        onOpenChange={setNewBuilding}
        defaultKind={category ? BUILDING_FIT[category][0] : undefined}
        onSaved={(b) => setPendingBuilding(b.id)}
      />
    </Dialog>
  )
}
