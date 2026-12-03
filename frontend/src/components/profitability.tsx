import { Layers, TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router'
import { COST_COLORS } from '@/components/costs'
import { SpeciesIcon } from '@/components/species'
import { Badge } from '@/components/ui/badge'
import { Card, CardHeader } from '@/components/ui/card'
import { EmptyState, Skeleton } from '@/components/ui/feedback'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useFarm } from '@/context/farm'
import { useProfitability } from '@/hooks/api'
import { cn } from '@/lib/cn'
import { money, moneyShort } from '@/lib/format'

const FAMILIES = [
  { key: 'animals', label: 'Animaux' },
  { key: 'feed', label: 'Aliment' },
  { key: 'health', label: 'Santé' },
  { key: 'labor', label: 'Main-d’œuvre' },
  { key: 'other', label: 'Autres' },
] as const

/** Compte de résultat analytique de chaque lot : recettes, coûts par famille, résultat. */
export function ProfitabilityTable() {
  const { currency } = useFarm()
  const navigate = useNavigate()
  const { data = [], isLoading } = useProfitability()
  const totals = data.reduce(
    (acc, r) => ({ income: acc.income + r.income, expense: acc.expense + r.expense, margin: acc.margin + r.margin }),
    { income: 0, expense: 0, margin: 0 },
  )
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Rentabilité par lot"
        description="Tous les coûts imputés à chaque lot : achat, aliment et soins consommés (valorisés au prix d’achat), paye du personnel, autres charges."
      />
      <div className="mt-3">
        {isLoading ? (
          <div className="p-5"><Skeleton className="h-48" /></div>
        ) : data.length === 0 ? (
          <EmptyState icon={Layers} title="Aucun lot" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Lot</Th>
                <Th align="right">Recettes</Th>
                {FAMILIES.map((f) => <Th key={f.key} align="right">{f.label}</Th>)}
                <Th align="right">Coûts totaux</Th>
                <Th align="right">Résultat</Th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => {
                const cost = Object.fromEntries(r.costs.map((c) => [c.key, c.amount]))
                return (
                  <Tr key={r.batch} onClick={() => navigate(`/lots/${r.batch}`)}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <SpeciesIcon category={r.species_category} size="sm" />
                        <div>
                          <p className="flex items-center gap-2 font-semibold">
                            {r.code}
                            {r.status === 'closed' && <Badge>Clôturé</Badge>}
                            {r.unpriced.length > 0 && <span title="Consommations sans prix : coût incomplet"><TriangleAlert className="size-3.5 text-warning" /></span>}
                          </p>
                          <p className="text-xs text-muted">{r.name || r.species_name}</p>
                        </div>
                      </div>
                    </Td>
                    <Td align="right" className="text-success">{moneyShort(r.income, currency)}</Td>
                    {FAMILIES.map((f) => (
                      <Td key={f.key} align="right" className={cn(!cost[f.key] && 'text-subtle')}>
                        {cost[f.key] ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-1.5 rounded-full" style={{ background: COST_COLORS[f.key] }} />
                            <span title={money(cost[f.key], currency)}>{moneyShort(cost[f.key], currency)}</span>
                          </span>
                        ) : '—'}
                      </Td>
                    ))}
                    <Td align="right" className="font-medium">{moneyShort(r.expense, currency)}</Td>
                    <Td align="right" className={cn('font-semibold', r.margin < 0 ? 'text-danger' : 'text-success')}>{moneyShort(r.margin, currency)}</Td>
                  </Tr>
                )
              })}
              <tr className="bg-surface-2/70 font-semibold">
                <Td>Total des lots</Td>
                <Td align="right" className="text-success">{moneyShort(totals.income, currency)}</Td>
                {FAMILIES.map((f) => (
                  <Td key={f.key} align="right">{moneyShort(data.reduce((s, r) => s + (r.costs.find((c) => c.key === f.key)?.amount ?? 0), 0), currency)}</Td>
                ))}
                <Td align="right">{moneyShort(totals.expense, currency)}</Td>
                <Td align="right" className={totals.margin < 0 ? 'text-danger' : 'text-success'}>{moneyShort(totals.margin, currency)}</Td>
              </tr>
            </tbody>
          </Table>
        )}
      </div>
      <p className="border-t border-border px-5 py-3 text-xs text-subtle">
        Les charges non imputées à un lot (gérance, énergie, entretien…) restent dans le résultat de la ferme, pas dans celui des lots.
        Un lot en cours sans vente affiche un résultat provisoire négatif : ce sont ses coûts engagés.
      </p>
    </Card>
  )
}
