import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useFarm } from '@/context/farm'
import { api, ApiError } from '@/lib/api'
import { enqueue } from '@/lib/offline'
import type {
  AgendaItem,
  AuditEntry,
  Batch,
  BatchPerformance,
  Building,
  DailyLog,
  Dashboard,
  Employee,
  LedgerLine,
  FinanceSummary,
  HealthEvent,
  Member,
  Organization,
  Paginated,
  Profitability,
  ReproductionEvent,
  Species,
  StockItem,
  StockMovement,
  Transaction,
} from '@/lib/types'

type Params = Record<string, string | number | boolean | undefined | null>

/** Liste d'une ressource de la ferme courante. */
export function useFarmList<T>(resource: string, params: Params = {}, enabled = true) {
  const { farmId } = useFarm()
  return useQuery({
    queryKey: [resource, farmId, params],
    queryFn: () => api.get<Paginated<T>>(`${resource}/`, { farm: farmId, page_size: 500, ...params }),
    enabled: !!farmId && enabled,
    select: (d) => d.results,
  })
}

export const useBuildings = (params?: Params) => useFarmList<Building>('buildings', params)
export const useBatches = (params?: Params) => useFarmList<Batch>('batches', params)
export const useDailyLogs = (params?: Params, enabled = true) => useFarmList<DailyLog>('daily-logs', params, enabled)
export const useHealthEvents = (params?: Params) => useFarmList<HealthEvent>('health-events', params)
export const useReproEvents = (params?: Params) => useFarmList<ReproductionEvent>('reproduction-events', params)
export const useStockItems = (params?: Params) => useFarmList<StockItem>('stock-items', params)
export const useStockMovements = (params?: Params) => useFarmList<StockMovement>('stock-movements', params)
export const useTransactions = (params?: Params) => useFarmList<Transaction>('transactions', params)
export const useEmployees = (params?: Params) => useFarmList<Employee>('employees', params)

export function useProfitability() {
  const { farmId } = useFarm()
  return useQuery({
    queryKey: ['performance', 'profitability', farmId],
    queryFn: () => api.get<Profitability[]>('analytics/profitability/', { farm: farmId }),
    enabled: !!farmId,
  })
}

export function useSpecies() {
  return useQuery({
    queryKey: ['species'],
    queryFn: () => api.get<Species[]>('species/'),
    staleTime: Infinity,
  })
}

export function useBatch(id?: string) {
  return useQuery({ queryKey: ['batches', 'detail', id], queryFn: () => api.get<Batch>(`batches/${id}/`), enabled: !!id })
}

export function useBatchLedger(id?: string, enabled = true) {
  return useQuery({
    queryKey: ['performance', 'ledger', id],
    queryFn: () => api.get<LedgerLine[]>(`analytics/batches/${id}/ledger/`),
    enabled: !!id && enabled,
  })
}

export function useBatchPerformance(id?: string) {
  return useQuery({
    queryKey: ['performance', id],
    queryFn: () => api.get<BatchPerformance>(`analytics/batches/${id}/`),
    enabled: !!id,
  })
}

export function useDashboard(days: number) {
  const { farmId } = useFarm()
  return useQuery({
    queryKey: ['dashboard', farmId, days],
    queryFn: () => api.get<Dashboard>('analytics/dashboard/', { farm: farmId, days }),
    enabled: !!farmId,
    placeholderData: (prev) => prev,
  })
}

export function useAgenda() {
  const { farmId } = useFarm()
  return useQuery({
    queryKey: ['agenda', farmId],
    queryFn: () => api.get<AgendaItem[]>('analytics/agenda/', { farm: farmId }),
    enabled: !!farmId,
  })
}

export function useFinanceSummary(params: Params = {}) {
  const { farmId } = useFarm()
  return useQuery({
    queryKey: ['transactions', 'summary', farmId, params],
    queryFn: () => api.get<FinanceSummary>('transactions/summary/', { farm: farmId, ...params }),
    enabled: !!farmId,
  })
}

export function useOrganizations() {
  return useQuery({
    queryKey: ['organizations'],
    queryFn: () => api.get<Paginated<Organization>>('organizations/'),
    select: (d) => d.results,
  })
}

export function useMembers(orgId?: string) {
  return useQuery({
    queryKey: ['members', orgId],
    queryFn: () => api.get<Member[]>(`organizations/${orgId}/members/`),
    enabled: !!orgId,
  })
}

export function useAuditLog(params: Params = {}) {
  return useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => api.get<Paginated<AuditEntry>>('audit-logs/', { page_size: 100, ...params }),
  })
}

/** Toutes les clés invalidées après une écriture (les KPI dépendent de tout). */
const DEPENDENT: QueryKey[] = [['dashboard'], ['performance'], ['agenda'], ['farms']]

export function useSave<TBody, TResult = unknown>(
  resource: string,
  opts: {
    invalidate?: string[]
    success?: string
    id?: string
    /** Autorise la mise en file d'attente hors ligne des créations. */
    offline?: { label: (body: TBody) => string; ref?: (body: TBody) => string }
  } = {},
) {
  const qc = useQueryClient()
  return useMutation<TResult, ApiError, TBody>({
    mutationFn: async (body) => {
      if (opts.id) return api.patch<TResult>(`${resource}/${opts.id}/`, body)
      try {
        return await api.post<TResult>(`${resource}/`, body)
      } catch (e) {
        if (opts.offline && e instanceof ApiError && e.status === 0) {
          await enqueue({
            path: `${resource}/`,
            body: body as Record<string, unknown>,
            label: opts.offline.label(body),
            ref: opts.offline.ref?.(body),
          })
          toast.info('Hors ligne : saisie conservée sur l’appareil', {
            description: 'Elle sera envoyée automatiquement au retour du réseau.',
          })
          return { ...(body as object), offline: true } as TResult
        }
        throw e
      }
    },
    onSuccess: (result) => {
      if ((result as { offline?: boolean })?.offline) return
      for (const key of [resource, 'transactions', ...(opts.invalidate ?? [])]) qc.invalidateQueries({ queryKey: [key] })
      for (const key of DEPENDENT) qc.invalidateQueries({ queryKey: key })
      if (opts.success) toast.success(opts.success)
    },
  })
}

export function useRemove(resource: string, opts: { invalidate?: string[]; success?: string } = {}) {
  const qc = useQueryClient()
  return useMutation<void, ApiError, string>({
    mutationFn: (id) => api.delete(`${resource}/${id}/`),
    onSuccess: () => {
      for (const key of [resource, ...(opts.invalidate ?? [])]) qc.invalidateQueries({ queryKey: [key] })
      for (const key of DEPENDENT) qc.invalidateQueries({ queryKey: key })
      toast.success(opts.success ?? 'Élément supprimé')
    },
    onError: (e) => toast.error(e.message),
  })
}
