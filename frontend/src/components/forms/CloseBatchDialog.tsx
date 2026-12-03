import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Field, Input, Select, Textarea } from '@/components/ui/input'
import { api, ApiError } from '@/lib/api'
import { isoToday } from '@/lib/format'
import { CLOSING_REASONS } from '@/lib/labels'
import type { Batch } from '@/lib/types'
import { handleApiError } from './util'

export function CloseBatchDialog({ open, onOpenChange, batch }: { open: boolean; onOpenChange: (o: boolean) => void; batch: Batch }) {
  const qc = useQueryClient()
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { end_date: isoToday(), closing_reason: 'sold', notes: '' },
  })
  const close = useMutation<Batch, ApiError, Record<string, string>>({
    mutationFn: (body) => api.post(`batches/${batch.id}/close/`, body),
    onSuccess: () => {
      qc.invalidateQueries()
      toast.success(`Lot ${batch.code} clôturé`)
    },
  })
  const submit = handleSubmit(async (v) => {
    try {
      await close.mutateAsync(v)
      onOpenChange(false)
    } catch (e) {
      handleApiError(e, setError, ['end_date', 'closing_reason', 'notes'])
    }
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Clôturer le lot ${batch.code}`}
      description="Le lot passe en historique : plus aucune saisie journalière ne sera possible."
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={submit} loading={isSubmitting}>Clôturer</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Date de clôture" error={errors.end_date?.message}>
          <Input type="date" {...register('end_date')} />
        </Field>
        <Field label="Motif">
          <Select {...register('closing_reason')}>
            {CLOSING_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </Select>
        </Field>
        <Field label="Commentaire">
          <Textarea rows={2} {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
