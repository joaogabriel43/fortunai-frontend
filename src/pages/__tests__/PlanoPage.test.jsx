import React from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'
import PlanoPage from '../PlanoPage'
import usePlano from '../../hooks/usePlano'

// Mock usePlano hook
vi.mock('../../hooks/usePlano', () => ({
  default: vi.fn(),
}))

const mockFreeUser = () => usePlano.mockReturnValue({
  plano: 'FREE',
  isPremium: false,
  isLimitado: vi.fn(() => false),
  getUso: vi.fn(() => null),
  loading: false,
})

const mockPremiumUser = () => usePlano.mockReturnValue({
  plano: 'PREMIUM',
  isPremium: true,
  isLimitado: vi.fn(() => false),
  getUso: vi.fn(() => null),
  loading: false,
})

beforeEach(() => {
  mockFreeUser()
})

const renderPage = () =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={['/plano']}>
        <Routes>
          <Route path="/plano" element={<PlanoPage />} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>
  )

describe('PlanoPage', () => {
  it('renderiza título "Escolha seu plano"', () => {
    renderPage()
    expect(screen.getByText(/Escolha seu plano/i)).toBeInTheDocument()
  })

  it('mostra tabela Free vs Premium com dois cards', () => {
    renderPage()
    expect(screen.getByText(/Gratuito/i)).toBeInTheDocument()
    expect(screen.queryByText(/R\$ 19/i)).not.toBeInTheDocument()
  })

  it('usuário FREE vê que a contratação está indisponível', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: /Começar Premium/i })).not.toBeInTheDocument()
    expect(screen.getByText('Contratação indisponível')).toBeInTheDocument()
  })

  it('usuário PREMIUM vê badge "Plano ativo"', () => {
    mockPremiumUser()
    renderPage()
    const items = screen.getAllByText(/Plano ativo/i)
    expect(items.length).toBeGreaterThanOrEqual(1)
  })
})
