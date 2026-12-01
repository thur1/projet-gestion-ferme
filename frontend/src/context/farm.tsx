import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'
import type { Farm, Paginated, Role } from '@/lib/types'

const STORAGE_KEY = 'agritrack.farm'
const LEVEL: Record<Role, number> = { viewer: 1, worker: 2, manager: 3, owner: 4 }

interface FarmState {
  farms: Farm[]
  farm: Farm | null
  farmId: string
  isLoading: boolean
  select: (id: string) => void
  can: (role: Role) => boolean
  currency: string
}

const FarmContext = createContext<FarmState | null>(null)

export function FarmProvider({ children }: { children: ReactNode }) {
  const { data, isLoading } = useQuery({
    queryKey: ['farms'],
    queryFn: () => api.get<Paginated<Farm>>('farms/', { page_size: 200 }),
  })
  const farms = useMemo(() => data?.results ?? [], [data])
  const [selected, setSelected] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY))

  // Ferme choisie, ou la première accessible si le choix mémorisé n'existe plus.
  const farm = farms.find((f) => f.id === selected) ?? farms[0] ?? null

  const value = useMemo<FarmState>(
    () => ({
      farms,
      farm,
      farmId: farm?.id ?? '',
      isLoading,
      currency: farm?.currency ?? 'EUR',
      select: (id) => {
        localStorage.setItem(STORAGE_KEY, id)
        setSelected(id)
      },
      can: (role) => !!farm?.role && LEVEL[farm.role] >= LEVEL[role],
    }),
    [farms, farm, isLoading],
  )
  return <FarmContext.Provider value={value}>{children}</FarmContext.Provider>
}

export function useFarm() {
  const ctx = useContext(FarmContext)
  if (!ctx) throw new Error('useFarm doit être utilisé dans FarmProvider')
  return ctx
}
