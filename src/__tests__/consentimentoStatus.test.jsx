import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import theme from '../theme'

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-123' } }),
  AuthProvider: ({ children }) => children,
}))

vi.mock('../services/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}))

// Overlays fora do escopo do teste (cada um tem a sua própria suíte)
vi.mock('../components/onboarding/TutorialOnboarding', () => ({ default: () => null }))
vi.mock('../components/consent/CookieConsentBanner', () => ({ default: () => null }))
vi.mock('../components/pwa/PWAInstallBanner', () => ({ default: () => null }))
vi.mock('../components/pwa/OfflinePage', () => ({ default: () => null }))

import api from '../services/api'
import { AppContent } from '../App'

const renderApp = () => render(
  <ThemeProvider theme={theme}>
    <MemoryRouter initialEntries={['/dashboard']}>
      <AppContent><div>conteudo</div></AppContent>
    </MemoryRouter>
  </ThemeProvider>
)

const status = (data) => ({ data: { versaoTermos: '2.0', versaoPrivacidade: '2.0', ...data } })

// Espera a busca do status terminar antes de afirmar ausência do modal
const esperarStatus = () => waitFor(() => expect(api.get).toHaveBeenCalledWith('/conta/consentimento/status'))

describe('regressão: decisão do aceite pelo status do consentimento (B6, fortunai#71)', () => {
  beforeEach(() => {
    // reset (não clear): descarta filas *Once não consumidas, que vazariam para o teste seguinte
    vi.resetAllMocks()
  })

  it('pendente: true pede novo aceite', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' }))
    renderApp()

    expect(await screen.findByTestId('consentimento-titulo')).toHaveTextContent('Termos e Política atualizados')
  })

  // Estado que o backend atual não produz (pendente implica consentido false); fail-closed:
  // basta um dos dois campos indicar pendência para pedir o aceite.
  it('pendente: true pede aceite mesmo se consentido vier true', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: true, pendente: true, versaoTermosAceita: '1.0' }))
    renderApp()

    expect(await screen.findByTestId('consentimento-titulo')).toBeInTheDocument()
  })

  it('pendente: false com consentido: true não pede aceite', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: true, pendente: false, versaoTermosAceita: '2.0' }))
    renderApp()

    await esperarStatus()
    await Promise.resolve()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
  })

  it('nunca aceitou (pendente: false, consentido: false) ainda pede aceite', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: false, pendente: false, versaoTermosAceita: null }))
    renderApp()

    expect(await screen.findByTestId('consentimento-titulo')).toBeInTheDocument()
  })

  it('backend sem o campo pendente: decide por consentido (false → pede)', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: false }))
    renderApp()

    expect(await screen.findByTestId('consentimento-titulo')).toBeInTheDocument()
  })

  it('backend sem o campo pendente: decide por consentido (true → não pede)', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: true }))
    renderApp()

    await esperarStatus()
    await Promise.resolve()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
  })

  it('400 VERSAO_CONSENTIMENTO_INVALIDA mostra a mensagem e recarrega o status uma vez', async () => {
    api.get
      .mockResolvedValueOnce(status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' }))
      .mockResolvedValueOnce(status({ consentido: true, pendente: false, versaoTermosAceita: '2.0' }))
    api.post.mockRejectedValueOnce({
      response: { status: 400, data: { erro: 'VERSAO_CONSENTIMENTO_INVALIDA' } },
    })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    expect(api.get).toHaveBeenNthCalledWith(2, '/conta/consentimento/status')
    expect(api.post).toHaveBeenCalledTimes(1)
    // Status recarregado diz que não há mais pendência → modal fecha, sem loop
    await waitFor(() => expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument())
  })

  // '3.0' difere das constantes do bundle (2.0): prova que o POST usa a versão do status
  it('aceite grava as versões vigentes devolvidas pelo status', async () => {
    api.get.mockResolvedValueOnce(status({
      consentido: false, pendente: true, versaoTermos: '3.0', versaoPrivacidade: '3.1', versaoTermosAceita: '2.0',
    }))
    api.post.mockResolvedValueOnce({ data: {} })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    expect(api.post).toHaveBeenCalledWith('/conta/consentimento', { versaoTermos: '3.0', versaoPrivacidade: '3.1' })
    await waitFor(() => expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument())
  })

  it('status sem as versões: aceite grava as constantes do bundle', async () => {
    api.get.mockResolvedValueOnce({ data: { consentido: false } })
    api.post.mockResolvedValueOnce({ data: {} })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    expect(api.post).toHaveBeenCalledWith('/conta/consentimento', { versaoTermos: '2.0', versaoPrivacidade: '2.0' })
  })

  it('400 repetido recarrega o status uma vez por clique, sem laço', async () => {
    const pendenteV1 = status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' })
    api.get.mockResolvedValue(pendenteV1)
    api.post.mockRejectedValue({
      response: { status: 400, data: { erro: 'VERSAO_CONSENTIMENTO_INVALIDA' } },
    })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))

    // Espera estabilizar: nenhuma busca extra sem novo clique
    await new Promise((r) => setTimeout(r, 50))
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('400 com o status ainda pendente mantém o modal com a mensagem específica', async () => {
    const pendenteV1 = status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' })
    api.get.mockResolvedValueOnce(pendenteV1).mockResolvedValueOnce(pendenteV1)
    api.post.mockRejectedValueOnce({
      response: { status: 400, data: { erro: 'VERSAO_CONSENTIMENTO_INVALIDA' } },
    })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    expect(await screen.findByText(
      'A versão dos Termos de Uso ou da Política de Privacidade mudou. Recarregue a página para ler a versão vigente e aceitar de novo.'
    )).toBeInTheDocument()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    expect(api.post).toHaveBeenCalledTimes(1)
  })
})
