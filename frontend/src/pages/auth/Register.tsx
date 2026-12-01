import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field, Input, Select } from '@/components/ui/input'
import { useAuth } from '@/context/auth'
import { ApiError } from '@/lib/api'
import { CURRENCIES } from '@/lib/labels'
import { AuthLayout } from './AuthLayout'

const schema = z.object({
  first_name: z.string().min(1, 'Requis'),
  last_name: z.string().optional(),
  email: z.string().email('Adresse e-mail invalide'),
  password: z.string().min(8, '8 caractères minimum'),
  organization_name: z.string().min(2, 'Requis'),
  farm_name: z.string().min(2, 'Requis'),
  farm_location: z.string().optional(),
  currency: z.string(),
})
type Values = z.infer<typeof schema>

export default function RegisterPage() {
  const { register: signUp } = useAuth()
  const navigate = useNavigate()
  const [step, setStep] = useState<1 | 2>(1)
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, trigger, setError: setFieldError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currency: 'EUR' },
  })
  const e = formState.errors

  const submit = handleSubmit(async (values) => {
    setError(null)
    try {
      await signUp(values)
      navigate('/', { replace: true })
    } catch (err) {
      if (err instanceof ApiError) {
        for (const [k, v] of Object.entries(err.fieldErrors)) setFieldError(k as keyof Values, { message: v })
        if (err.fieldErrors.email || err.fieldErrors.password) setStep(1)
      }
      setError((err as Error).message)
    }
  })

  return (
    <AuthLayout>
      <div className="mb-8 flex items-center gap-2">
        {[1, 2].map((s) => (
          <span key={s} className={`h-1 flex-1 rounded-full ${s <= step ? 'bg-primary' : 'bg-fg/10'}`} />
        ))}
      </div>
      <h2 className="text-2xl font-semibold tracking-tight">{step === 1 ? 'Créer votre compte' : 'Votre exploitation'}</h2>
      <p className="mt-1.5 text-sm text-muted">
        {step === 1 ? 'Quelques informations pour commencer.' : 'Vous pourrez ajouter d’autres fermes et inviter votre équipe ensuite.'}
      </p>

      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        {step === 1 ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prénom" error={e.first_name?.message} required>
                <Input autoComplete="given-name" {...register('first_name')} aria-invalid={!!e.first_name} />
              </Field>
              <Field label="Nom">
                <Input autoComplete="family-name" {...register('last_name')} />
              </Field>
            </div>
            <Field label="Adresse e-mail" error={e.email?.message} required>
              <Input type="email" autoComplete="email" {...register('email')} aria-invalid={!!e.email} />
            </Field>
            <Field label="Mot de passe" error={e.password?.message} hint="8 caractères minimum, évitez les mots de passe courants." required>
              <Input type="password" autoComplete="new-password" {...register('password')} aria-invalid={!!e.password} />
            </Field>
            <Button
              size="lg"
              className="w-full"
              onClick={async () => {
                if (await trigger(['first_name', 'email', 'password'])) setStep(2)
              }}
            >
              Continuer
            </Button>
          </>
        ) : (
          <>
            <Field label="Nom de l’entreprise / organisation" error={e.organization_name?.message} required>
              <Input placeholder="EARL du Grand Pré" {...register('organization_name')} aria-invalid={!!e.organization_name} />
            </Field>
            <div className="grid grid-cols-[1fr_110px] gap-3">
              <Field label="Première ferme" error={e.farm_name?.message} required>
                <Input placeholder="Ferme principale" {...register('farm_name')} aria-invalid={!!e.farm_name} />
              </Field>
              <Field label="Devise">
                <Select {...register('currency')}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label="Localisation">
              <Input placeholder="Commune, région" {...register('farm_location')} />
            </Field>
            {error && <p className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger">{error}</p>}
            <div className="flex gap-3">
              <Button variant="secondary" size="lg" onClick={() => setStep(1)}>
                Retour
              </Button>
              <Button type="submit" size="lg" className="flex-1" loading={formState.isSubmitting}>
                Créer mon espace
              </Button>
            </div>
          </>
        )}
      </form>

      <p className="mt-8 text-center text-sm text-muted">
        Déjà inscrit ?{' '}
        <Link to="/connexion" className="font-semibold text-primary hover:underline">
          Se connecter
        </Link>
      </p>
    </AuthLayout>
  )
}
