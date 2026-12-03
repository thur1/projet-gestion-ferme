import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { useAuth } from '@/context/auth'
import { ApiError } from '@/lib/api'
import { AuthLayout } from './AuthLayout'

const schema = z.object({
  email: z.string().email('Adresse e-mail invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
})
type Values = z.infer<typeof schema>

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState(false)
  const { register, handleSubmit, setValue, formState } = useForm<Values>({ resolver: zodResolver(schema) })

  const submit = handleSubmit(async ({ email, password }) => {
    setError(null)
    try {
      await login(email, password)
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true })
    } catch (e) {
      setError(e instanceof ApiError && e.status === 401 ? 'E-mail ou mot de passe incorrect.' : (e as Error).message)
    }
  })

  return (
    <AuthLayout>
      <h2 className="text-2xl font-semibold tracking-tight">Connexion</h2>
      <p className="mt-1.5 text-sm text-muted">Heureux de vous revoir. Accédez à votre exploitation.</p>

      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        <Field label="Adresse e-mail" htmlFor="email" error={formState.errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="vous@exploitation.fr" {...register('email')} aria-invalid={!!formState.errors.email} />
        </Field>
        <Field label="Mot de passe" htmlFor="password" error={formState.errors.password?.message}>
          <div className="relative">
            <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="pr-10" {...register('password')} aria-invalid={!!formState.errors.password} />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute inset-y-0 right-3 text-subtle hover:text-fg" aria-label={show ? 'Masquer' : 'Afficher'}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </Field>
        {error && <p className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger" role="alert">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
          Se connecter
        </Button>
      </form>

      <div className="mt-6 rounded-xl border border-dashed border-border bg-surface px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted">
            <Sparkles className="mr-1 inline size-3.5 text-accent" />
            Compte de démonstration
          </p>
          <button
            type="button"
            className="text-[13px] font-semibold text-primary hover:underline"
            onClick={() => {
              setValue('email', 'demo@agritrack.fr')
              setValue('password', 'Demo2026!')
            }}
          >
            Remplir
          </button>
        </div>
      </div>

      <p className="mt-8 text-center text-sm text-muted">
        Nouvelle exploitation ?{' '}
        <Link to="/inscription" className="font-semibold text-primary hover:underline">
          Créer un compte
        </Link>
      </p>
    </AuthLayout>
  )
}
