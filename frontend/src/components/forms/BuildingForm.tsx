import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { useFarm } from '@/context/farm'
import { useSave } from '@/hooks/api'
import { BUILDING_KINDS } from '@/lib/labels'
import type { Building } from '@/lib/types'
import { clean, handleApiError } from './util'

export function BuildingForm({
  open,
  onOpenChange,
  building,
  defaultKind,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  building?: Building
  defaultKind?: Building['kind']
  onSaved?: (b: Building) => void
}) {
  const { farmId } = useFarm()
  const save = useSave<Record<string, unknown>, Building>('buildings', { id: building?.id, success: building ? 'Bâtiment mis à jour' : 'Bâtiment créé' })
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    values: building
      ? { name: building.name, code: building.code, kind: building.kind, capacity: building.capacity, area_m2: building.area_m2 ?? '', notes: building.notes, is_active: building.is_active }
      : { name: '', code: '', kind: defaultKind ?? 'poultry_house', capacity: 0, area_m2: '', notes: '', is_active: true },
  })
  const submit = handleSubmit(async (v) => {
    try {
      const saved = await save.mutateAsync(clean({ ...v, farm: farmId }, ['area_m2']))
      onSaved?.(saved)
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['name', 'code', 'kind', 'capacity', 'area_m2'])
    }
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={building ? `Modifier ${building.name}` : 'Nouveau bâtiment'}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={isSubmitting}>Enregistrer</Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom" error={errors.name?.message} required>
          <Input {...register('name', { required: 'Requis' })} aria-invalid={!!errors.name} />
        </Field>
        <Field label="Code">
          <Input {...register('code')} />
        </Field>
        <Field label="Type">
          <Select {...register('kind')}>
            {BUILDING_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </Select>
        </Field>
        <Field label="Capacité" error={errors.capacity?.message} required>
          <Input type="number" min={1} {...register('capacity', { valueAsNumber: true, min: { value: 1, message: 'Au moins 1' } })} suffix="têtes" />
        </Field>
        <Field label="Surface">
          <Input type="number" min={0} step="0.01" {...register('area_m2')} suffix="m²" />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm">
          <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" {...register('is_active')} /> En service
        </label>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
