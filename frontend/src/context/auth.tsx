import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, setAuthLostHandler, tokens } from '@/lib/api'
import type { User } from '@/lib/types'

export interface RegisterPayload {
  email: string
  password: string
  first_name: string
  last_name?: string
  organization_name: string
  farm_name: string
  farm_location?: string
  currency?: string
}

interface AuthState {
  user: User | null
  status: 'loading' | 'authenticated' | 'anonymous'
  login: (email: string, password: string) => Promise<void>
  register: (payload: RegisterPayload) => Promise<void>
  logout: () => Promise<void>
  setUser: (user: User) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<AuthState['status']>(tokens.access ? 'loading' : 'anonymous')

  const reset = useCallback(() => {
    tokens.clear()
    setUser(null)
    setStatus('anonymous')
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    setAuthLostHandler(reset)
    if (!tokens.access) return
    api
      .get<User>('auth/me/')
      .then((me) => {
        setUser(me)
        setStatus('authenticated')
      })
      .catch(reset)
  }, [reset])

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.post<{ access: string; refresh: string }>('auth/login/', { email, password })
    tokens.set(data.access, data.refresh)
    const me = await api.get<User>('auth/me/')
    setUser(me)
    setStatus('authenticated')
  }, [])

  const register = useCallback(async (payload: RegisterPayload) => {
    const data = await api.post<{ access: string; refresh: string; user: User }>('auth/register/', payload)
    tokens.set(data.access, data.refresh)
    setUser(data.user)
    setStatus('authenticated')
  }, [])

  const logout = useCallback(async () => {
    const refresh = tokens.refresh
    if (refresh) await api.post('auth/logout/', { refresh }).catch(() => undefined)
    reset()
  }, [reset])

  const value = useMemo(
    () => ({ user, status, login, register, logout, setUser }),
    [user, status, login, register, logout],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider')
  return ctx
}
