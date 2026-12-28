import React from 'react'
import { render, screen, within } from '@testing-library/react'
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

// Modo padrão: backend sem pagamentos para o usuário (upgrade por e-mail).
// Os pagamentos liberados ficam em PlanoPagePagamentos.test.jsx.
vi.mock('../../hooks/usePagamentosHabilitados', () => ({ default: () => false }))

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
    expect(screen.getByText('Gratuito')).toBeInTheDocument()
    expect(screen.getByText('Premium')).toBeInTheDocument()
  })

  describe('regressão: planos sem promessa ilimitada', () => {
    const itensDe = (lista) => within(lista).getAllByRole('listitem').map((item) => item.textContent)

    it('cada card lista exatamente os itens do plano', () => {
      renderPage()
      const [gratuito, premium] = screen.getAllByRole('list')
      expect(itensDe(gratuito)).toEqual([
        'Orçamento completo',
        'Metas financeiras',
        'Calculadoras FIRE e juros',
        '10 mensagens de IA por dia no chat',
        '3 análises de anomalias por mês',
        '2 otimizações de carteira por mês',
        '3 resumos inteligentes por mês',
        'Exportação em CSV',
      ])
      expect(itensDe(premium)).toEqual([
        'Tudo do Gratuito',
        'Até 50 mensagens de IA por dia no chat',
        'Até 30 análises de anomalias por mês',
        'Até 100 otimizações de carteira por mês',
        'Até 15 resumos inteligentes por mês',
        'Exportação em PDF',
        'Alertas de preço',
      ])
    })

    it('não promete nada ilimitado', () => {
      renderPage()
      expect(screen.queryByText(/ilimitad/i)).toBeNull()
    })
  })

  describe('regressão: preço fixo no frontend', () => {
    it('sem pagamentos liberados não mostra preço (o preço só vem de /ofertas)', () => {
      renderPage()
      expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
      expect(screen.getByText('cancele quando quiser')).toBeInTheDocument()
    })
  })

  it('usuário FREE vê botão "Começar Premium"', () => {
    renderPage()
    expect(screen.getByRole('button', { name: /Começar Premium/i })).toBeInTheDocument()
  })

  it('usuário PREMIUM vê badge "Plano ativo"', () => {
    mockPremiumUser()
    renderPage()
    const items = screen.getAllByText(/Plano ativo/i)
    expect(items.length).toBeGreaterThanOrEqual(1)
  })
})
