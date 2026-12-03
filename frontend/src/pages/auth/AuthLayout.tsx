import { BarChart3, ShieldCheck, Stethoscope, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from '@/components/logo'

const POINTS = [
  { icon: BarChart3, title: 'KPI en temps réel', text: 'Mortalité, GMQ, indice de consommation, ponte, lait, marge par lot.' },
  { icon: Stethoscope, title: 'Traçabilité sanitaire', text: 'Registre complet, délais d’attente, rappels de vaccination.' },
  { icon: ShieldCheck, title: 'Multi-fermes & rôles', text: 'Chaque membre voit et fait ce que son rôle autorise. Tout est journalisé.' },
  { icon: WifiOff, title: 'Pensé pour le terrain', text: 'Saisie rapide sur mobile, installable, consultation hors ligne.' },
]

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-sidebar p-12 text-sidebar-fg lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -right-32 -top-32 size-[520px] rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[460px] rounded-full bg-amber-400/10 blur-3xl" />
        <Logo light />
        <div className="relative mt-auto max-w-lg">
          <p className="text-sm font-medium uppercase tracking-[0.14em] text-emerald-300/90">Gestion d’élevage</p>
          <h1 className="mt-3 text-[40px] font-semibold leading-[1.1] tracking-tight">
            Pilotez chaque lot, chaque bâtiment, chaque ferme.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-sidebar-muted">
            Volailles, porcs, bovins, petits ruminants, lapins, poissons : une seule plateforme pour suivre la
            performance technique et économique de votre exploitation.
          </p>
          <ul className="mt-10 grid grid-cols-2 gap-6">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon className="size-5 text-emerald-300" />
                <p className="mt-2 text-sm font-semibold">{title}</p>
                <p className="mt-1 text-[13px] leading-relaxed text-sidebar-muted">{text}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-sidebar-muted/70">© {new Date().getFullYear()} AgriTrack</p>
      </section>
      <section className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-[420px]">
          <Logo className="mb-10 lg:hidden" />
          {children}
        </div>
      </section>
    </div>
  )
}
