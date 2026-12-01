import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

/* Thème global partagé (une seule source de vérité : la classe `dark` sur <html>). */
const listeners = new Set<() => void>()
const isDark = () => document.documentElement.classList.contains('dark')

export function setTheme(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d1310' : '#0f2a1c')
  try {
    localStorage.setItem('agritrack.theme', dark ? 'dark' : 'light')
  } catch {
    /* stockage indisponible */
  }
  listeners.forEach((l) => l())
}

export function useTheme() {
  const dark = useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    isDark,
  )
  const toggle = useCallback(() => setTheme(!isDark()), [])
  return { dark, toggle }
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return online
}

/**
 * Ouvre un formulaire de création quand l'URL contient ?nouveau=… (palette de commandes, liens d'aide).
 * Le gestionnaire renvoie `false` s'il ne traite pas cette valeur : le paramètre reste alors disponible.
 */
export function useCreateParam(open: (value: string) => boolean | void) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const value = params.get('nouveau')
    if (value && open(value) !== false) {
      params.delete('nouveau')
      const qs = params.toString()
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
    }
  }, [open])
}
