import { FlaskConical } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useAuth } from '@/context/auth'
import { useFarm } from '@/context/farm'

/** Signale clairement que les données affichées sont fictives (compte de démonstration). */
export function DemoBanner() {
  const { farm } = useFarm()
  const { logout } = useAuth()
  const navigate = useNavigate()
  if (!farm?.is_demo) return null
  return (
    <div className="border-b border-accent/20 bg-accent-soft">
      <div className="mx-auto flex max-w-[1400px] items-center gap-x-3 gap-y-1 px-4 py-2 text-[13px] sm:px-6 lg:px-8">
        <FlaskConical className="size-4 shrink-0 text-accent" />
        <p className="min-w-0 flex-1 text-fg/80">
          <strong className="font-semibold text-fg">Démonstration</strong>
          <span className="sm:hidden"> : données fictives.</span>
          <span className="hidden sm:inline">
            {' '}: bâtiments, lots, stocks et opérations sont fictifs et pré-remplis pour découvrir l’application. Un
            nouveau compte démarre avec une ferme vide.
          </span>
        </p>
        <button
          className="shrink-0 font-semibold text-accent underline-offset-2 hover:underline"
          onClick={async () => {
            await logout()
            navigate('/inscription')
          }}
        >
          <span className="sm:hidden">Créer mon compte →</span>
          <span className="hidden sm:inline">Créer mon exploitation →</span>
        </button>
      </div>
    </div>
  )
}
