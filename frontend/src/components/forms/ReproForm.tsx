import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { useBatches, useSave } from '@/hooks/api'
import { isoToday } from '@/lib/format'
import { REPRO_KINDS } from '@/lib/labels'
import type { ReproductionEvent } from '@/lib/types'
import { clean, handleApiError } from './util'

interface Values {
  batch: string
  kind: string
  date: string
  female_id: string
  male_id: string
  result: string
  expected_date: string
  born_alive: number
  stillborn: number
  weaned: number
  notes: string
}
const FIELDS = ['batch', 'kind', 'date', 'female_id', 'male_id', 'result', 'expected_date', 'born_alive', 'stillborn', 'weaned', 'notes']

export function ReproForm({ open, onOpenChange, event, batchId }: { open: boolean; onOpenChange: (o: boolean) => void; event?: ReproductionEvent; batchId?: string }) {
  const { data: batches = [] } = useBatches({ status: 'active' })
  const breeding = batches.filter((b) => ['breeding', 'milk', 'mixed'].includes(b.species_production) || b.id === batchId)
  const save = useSave<Record<string, unknown>>('reproduction-events', { id: event?.id, success: 'Événement enregistré' })
  const { register, handleSubmit, watch, setError, formState: { errors, isSubmitting } } = useForm<Values>({
    values: event
      ? { ...event, expected_date: event.expected_date ?? '', result: event.result ?? '' }
      : { batch: batchId ?? '', kind: 'insemination', date: isoToday(), female_id: '', male_id: '', result: '', expected_date: '', born_alive: 0, stillborn: 0, weaned: 0, notes: '' },
  })
  const kind = watch('kind')

  const submit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync(clean({ ...v }, ['expected_date']))
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, FIELDS)
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={event ? 'Modifier l’événement' : 'Nouvel événement de reproduction'}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={isSubmitting}>Enregistrer</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Lot / troupeau" error={errors.batch?.message} required>
          <Select {...register('batch', { required: 'Requis' })} aria-invalid={!!errors.batch}>
            <option value="">Sélectionner…</option>
            {breeding.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.species_name}</option>)}
          </Select>
        </Field>
        <Field label="Événement" required>
          <Select {...register('kind')}>
            {REPRO_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </Select>
        </Field>
        <Field label="Date" error={errors.date?.message} required>
          <Input type="date" {...register('date', { required: 'Requis' })} />
        </Field>
        <Field label="Femelle (n° / boucle)">
          <Input {...register('female_id')} />
        </Field>
        {(kind === 'insemination' || kind === 'mating') && (
          <>
            <Field label="Mâle / semence">
              <Input {...register('male_id')} />
            </Field>
            <Field label="Mise bas prévue" hint="Calculée automatiquement selon l’espèce si vide">
              <Input type="date" {...register('expected_date')} />
            </Field>
          </>
        )}
        {kind === 'pregnancy_check' && (
          <Field label="Résultat">
            <Select {...register('result')}>
              <option value="">—</option>
              <option value="positive">Positif (gestante)</option>
              <option value="negative">Négatif (vide)</option>
              <option value="unknown">Indéterminé</option>
            </Select>
          </Field>
        )}
        {kind === 'birth' && (
          <>
            <Field label="Nés vivants">
              <Input type="number" min={0} {...register('born_alive', { valueAsNumber: true })} />
            </Field>
            <Field label="Mort-nés">
              <Input type="number" min={0} {...register('stillborn', { valueAsNumber: true })} />
            </Field>
          </>
        )}
        {kind === 'weaning' && (
          <Field label="Sevrés">
            <Input type="number" min={0} {...register('weaned', { valueAsNumber: true })} />
          </Field>
        )}
        <Field label="Notes" className="sm:col-span-2">
          <Textarea {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
