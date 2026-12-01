/**
 * File d'attente hors ligne : les saisies terrain faites sans réseau sont conservées
 * dans IndexedDB puis rejouées automatiquement au retour de la connexion.
 */
import { createStore, get, set } from 'idb-keyval'
import { api, ApiError } from './api'

export interface PendingWrite {
  id: string
  createdAt: string
  path: string
  body: Record<string, unknown>
  label: string
  /** Identifiant métier (ex. lot) pour l'affichage de l'état. */
  ref?: string
  error?: string
}

const store = createStore('agritrack', 'offline')
const KEY = 'queue'
let queue: PendingWrite[] = []
let loaded = false
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((l) => l())

async function persist() {
  try {
    await set(KEY, queue, store)
  } catch {
    /* IndexedDB indisponible : la file reste en mémoire */
  }
  emit()
}

export async function loadQueue() {
  if (loaded) return
  loaded = true
  try {
    queue = ((await get(KEY, store)) as PendingWrite[] | undefined) ?? []
  } catch {
    queue = []
  }
  emit()
}

export const offlineQueue = {
  subscribe(cb: () => void) {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  snapshot: () => queue,
}

export async function enqueue(item: Omit<PendingWrite, 'id' | 'createdAt'>) {
  queue = [...queue, { ...item, id: crypto.randomUUID(), createdAt: new Date().toISOString() }]
  await persist()
}

export async function discard(id: string) {
  queue = queue.filter((q) => q.id !== id)
  await persist()
}

let flushing: Promise<{ synced: number; failed: number }> | null = null

/** Rejoue la file dans l'ordre. Les rejets métier (4xx) restent visibles avec leur erreur. */
export function flushQueue(): Promise<{ synced: number; failed: number }> {
  flushing ??= (async () => {
    let synced = 0
    let failed = 0
    for (const item of [...queue]) {
      if (item.error) {
        failed++
        continue
      }
      try {
        await api.post(item.path, item.body)
        queue = queue.filter((q) => q.id !== item.id)
        synced++
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) break // toujours hors ligne
        queue = queue.map((q) => (q.id === item.id ? { ...q, error: (e as Error).message } : q))
        failed++
      }
      await persist()
    }
    return { synced, failed }
  })().finally(() => {
    flushing = null
  })
  return flushing
}

export async function retry(id: string) {
  queue = queue.map((q) => (q.id === id ? { ...q, error: undefined } : q))
  await persist()
  return flushQueue()
}
