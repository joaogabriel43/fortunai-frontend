import React from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'
import PlanoPage from '../PlanoPage'
import usePagamentosHabilitados from '../../hooks/usePagamentosHabilitados'
import { assinaturaService } from '../../services/assinaturaService'
import api from '../../services/api'

// Aqui o usePlano é o REAL: o que se conta são os GET em /plano/status.
vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../../hooks/usePagamentosHabilitados', () => ({ default: vi.fn() }))
vi.mock('../../services/assinaturaService', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, assinaturaService: { iniciar: vi.fn(), status: vi.fn(), cancelar: vi.fn(), ofertas: vi.fn() } }
})

const FREE = { data: { plano: 'FREE', isPremium: false, usos: {} } }
const consultasDoPlano = () => api.get.mock.calls.filter(([url]) => url === '/plano/status')

const renderPage = () => render(
  <ThemeProvider theme={theme}>
    <MemoryRouter initialEntries={['/plano']}><PlanoPage /></MemoryRouter>
  </ThemeProvider>,
)

beforeEach(() => {
  vi.resetAllMocks()
  usePagamentosHabilitados.mockReturnValue(true)
  assinaturaService.ofertas.mockResolvedValue({
    pagamentosHabilitados: true,
    ofertas: [{ ciclo: 'MENSAL', valor: 19.9 }, { ciclo: 'ANUAL', valor: 199 }],
  })
})

describe('regressão: "Tentar de novo" sem retorno visual aceitava cliques repetidos', () => {
  it('clique duplo faz exatamente 1 GET a mais em /plano/status e trava o botão até a resposta', async () => {
    let responder
    api.get
      .mockRejectedValueOnce(new Error('rede'))
      .mockImplementationOnce(() => new Promise((resolve) => { responder = resolve }))
    renderPage()
    const botao = await screen.findByRole('button', { name: 'Tentar de novo' })
    expect(consultasDoPlano()).toHaveLength(1)

    await userEvent.dblClick(botao)

    expect(consultasDoPlano()).toHaveLength(2)
    expect(botao).toBeDisabled()

    await act(async () => { responder(FREE) })
    expect(await screen.findByRole('button', { name: /^Assinar mensal/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument()
    expect(consultasDoPlano()).toHaveLength(2)
  })

  it('nova falha: o botão volta a aceitar clique', async () => {
    api.get.mockRejectedValue(new Error('rede'))
    renderPage()
    const botao = await screen.findByRole('button', { name: 'Tentar de novo' })
    await userEvent.click(botao)
    await waitFor(() => expect(consultasDoPlano()).toHaveLength(2))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeEnabled())
  })
})

describe('regressão: com /plano/status falhando a tela dizia "Plano atual: FREE"', () => {
  it('status falhou: nenhum dos dois chips de plano aparece', async () => {
    api.get.mockRejectedValue(new Error('rede'))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar seu plano agora.')
    expect(screen.queryByText(/Plano atual:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Seu plano atual')).not.toBeInTheDocument()
  })

  it('status respondeu FREE: os dois chips aparecem', async () => {
    api.get.mockResolvedValue(FREE)
    renderPage()
    expect(await screen.findByText('Plano atual: FREE')).toBeInTheDocument()
    expect(screen.getByText('Seu plano atual')).toBeInTheDocument()
  })

  it('status ainda carregando: nenhum dos dois chips', () => {
    api.get.mockImplementation(() => new Promise(() => {}))
    renderPage()
    expect(screen.queryByText(/Plano atual:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Seu plano atual')).not.toBeInTheDocument()
  })
})

describe('regressão: plano velho ao voltar do Mercado Pago pelo bfcache', () => {
  const pageshow = (persisted) => {
    const evento = new Event('pageshow')
    Object.defineProperty(evento, 'persisted', { value: persisted })
    act(() => { window.dispatchEvent(evento) })
  }

  it('pageshow com persisted consulta /plano/status de novo e mostra o plano novo', async () => {
    api.get
      .mockResolvedValueOnce(FREE)
      .mockResolvedValue({ data: { plano: 'PREMIUM', isPremium: true, usos: {} } })
    renderPage()
    expect(await screen.findByText('Plano atual: FREE')).toBeInTheDocument()
    expect(consultasDoPlano()).toHaveLength(1)

    pageshow(true)

    expect(await screen.findByText('Plano atual: PREMIUM')).toBeInTheDocument()
    expect(consultasDoPlano()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /^Assinar/ })).not.toBeInTheDocument()
  })

  it('pageshow sem persisted (carga normal) não consulta de novo', async () => {
    api.get.mockResolvedValue(FREE)
    renderPage()
    expect(await screen.findByText('Plano atual: FREE')).toBeInTheDocument()
    pageshow(false)
    expect(consultasDoPlano()).toHaveLength(1)
  })
})
