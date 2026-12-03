/** Client HTTP : JWT avec rafraîchissement transparent et erreurs typées. */

const BASE = (import.meta.env.VITE_API_URL ?? '/api').replace(/\/$/, '')
const ACCESS_KEY = 'agritrack.access'
const REFRESH_KEY = 'agritrack.refresh'

export const tokens = {
  get access() {
    return localStorage.getItem(ACCESS_KEY)
  },
  get refresh() {
    return localStorage.getItem(REFRESH_KEY)
  },
  set(access: string, refresh?: string) {
    localStorage.setItem(ACCESS_KEY, access)
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
  },
}

export class ApiError extends Error {
  status: number
  data: unknown
  fieldErrors: Record<string, string>

  constructor(status: number, data: unknown) {
    super(ApiError.messageFrom(status, data))
    this.status = status
    this.data = data
    this.fieldErrors = ApiError.fieldsFrom(data)
  }

  static flatten(value: unknown): string {
    if (Array.isArray(value)) return value.map(ApiError.flatten).join(' ')
    if (value && typeof value === 'object') return Object.values(value).map(ApiError.flatten).join(' ')
    return String(value ?? '')
  }

  static fieldsFrom(data: unknown): Record<string, string> {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, ApiError.flatten(v)]))
  }

  static messageFrom(status: number, data: unknown): string {
    if (status === 0) return 'Serveur injoignable. Vérifiez votre connexion.'
    if (status === 403) return ApiError.flatten((data as { detail?: string })?.detail) || 'Action non autorisée.'
    if (status === 404) return 'Élément introuvable.'
    if (status >= 500) return 'Erreur serveur. Réessayez dans un instant.'
    if (data && typeof data === 'object') {
      const d = data as Record<string, unknown>
      if (d.detail) return ApiError.flatten(d.detail)
      if (d.non_field_errors) return ApiError.flatten(d.non_field_errors)
      const first = Object.values(d)[0]
      if (first) return ApiError.flatten(first)
    }
    return 'Une erreur est survenue.'
  }
}

let refreshing: Promise<boolean> | null = null
let onAuthLost: () => void = () => {}
export function setAuthLostHandler(fn: () => void) {
  onAuthLost = fn
}

async function refreshAccess(): Promise<boolean> {
  const refresh = tokens.refresh
  if (!refresh) return false
  refreshing ??= fetch(`${BASE}/auth/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  })
    .then(async (res) => {
      if (!res.ok) return false
      const data = await res.json()
      tokens.set(data.access, data.refresh)
      return true
    })
    .catch(() => false)
    .finally(() => {
      setTimeout(() => (refreshing = null), 0)
    })
  return refreshing
}

type Params = Record<string, string | number | boolean | null | undefined>

export function buildUrl(path: string, params?: Params) {
  const url = `${BASE}/${path.replace(/^\//, '')}`
  if (!params) return url
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  }
  const s = qs.toString()
  return s ? `${url}?${s}` : url
}

async function request<T>(method: string, path: string, body?: unknown, params?: Params, retry = true): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (tokens.access) headers.Authorization = `Bearer ${tokens.access}`

  let res: Response
  try {
    res = await fetch(buildUrl(path, params), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, null)
  }

  if (res.status === 401 && retry && !path.startsWith('auth/login') && !path.startsWith('auth/register')) {
    if (await refreshAccess()) return request<T>(method, path, body, params, false)
    tokens.clear()
    onAuthLost()
  }
  if (res.status === 204 || res.status === 205) return undefined as T
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text()
  if (!res.ok) throw new ApiError(res.status, data)
  return data as T
}

export const api = {
  get: <T>(path: string, params?: Params) => request<T>('GET', path, undefined, params),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
}

/** Téléchargement authentifié d'un fichier (exports CSV). */
export async function download(path: string, params: Params, filename: string) {
  const go = () =>
    fetch(buildUrl(path, params), { headers: tokens.access ? { Authorization: `Bearer ${tokens.access}` } : {} })
  let res = await go()
  if (res.status === 401 && (await refreshAccess())) res = await go()
  if (!res.ok) throw new ApiError(res.status, null)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
