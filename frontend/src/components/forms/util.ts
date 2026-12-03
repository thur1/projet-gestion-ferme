import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api'

/** Reporte les erreurs de validation de l'API sur les champs du formulaire. */
export function handleApiError<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, fields: string[]) {
  if (err instanceof ApiError) {
    let mapped = false
    for (const [k, v] of Object.entries(err.fieldErrors)) {
      if (fields.includes(k)) {
        setError(k as Path<T>, { message: v })
        mapped = true
      }
    }
    if (!mapped) toast.error(err.message)
    return
  }
  toast.error((err as Error).message)
}

/** Nettoie un payload : chaînes vides → null pour les champs optionnels. */
export function clean<T extends Record<string, unknown>>(values: T, nullable: (keyof T)[]): T {
  const out = { ...values }
  for (const k of nullable) if (out[k] === '' || out[k] === undefined) (out as Record<string, unknown>)[k as string] = null
  return out
}
