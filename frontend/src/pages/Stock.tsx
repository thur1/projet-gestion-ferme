import { ArrowDownLeft, ArrowUpRight, Boxes, Package, PackagePlus, Pencil, Plus, Scale, Trash2, TriangleAlert } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useCreateParam } from '@/hooks/theme'
import { MovementForm, StockItemForm } from '@/components/forms/StockForms'
import { Kpi } from '@/components/kpi'
import { PageHeader } from '@/components/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Confirm } from '@/components/ui/confirm'
import { EmptyState, Progress, Skeleton } from '@/components/ui/feedback'
import { Input, Select } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Table, Td, Th, Tr } from '@/components/ui/table'
import { useFarm } from '@/context/farm'
import { useRemove, useStockItems, useStockMovements } from '@/hooks/api'
import { cn } from '@/lib/cn'
import { date, money, num, moneyShort } from '@/lib/format'
import { SPECIES_META, STOCK_CATEGORIES } from '@/lib/labels'
import type { StockItem } from '@/lib/types'

function Items({ onMove }: { onMove: (id: string, kind: 'in' | 'out' | 'adjustment') => void }) {
  const { can: canRole, currency, full, finance } = useFarm()
  const can = (r: Parameters<typeof canRole>[0]) => canRole(r) && (r !== 'manager' || full)
  const { data = [], isLoading } = useStockItems()
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<StockItem | undefined>()
  const [open, setOpen] = useState(false)
  useCreateParam(
    useCallback((v: string) => {
      if (v !== 'article') return false
      setEdit(undefined)
      setOpen(true)
    }, []),
  )
  const rows = data.filter((i) => (!category || i.category === category) && (!search || i.name.toLowerCase().includes(search.toLowerCase())))
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row">
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="sm:w-56">
          <option value="">Toutes catégories</option>
          {STOCK_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </Select>
        <Input placeholder="Rechercher un article…" value={search} onChange={(e) => setSearch(e.target.value)} className="sm:max-w-xs" />
        <div className="flex-1" />
        {can('manager') && <Button variant="secondary" onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Article</Button>}
      </div>
      {isLoading ? <div className="p-5"><Skeleton className="h-60" /></div> : rows.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Aucun article en stock"
          description="Référencez vos aliments, médicaments, vaccins et consommables, avec la quantité disponible et leur prix. Les livraisons s’ajoutent ensuite via « Mouvement », et les saisies journalières décomptent l’aliment automatiquement."
          action={can('manager') && <Button onClick={() => { setEdit(undefined); setOpen(true) }}><Plus /> Ajouter un article</Button>}
        />
      ) : (
        <Table>
          <thead><tr><Th>Article</Th><Th>Catégorie</Th><Th align="right">En stock</Th><Th className="w-40">Niveau</Th><Th align="right">Coût moyen</Th><Th align="right">Valeur</Th><Th /></tr></thead>
          <tbody>
            {rows.map((i) => {
              const q = Number(i.quantity)
              const threshold = Number(i.reorder_level)
              const level = threshold ? Math.min(100, (q / (threshold * 3)) * 100) : 100
              return (
                <Tr key={i.id} className={cn(!i.is_active && 'opacity-60')}>
                  <Td>
                    <p className="font-medium">{i.name}</p>
                    <p className="text-xs text-muted">
                      {[i.target_category && `Pour : ${SPECIES_META[i.target_category].label.toLowerCase()}`, i.supplier].filter(Boolean).join(' · ')}
                    </p>
                    {(Number(i.avg_unit_cost) === 0 || i.unpriced_outflows > 0) && (
                      <button
                        onClick={() => { setEdit(i); setOpen(true) }}
                        disabled={!can('manager')}
                        className="mt-1 inline-flex items-center gap-1 text-left text-xs font-medium text-warning hover:underline"
                      >
                        <TriangleAlert className="size-3.5 shrink-0" />
                        {i.unpriced_outflows > 0
                          ? `${num(i.unpriced_outflows, 2)} ${i.unit} consommés sans prix : coût absent des lots`
                          : 'Prix d’achat inconnu'}
                        {can('manager') && ' · renseigner'}
                      </button>
                    )}
                  </Td>
                  <Td className="text-muted">{i.category_label}</Td>
                  <Td align="right" className="font-semibold">
                    {num(i.quantity, 2)} <span className="font-normal text-subtle">{i.unit}</span>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <Progress value={level} tone={i.is_low ? (q <= 0 ? 'danger' : 'warning') : 'success'} />
                      {i.is_low && <TriangleAlert className={cn('size-4 shrink-0', q <= 0 ? 'text-danger' : 'text-warning')} />}
                    </div>
                  </Td>
                  <Td align="right" className="text-muted">{finance ? money(i.avg_unit_cost, currency, 2) : '—'}</Td>
                  <Td align="right">{finance ? money(i.stock_value, currency) : '—'}</Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      {can('worker') && (
                        <>
                          {full && <Button variant="ghost" size="icon" className="size-8" aria-label="Entrée" title="Entrée" onClick={() => onMove(i.id, 'in')}><ArrowDownLeft /></Button>}
                          <Button variant="ghost" size="icon" className="size-8" aria-label="Sortie" title="Sortie" onClick={() => onMove(i.id, 'out')}><ArrowUpRight /></Button>
                          {full && <Button variant="ghost" size="icon" className="size-8" aria-label="Inventaire" title="Inventaire" onClick={() => onMove(i.id, 'adjustment')}><Scale /></Button>}
                        </>
                      )}
                      {can('manager') && <Button variant="ghost" size="icon" className="size-8" aria-label="Modifier" onClick={() => { setEdit(i); setOpen(true) }}><Pencil /></Button>}
                    </div>
                  </Td>
                </Tr>
              )
            })}
          </tbody>
        </Table>
      )}
      <StockItemForm open={open} onOpenChange={setOpen} item={edit} />
    </Card>
  )
}

function Movements() {
  const { can, currency } = useFarm()
  const { data = [], isLoading } = useStockMovements()
  const remove = useRemove('stock-movements', { invalidate: ['stock-items', 'transactions'], success: 'Mouvement annulé' })
  const tone = { in: 'success', out: 'info', loss: 'danger', adjustment: 'neutral' } as const
  return (
    <Card className="overflow-hidden">
      {isLoading ? <div className="p-5"><Skeleton className="h-60" /></div> : data.length === 0 ? (
        <EmptyState icon={Boxes} title="Aucun mouvement" />
      ) : (
        <Table>
          <thead><tr><Th>Date</Th><Th>Article</Th><Th>Type</Th><Th align="right">Variation</Th><Th align="right">Valeur</Th><Th>Lot</Th><Th>Origine</Th><Th /></tr></thead>
          <tbody>
            {data.map((m) => {
              const d = Number(m.delta)
              return (
                <Tr key={m.id}>
                  <Td>{date(m.date)}</Td>
                  <Td className="font-medium">{m.item_name}</Td>
                  <Td><Badge tone={tone[m.kind]}>{m.kind_label}</Badge></Td>
                  <Td align="right" className={cn('font-semibold', d > 0 ? 'text-success' : d < 0 ? 'text-fg' : 'text-muted')}>
                    {d > 0 ? '+' : ''}{num(d, 2)} <span className="font-normal text-subtle">{m.item_unit}</span>
                  </Td>
                  <Td align="right" className="text-muted">{m.total_cost ? money(m.total_cost, currency) : '—'}</Td>
                  <Td>{m.batch_code ?? '—'}</Td>
                  <Td className="max-w-[240px] truncate text-muted">
                    {m.source === 'daily_log' ? 'Saisie journalière' : m.source === 'health_event' ? 'Soin / vaccination' : m.reason || m.reference || 'Manuel'}
                    {m.recorded_by && <span className="text-subtle"> · {m.recorded_by}</span>}
                  </Td>
                  <Td align="right">
                    {can('manager') && m.source === 'manual' && (
                      <Confirm
                        title="Annuler ce mouvement ?"
                        description="Le stock sera recalculé et la dépense éventuellement associée supprimée."
                        confirmLabel="Annuler le mouvement"
                        onConfirm={() => remove.mutateAsync(m.id)}
                        trigger={(o) => <Button variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Annuler" onClick={o}><Trash2 /></Button>}
                      />
                    )}
                  </Td>
                </Tr>
              )
            })}
          </tbody>
        </Table>
      )}
    </Card>
  )
}

export default function StockPage() {
  const { can, currency, full, finance } = useFarm()
  const { data: items = [], isLoading } = useStockItems({ is_active: true })
  const [tab, setTab] = useState<'items' | 'movements'>('items')
  const [move, setMove] = useState<{ open: boolean; item?: string; kind: 'in' | 'out' | 'adjustment' }>({ open: false, kind: 'in' })

  useCreateParam(
    useCallback((v: string) => {
      if (v === 'article') return false
      setMove({ open: true, kind: full ? 'in' : 'out' })
    }, [full]),
  )
  const value = items.reduce((s, i) => s + Number(i.stock_value), 0)
  const low = items.filter((i) => i.is_low)
  const feedKg = items.filter((i) => i.category === 'feed' && i.unit === 'kg').reduce((s, i) => s + Number(i.quantity), 0)

  return (
    <>
      <PageHeader
        title="Stocks"
        description="Aliments, produits vétérinaires et consommables — valorisés au coût moyen pondéré."
        actions={can('worker') && <Button onClick={() => setMove({ open: true, kind: full ? 'in' : 'out' })}><PackagePlus /> Mouvement</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Kpi label="Valeur du stock" icon={Boxes} value={finance ? moneyShort(value, currency) : '—'} loading={isLoading} />
        <Kpi label="Articles suivis" icon={Package} value={items.length} loading={isLoading} />
        <Kpi label="Sous le seuil" icon={TriangleAlert} value={low.length} hint={low.slice(0, 2).map((i) => i.name).join(', ')} loading={isLoading} />
        <Kpi label="Aliments disponibles" icon={Package} value={num(feedKg / 1000, 1)} unit="t" loading={isLoading} />
      </div>
      <Segmented className="mb-4" value={tab} onChange={setTab} options={[{ value: 'items', label: 'Articles' }, { value: 'movements', label: 'Mouvements' }]} />
      {tab === 'items' ? <Items onMove={(item, kind) => setMove({ open: true, item, kind })} /> : <Movements />}
      <MovementForm open={move.open} onOpenChange={(open) => setMove((m) => ({ ...m, open }))} itemId={move.item} defaultKind={move.kind} />
    </>
  )
}
