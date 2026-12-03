import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Kpi } from '@/components/kpi'
import { Segmented } from '@/components/ui/segmented'

describe('Kpi', () => {
  it('affiche la valeur et une variation favorable', () => {
    render(<Kpi label="Mortalité" value="0,4 %" deltaPct={-12} goodWhen="down" />)
    expect(screen.getByText('Mortalité')).toBeInTheDocument()
    expect(screen.getByText('0,4 %')).toBeInTheDocument()
    expect(screen.getByText(/12/).className).toMatch(/success/)
  })
})

describe('Segmented', () => {
  it('notifie le changement de sélection', async () => {
    const onChange = vi.fn()
    render(<Segmented value="a" onChange={onChange} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B', count: 3 }]} />)
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('tab', { name: /B/ }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
})
