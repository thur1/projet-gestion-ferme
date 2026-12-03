import { TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import { CHART_COLORS } from '@/components/charts/charts'
import { money, num } from '@/lib/format'
import type { BatchPerformance } from '@/lib/types'

export const COST_COLORS: Record<string, string> = {
  animals: CHART_COLORS[2],
  feed: CHART_COLORS[0],
  health: CHART_COLORS[3],
  labor: CHART_COLORS[1],
  other: CHART_COLORS[4],
}

/** Barre empilée + légende des coûts d'un lot par famille. */
export function CostBreakdown({ perf, currency }: { perf: BatchPerformance; currency: string }) {
  const total = perf.costs.reduce((s, c) => s + c.amount, 0)
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-fg/[0.07]">
        {total > 0 &&
          perf.costs.filter((c) => c.amount > 0).map((c) => (
            <div key={c.key} style={{ width: `${(c.amount / total) * 100}%`, background: COST_COLORS[c.key] }} title={c.label} />
          ))}
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {perf.costs.map((c) => (
          <li key={c.key} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2 text-muted">
              <span className="size-2.5 rounded-sm" style={{ background: COST_COLORS[c.key] }} />
              {c.label}
            </span>
            <span className="whitespace-nowrap tabular">
              {money(c.amount, currency)}
              <span className="ml-2 inline-block w-12 text-right text-xs text-subtle">{total ? `${num((c.amount / total) * 100, 0)} %` : '—'}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Avertit quand des consommations ont été enregistrées sans prix : leur coût manque dans la marge. */
export function UnpricedWarning({ perf }: { perf: BatchPerformance }) {
  if (!perf.unpriced.length) return null
  return (
    <div className="flex gap-3 rounded-xl bg-warning-soft px-3.5 py-3 text-[13px] text-warning">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-semibold">Coûts manquants : articles consommés sans prix d’achat</p>
        <p className="mt-0.5 text-fg/80">
          {perf.unpriced.map((u) => `${u.item} (${num(u.quantity, 2)} ${u.unit})`).join(', ')}. Leur coût n’est pas compté dans la
          marge.{' '}
          <Link to="/stocks" className="font-semibold text-warning underline underline-offset-2">Renseigner le prix dans Stocks</Link>
          {' '}: les sorties passées seront revalorisées.
        </p>
      </div>
    </div>
  )
}
