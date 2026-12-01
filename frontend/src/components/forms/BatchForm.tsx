import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { useFarm } from '@/context/farm'
import { useBuildings, useSave, useSpecies } from '@/hooks/api'
import { isoToday } from '@/lib/format'
import { SPECIES_META } from '@/lib/labels'
import type { Batch, SpeciesCategory } from '@/lib/types'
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
}

const FIELDS = ['code', 'name', 'species', 'building', 'breed', 'start_date', 'initial_count', 'initial_age_days', 'initial_avg_weight_kg', 'target_end_date', 'notes']

export function BatchForm({ open, onOpenChange, batch }: { open: boolean; onOpenChange: (o: boolean) => void; batch?: Batch }) {
  const { farmId } = useFarm()
  const navigate = useNavigate()
  const { data: species = [] } = useSpecies()
  const { data: buildings = [] } = useBuildings({ is_active: true })
  const save = useSave<Record<string, unknown>, Batch>('batches', { id: batch?.id, success: batch ? 'Lot mis à jour' : 'Lot créé' })
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Values>({
    values: batch
      ? {
          code: batch.code, name: batch.name, species: batch.species, building: batch.building ?? '', breed: batch.breed,
          start_date: batch.start_date, initial_count: batch.initial_count, initial_age_days: batch.initial_age_days,
          initial_avg_weight_kg: batch.initial_avg_weight_kg ?? '', target_end_date: batch.target_end_date ?? '', notes: batch.notes,
        }
      : { code: '', name: '', species: '', building: '', breed: '', start_date: isoToday(), initial_count: 0, initial_age_days: 0, initial_avg_weight_kg: '', target_end_date: '', notes: '' },
  })

  const grouped = Object.entries(
    species.reduce<Record<string, typeof species>>((acc, s) => ((acc[s.category] ??= []).push(s), acc), {}),
  )

  const submit = handleSubmit(async (v) => {
    try {
      const res = await save.mutateAsync(clean({ ...v, farm: farmId }, ['building', 'initial_avg_weight_kg', 'target_end_date']))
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
        <Field label="Bâtiment" error={errors.building?.message}>
          <Select {...register('building')}>
            <option value="">Aucun</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} — {b.occupancy}/{b.capacity}
              </option>
            ))}
          </Select>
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
        <Field label="Âge à l’entrée" error={errors.initial_age_days?.message}>
          <Input type="number" min={0} inputMode="numeric" {...register('initial_age_days', { valueAsNumber: true })} suffix="jours" />
        </Field>
        <Field label="Poids moyen à l’entrée" error={errors.initial_avg_weight_kg?.message}>
          <Input type="number" step="0.001" min={0} inputMode="decimal" {...register('initial_avg_weight_kg')} suffix="kg" />
        </Field>
        <Field label="Sortie prévue">
          <Input type="date" {...register('target_end_date')} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
