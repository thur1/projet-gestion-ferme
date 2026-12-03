import { Download, HandCoins, Package, Pencil, Plus, Receipt, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useCreateParam } from '@/hooks/theme'
import { toast } from 'sonner'
import { Donut, MonthlyBars } from '@/components/charts/charts'
import { SaleForm } from '@/components/forms/SaleForm'
import { TransactionForm } from '@/components/forms/TransactionForm'
import { Kpi } from '@/components/kpi'
import { PageHeader } from '@/components/page'
import { ProfitabilityTable } from '@/components/profitability'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { EmptyState, Skeleton } from '@/components/ui/feedback'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { CHART_COLORS } from '@/components/charts/charts'
import { useFarm } from '@/context/farm'
import { useFinanceSummary, useRemove, useTransactions } from '@/hooks/api'
import { download } from '@/lib/api'
import { cn } from '@/lib/cn'
import { date, isoToday, money, num, moneyShort } from '@/lib/format'
import type { Transaction } from '@/lib/types'

const PERIODS = [
  { value: 30, label: '30 j' },
  { value: 90, label: '3 mois' },
  { value: 365, label: '12 mois' },
]

export default function FinancePage() {
  const { can, currency, farmId, farm, finance, full } = useFarm()
  const [days, setDays] = useState(90)
  const [kind, setKind] = useState<'all' | 'income' | 'expense'>('all')
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<Transaction | undefined>()
  const [open, setOpen] = useState(false)
  const since = isoToday(-days + 1)
  const { data: summary, isLoading: loadingSummary } = useFinanceSummary({ date__gte: since })
  const { data = [], isLoading } = useTransactions({ date__gte: since })
  const [selling, setSelling] = useState(false)
  const [view, setView] = useState<'lots' | 'operations'>('lots')
  useCreateParam(
    useCallback((v: string) => {
      if (v === 'vente') return setSelling(true)
      setEdit(undefined)
      setOpen(true)
    }, []),
  )
  const remove = useRemove('transactions', { success: 'Opération supprimée' })

  const expenses = (summary?.by_category ?? []).filter((c) => c.kind === 'expense')
  const rows = data.filter((t) => (kind === 'all' || t.kind === kind) && (!search || `${t.label} ${t.counterparty} ${t.batch_code}`.toLowerCase().includes(search.toLowerCase())))
  const marginRate = summary && summary.income ? (summary.margin / summary.income) * 100 : null

  if (!finance) {
    return <Card><EmptyState icon={Wallet} title="Accès aux finances non autorisé" description="Votre accès ne comprend pas les montants. Demandez-le à l’administrateur de l’exploitation." /></Card>
  }

  return (
    <>
      <PageHeader
        title="Finances"
        description="Recettes, charges et marge — par ferme, par catégorie et par lot."
        actions={
          <>
            <Segmented value={days} onChange={setDays} options={PERIODS} />
            {full && <Button variant="secondary" onClick={() => download('exports/operations.csv', { farm: farmId }, `operations-${farm?.code || 'ferme'}.csv`).catch((e) => toast.error(e.message))}>
              <Download /> Export
            </Button>}
            {can('manager') && <Button variant="secondary" onClick={() => setSelling(true)}><HandCoins /> Vente</Button>}
            {can('manager') && <Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Opération</Button>}
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Recettes" icon={TrendingUp} value={moneyShort(summary?.income, currency)} loading={loadingSummary} />
        <Kpi label="Dépenses" icon={TrendingDown} value={moneyShort(summary?.expense, currency)} loading={loadingSummary} />
        <Kpi label="Marge" icon={Wallet} value={moneyShort(summary?.margin, currency)} hint={marginRate !== null ? `${num(marginRate, 1)} % des recettes` : undefined} loading={loadingSummary} />
        <Kpi label="Opérations" icon={Receipt} value={data.length} loading={isLoading} />
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Recettes et dépenses mensuelles" />
          <div className="px-2 pb-3 pt-3">{summary ? <MonthlyBars data={summary.monthly} currency={currency} /> : <Skeleton className="m-3 h-60" />}</div>
        </Card>
        <Card>
          <CardHeader title="Structure des charges" />
          {expenses.length ? (
            <div className="px-5 pb-5">
              <Donut data={expenses.map((e) => ({ label: e.label, value: e.total }))} height={170} />
              <ul className="mt-3 space-y-2 text-[13px]">
                {expenses.slice(0, 6).map((e, i) => (
                  <li key={e.category} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-muted"><span className="size-2.5 rounded-sm" style={{ background: CHART_COLORS[i % 5] }} />{e.label}</span>
                    <span className="font-medium tabular">{money(e.total, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className="px-5 py-10 text-center text-sm text-muted">Aucune dépense sur la période.</p>}
        </Card>
      </div>
      <Segmented
        className="mb-4"
        value={view}
        onChange={setView}
        options={[{ value: 'lots', label: 'Rentabilité par lot' }, { value: 'operations', label: 'Opérations' }]}
      />
      {view === 'lots' ? (
        <ProfitabilityTable />
      ) : (
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center">
          <Segmented value={kind} onChange={setKind} options={[{ value: 'all', label: 'Toutes' }, { value: 'income', label: 'Recettes' }, { value: 'expense', label: 'Dépenses' }]} />
          <div className="flex-1" />
          <Input placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} className="sm:max-w-xs" />
        </div>
        {isLoading ? <div className="p-5"><Skeleton className="h-60" /></div> : rows.length === 0 ? (
          <EmptyState icon={Receipt} title="Aucune opération" />
        ) : (
          <Table>
            <thead><tr><Th>Date</Th><Th>Libellé</Th><Th>Catégorie</Th><Th>Lot</Th><Th>Tiers</Th><Th align="right">Montant</Th><Th /></tr></thead>
            <tbody>
              {rows.map((t) => (
                <Tr key={t.id}>
                  <Td>{date(t.date)}</Td>
                  <Td>
                    <p className="font-medium">{t.label}</p>
                    {(t.reference || t.animals_out) && (
                      <p className="text-xs text-muted">{[t.animals_out && `${num(t.animals_out)} têtes sorties du lot`, t.reference].filter(Boolean).join(' · ')}</p>
                    )}
                  </Td>
                  <Td><Badge tone={t.kind === 'income' ? 'success' : 'neutral'}>{t.category_label}</Badge></Td>
                  <Td>{t.batch_code ?? (t.origin === 'payroll' ? <span className="text-xs text-subtle">Trésorerie (paye)</span> : '—')}</Td>
                  <Td className="text-muted">{t.counterparty || '—'}</Td>
                  <Td align="right" className={cn('font-semibold', t.kind === 'income' && 'text-success')}>
                    {t.kind === 'income' ? '+' : '−'} {money(t.amount, currency, 2)}
                  </Td>
                  <Td align="right">
                    {can('manager') && !t.is_automatic && (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(t); setOpen(true) }}><Pencil /></Button>
                        <Confirm title="Supprimer cette opération ?" onConfirm={() => remove.mutateAsync(t.id)} trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Supprimer" onClick={o}><Trash2 /></Button>} />
                      </div>
                    )}
                    {t.is_automatic && (
                      <span title="Opération automatique : se modifie depuis sa source" className="inline-flex items-center gap-1 text-xs text-subtle">
                        <Package className="size-3.5" /> {t.origin_label}
                      </span>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      )}
      <TransactionForm open={open} onOpenChange={setOpen} tx={edit} />
      <SaleForm open={selling} onOpenChange={setSelling} />
    </>
  )
}
