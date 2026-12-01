import { format, formatDistanceToNowStrict, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'

const nf = (opts: Intl.NumberFormatOptions = {}) => new Intl.NumberFormat('fr-FR', opts)

export function num(value: number | string | null | undefined, digits = 0): string {
  if (value === null || value === undefined || value === '') return '—'
  const n = typeof value === 'string' ? Number(value) : value
  if (Number.isNaN(n)) return '—'
  return nf({ maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n)
}

export function compact(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return nf({ notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return '—'
  return `${num(value, digits)} %`
}

export function money(value: number | string | null | undefined, currency = 'EUR', digits = 0): string {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  try {
    return nf({ style: 'currency', currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)
  } catch {
    return `${num(n, digits)} ${currency}`
  }
}

/** Montant pour un indicateur : format court au-delà du million (ex. 6,98 M FCFA). */
export function moneyShort(value: number | string | null | undefined, currency = 'EUR'): string {
  if (value === null || value === undefined || value === '') return '—'
  const n = Number(value)
  if (Math.abs(n) < 1_000_000) return money(n, currency)
  try {
    return nf({ style: 'currency', currency, notation: 'compact', maximumFractionDigits: 2 }).format(n)
  } catch {
    return `${compact(n)} ${currency}`
  }
}

/** Symbole usuel d'une devise (ex. XAF → FCFA, EUR → €). */
export function currencySymbol(code: string): string {
  try {
    return nf({ style: 'currency', currency: code }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code
  } catch {
    return code
  }
}

export function toDate(value: string | Date): Date {
  return typeof value === 'string' ? parseISO(value) : value
}

export function date(value: string | Date | null | undefined, pattern = 'd MMM yyyy'): string {
  if (!value) return '—'
  return format(toDate(value), pattern, { locale: fr })
}

export function shortDate(value: string | Date | null | undefined): string {
  return date(value, 'dd/MM/yyyy')
}

export function relative(value: string | Date | null | undefined): string {
  if (!value) return '—'
  return formatDistanceToNowStrict(toDate(value), { locale: fr, addSuffix: true })
}

export function daysAgo(value: string | null | undefined): string {
  if (!value) return 'jamais'
  const d = Math.round((toDate(isoToday()).getTime() - toDate(value).getTime()) / 86_400_000)
  if (d <= 0) return "aujourd'hui"
  if (d === 1) return 'hier'
  return `il y a ${d} jours`
}

export function isoToday(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return format(d, 'yyyy-MM-dd')
}

export function delta(current: number, previous: number): number | null {
  if (!previous) return null
  return ((current - previous) / Math.abs(previous)) * 100
}
