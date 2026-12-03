import { History, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '@/components/page'
import { Card } from '@/components/ui/card'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useAuditLog } from '@/hooks/api'
import { ApiError } from '@/lib/api'
import { cn } from '@/lib/cn'
import { date, relative } from '@/lib/format'
import type { AuditEntry } from '@/lib/types'

const ACTION = {
  create: { icon: Plus, tone: 'bg-success-soft text-success' },
  update: { icon: Pencil, tone: 'bg-info-soft text-info' },
  delete: { icon: Trash2, tone: 'bg-danger-soft text-danger' },
}

function Changes({ entry }: { entry: AuditEntry }) {
  if (entry.action !== 'update') return null
  const items = Object.entries(entry.changes).slice(0, 4) as [string, { from: unknown; to: unknown }][]
  if (!items.length) return null
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {items.map(([field, v]) => (
        <span key={field} className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11.5px] text-muted ring-1 ring-border">
          {field} : <s className="opacity-60">{String(v?.from ?? '∅')}</s> → <strong className="font-medium text-fg">{String(v?.to ?? '∅')}</strong>
        </span>
      ))}
    </div>
  )
}

export default function ActivityPage() {
  const [action, setAction] = useState<'' | 'create' | 'update' | 'delete'>('')
  const [search, setSearch] = useState('')
  const { data, isLoading, error } = useAuditLog({ action, search })
  const entries = data?.results ?? []

  return (
    <>
      <PageHeader title="Journal d’activité" description="Historique immuable de toutes les modifications, par utilisateur." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <Segmented value={action} onChange={setAction} options={[{ value: '', label: 'Tout' }, { value: 'create', label: 'Créations' }, { value: 'update', label: 'Modifications' }, { value: 'delete', label: 'Suppressions' }]} />
        <Input placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} className="sm:ml-auto sm:max-w-xs" />
      </div>
      {error ? (
        <ErrorState message={error instanceof ApiError && error.status === 403 ? 'Réservé aux gestionnaires.' : (error as Error).message} />
      ) : (
        <Card>
          {isLoading ? <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div> : entries.length === 0 ? (
            <EmptyState icon={History} title="Aucune activité" description="Seuls les propriétaires et gestionnaires voient le journal." />
          ) : (
            <ol className="relative px-5 py-4">
              {entries.map((e, i) => {
                const { icon: Icon, tone } = ACTION[e.action]
                return (
                  <li key={e.id} className="relative flex gap-4 pb-5 last:pb-0">
                    {i < entries.length - 1 && <span className="absolute left-[15px] top-9 h-[calc(100%-28px)] w-px bg-border" />}
                    <span className={cn('relative grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-surface', tone)}><Icon className="size-3.5" /></span>
                    <div className="min-w-0 flex-1 pt-1">
                      <p className="text-[13.5px]">
                        <strong className="font-semibold">{e.user_name ?? 'Système'}</strong>{' '}
                        <span className="text-muted">{e.action_label.toLowerCase()} ·</span> {e.model} <strong className="font-medium">{e.object_repr}</strong>
                      </p>
                      <p className="text-xs text-subtle" title={date(e.timestamp, 'dd/MM/yyyy HH:mm')}>
                        {relative(e.timestamp)}{e.farm_name && ` · ${e.farm_name}`}
                      </p>
                      <Changes entry={e} />
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </Card>
      )}
    </>
  )
}
