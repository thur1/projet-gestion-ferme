import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, CloudUpload, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuTrigger } from '@/components/ui/menu'
import { useOnline } from '@/hooks/theme'
import { cn } from '@/lib/cn'
import { relative } from '@/lib/format'
import { discard, flushQueue, loadQueue, offlineQueue, retry } from '@/lib/offline'

export function usePendingWrites() {
  return useSyncExternalStore(offlineQueue.subscribe, offlineQueue.snapshot)
}

/** Indicateur réseau + synchronisation automatique de la file hors ligne. */
export function OfflineSync() {
  const online = useOnline()
  const pending = usePendingWrites()
  const qc = useQueryClient()

  useEffect(() => {
    void loadQueue()
  }, [])

  useEffect(() => {
    if (!online || !pending.some((p) => !p.error)) return
    flushQueue().then(({ synced }) => {
      if (synced) {
        qc.invalidateQueries()
        toast.success(`${synced} saisie(s) hors ligne synchronisée(s)`)
      }
    })
  }, [online, pending, qc])

  if (online && pending.length === 0) return null
  const errors = pending.filter((p) => p.error).length

  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          className={cn(
            'focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold',
            errors ? 'bg-danger-soft text-danger' : online ? 'bg-info-soft text-info' : 'bg-warning-soft text-warning',
          )}
        >
          {online ? <CloudUpload className="size-3.5" /> : <CloudOff className="size-3.5" />}
          <span className={cn(pending.length > 0 && 'hidden sm:inline')}>{online ? '' : 'Hors ligne'}</span>
          {pending.length > 0 && <span className="tabular">{pending.length}<span className="hidden sm:inline"> en attente</span></span>}
        </button>
      </MenuTrigger>
      <MenuContent className="w-[min(360px,calc(100vw-24px))] p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold">{online ? 'Synchronisation' : 'Mode hors ligne'}</p>
          <p className="mt-0.5 text-xs text-muted">
            {online ? 'Les saisies en attente sont envoyées automatiquement.' : 'Continuez vos saisies : elles sont conservées sur cet appareil.'}
          </p>
        </div>
        <ul className="scrollbar-thin max-h-72 divide-y divide-border overflow-y-auto">
          {pending.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">Aucune saisie en attente.</li>}
          {pending.map((p) => (
            <li key={p.id} className="flex items-start gap-3 px-4 py-3">
              {p.error ? <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" /> : <CloudUpload className="mt-0.5 size-4 shrink-0 text-subtle" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{p.label}</p>
                <p className={cn('text-xs', p.error ? 'text-danger' : 'text-subtle')}>{p.error ?? `enregistrée ${relative(p.createdAt)}`}</p>
              </div>
              {p.error && (
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" className="size-7" aria-label="Réessayer" onClick={() => retry(p.id)}><RefreshCw /></Button>
                  <Button variant="ghost" size="icon" className="size-7 hover:text-danger" aria-label="Abandonner" onClick={() => discard(p.id)}><Trash2 /></Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {online && pending.some((p) => !p.error) && (
          <div className="border-t border-border p-2">
            <Button size="sm" variant="secondary" className="w-full" onClick={() => flushQueue().then(() => qc.invalidateQueries())}>
              <RefreshCw /> Synchroniser maintenant
            </Button>
          </div>
        )}
      </MenuContent>
    </Menu>
  )
}
