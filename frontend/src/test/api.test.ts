import { describe, expect, it } from 'vitest'
import { ApiError, buildUrl } from '@/lib/api'

describe('ApiError', () => {
  it('extrait le message et les erreurs de champs DRF', () => {
    const err = new ApiError(400, { code: ['Ce code de lot est déjà utilisé.'], name: ['Requis'] })
    expect(err.message).toBe('Ce code de lot est déjà utilisé.')
    expect(err.fieldErrors).toEqual({ code: 'Ce code de lot est déjà utilisé.', name: 'Requis' })
  })

  it('gère les erreurs réseau et serveur', () => {
    expect(new ApiError(0, null).message).toMatch(/injoignable/)
    expect(new ApiError(500, 'boom').message).toMatch(/serveur/)
    expect(new ApiError(400, { detail: 'Ce lot est clôturé.' }).message).toBe('Ce lot est clôturé.')
  })
})

describe('buildUrl', () => {
  it('ignore les paramètres vides', () => {
    expect(buildUrl('batches/', { farm: 'abc', status: '', page: undefined })).toBe('/api/batches/?farm=abc')
  })
})
