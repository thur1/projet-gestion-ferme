import { ArrowRight, Building2, CircleCheck, ClipboardPen, Layers, Package, Sparkles, Users } from 'lucide-react'
import { useAssistant } from '@/components/assistant'
import { Button } from '@/components/ui/button'
import { Link } from 'react-router'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/feedback'
import { useFarm } from '@/context/farm'
import { useStockItems } from '@/hooks/api'
import { cn } from '@/lib/cn'

/** Parcours de démarrage affiché tant que la ferme n'est pas opérationnelle. */
export function Onboarding({ hasLogs }: { hasLogs: boolean }) {
  const { farm, can } = useFarm()
  const { data: items = [] } = useStockItems()
  const assistant = useAssistant()
  if (!farm || !can('manager')) return null
  const steps = [
    { done: farm.buildings_count > 0, title: 'Déclarer un bâtiment', text: 'Poulailler, porcherie, étable… avec sa capacité.', to: '/batiments?nouveau=1', icon: Building2 },
    { done: farm.active_batches > 0, title: 'Créer un premier lot', text: 'Espèce, effectif et date d’entrée.', to: '/lots?nouveau=1', icon: Layers },
    { done: hasLogs, title: 'Faire la première saisie', text: 'Mortalité, aliment, production du jour.', to: '/saisie', icon: ClipboardPen },
    { done: items.length > 0, title: 'Référencer vos stocks', text: 'Aliments et produits vétérinaires suivis automatiquement.', to: '/stocks?nouveau=article', icon: Package },
    { done: false, title: 'Inviter votre équipe', text: 'Opérateurs pour la saisie terrain, lecteurs pour le suivi.', to: '/parametres?tab=membres', icon: Users, optional: true },
  ]
  const required = steps.filter((s) => !s.optional)
  const completed = required.filter((s) => s.done).length
  if (completed === required.length) return null

  return (
    <Card className="mb-4 overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border bg-gradient-to-r from-primary-soft/80 to-transparent px-5 py-4 sm:flex-row sm:items-center">
        <div className="flex-1">
          <h2 className="text-[15px] font-semibold">Bien démarrer avec {farm.name}</h2>
          <p className="text-[13px] text-muted">Quelques étapes pour obtenir vos premiers indicateurs.</p>
        </div>
        <Button size="sm" variant="soft" onClick={assistant.open}>
          <Sparkles /> Décrire ma ferme à l’assistant IA
        </Button>
        <div className="w-full sm:w-48">
          <p className="mb-1 text-right text-xs font-medium text-muted">{completed}/{required.length} étapes</p>
          <Progress value={(completed / required.length) * 100} />
        </div>
      </div>
      <ul className="grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-5">
        {steps.map((s) => (
          <li key={s.title}>
            <Link to={s.to} className={cn('group flex h-full gap-3 p-4 transition hover:bg-surface-2', s.done && 'opacity-60')}>
              {s.done ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" /> : <s.icon className="mt-0.5 size-5 shrink-0 text-primary" />}
              <div>
                <p className={cn('text-[13.5px] font-medium', s.done && 'line-through')}>{s.title}</p>
                <p className="mt-0.5 text-xs text-muted">{s.text}</p>
                {!s.done && <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">Commencer <ArrowRight className="size-3 transition group-hover:translate-x-0.5" /></span>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
