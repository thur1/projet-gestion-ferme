import { describe, expect, it } from 'vitest'
import { currencySymbol, daysAgo, delta, isoToday, money, moneyShort, num, pct } from '@/lib/format'

const nbsp = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ')

describe('format', () => {
  it('formate les nombres à la française', () => {
    expect(nbsp(num(12345.678, 1))).toBe('12 345,7')
    expect(num(null)).toBe('—')
    expect(nbsp(pct(89.43))).toBe('89,4 %')
    expect(nbsp(money(1500, 'EUR'))).toBe('1 500 €')
  })

  it('calcule les variations', () => {
    expect(delta(110, 100)).toBeCloseTo(10)
    expect(delta(5, 0)).toBeNull()
  })

  it('exprime l’ancienneté en jours', () => {
    expect(daysAgo(isoToday())).toBe("aujourd'hui")
    expect(daysAgo(isoToday(-1))).toBe('hier')
    expect(daysAgo(isoToday(-4))).toBe('il y a 4 jours')
    expect(daysAgo(null)).toBe('jamais')
  })

  it('abrège les gros montants et affiche le symbole de devise', () => {
    expect(nbsp(moneyShort(6979379, 'XAF'))).toBe('6,98 M FCFA')
    expect(nbsp(moneyShort(84785, 'EUR'))).toBe('84 785 €')
    expect(currencySymbol('XAF')).toBe('FCFA')
    expect(currencySymbol('EUR')).toBe('€')
  })
})
