import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import theme from '../theme'

// Usuário mutável: permite simular troca de conta entre renders
const auth = vi.hoisted(() => ({ user: { id: 'user-123' } }))

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => auth,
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

const arvore = () => (
  <ThemeProvider theme={theme}>
    <MemoryRouter initialEntries={['/dashboard']}>
      <AppContent><div>conteudo</div></AppContent>
    </MemoryRouter>
  </ThemeProvider>
)
const renderApp = () => render(arvore())

const status = (data) => ({ data: { versaoTermos: '2.0', versaoPrivacidade: '2.0', ...data } })

// O texto exato do 400 é do modal (muda no PR #25); as duas versões citam a "versão vigente"
const MSG_VERSAO = /versão vigente/
const MSG_GENERICA = 'Não foi possível registrar seu consentimento. Tente novamente.'
const ERRO_VERSAO = { response: { status: 400, data: { erro: 'VERSAO_CONSENTIMENTO_INVALIDA' } } }

// Espera a busca do status terminar antes de afirmar ausência do modal
const esperarStatus = () => waitFor(() => expect(api.get).toHaveBeenCalledWith('/conta/consentimento/status'))
const estabilizar = () => new Promise((r) => setTimeout(r, 50))
/** Promise controlada pelo teste, para segurar a releitura do status no meio. */
const adiada = () => {
  let resolver
  const promise = new Promise((resolve) => { resolver = resolve })
  return { promise, resolver }
}

const aceitar = () => {
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))
}

describe('regressão: decisão do aceite pelo status do consentimento (B6, fortunai#71)', () => {
  beforeEach(() => {
    // reset (não clear): descarta filas *Once não consumidas, que vazariam para o teste seguinte
    vi.resetAllMocks()
    auth.user = { id: 'user-123' }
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
    api.post.mockRejectedValueOnce(ERRO_VERSAO)
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()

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
    aceitar()

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1))
    expect(api.post).toHaveBeenCalledWith('/conta/consentimento', { versaoTermos: '3.0', versaoPrivacidade: '3.1' })
    await waitFor(() => expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument())
  })

  // Invertido na rodada de revisão do PR #26: antes travava o fail-open (aceite gravado com as
  // constantes do bundle sem o servidor dizer qual versão vale). Agora: sem versão, sem modal e sem POST.
  it('status sem as versões: não abre o modal nem grava aceite (fail-closed)', async () => {
    api.get.mockResolvedValueOnce({ data: { consentido: false } })
    renderApp()

    await esperarStatus()
    await estabilizar()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('status com versão em string vazia: não abre o modal nem grava aceite', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: false, pendente: true, versaoTermos: '' }))
    renderApp()

    await esperarStatus()
    await estabilizar()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('GET do status com 500: libera o uso, sem modal e sem POST', async () => {
    api.get.mockRejectedValueOnce({ response: { status: 500, data: {} } })
    renderApp()

    await esperarStatus()
    await estabilizar()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('400 repetido recarrega o status uma vez por clique, sem laço', async () => {
    const pendenteV1 = status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' })
    api.get.mockResolvedValue(pendenteV1)
    api.post.mockRejectedValue(ERRO_VERSAO)
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))

    // Espera estabilizar: nenhuma busca extra sem novo clique
    await estabilizar()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  it('400 com o status ainda pendente mantém o modal com a mensagem específica', async () => {
    const pendenteV1 = status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' })
    api.get.mockResolvedValueOnce(pendenteV1).mockResolvedValueOnce(pendenteV1)
    api.post.mockRejectedValueOnce(ERRO_VERSAO)
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()

    expect(await screen.findByText(MSG_VERSAO)).toBeInTheDocument()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    expect(api.post).toHaveBeenCalledTimes(1)
  })

  // Corrida do 400: o aceite marcado valia para o texto antigo. Durante a releitura do status a caixa
  // fica desmarcada e "Aceitar" desabilitado; o novo aceite exige marcar de novo sobre o texto 2.1.
  it('400 VERSAO e status relido em 2.1: durante a releitura o aceite fica desmarcado e travado; depois envia 2.1', async () => {
    const releitura = adiada()
    api.get
      .mockResolvedValueOnce(status({ consentido: false, pendente: true, versaoTermosAceita: '1.0' }))
      .mockReturnValueOnce(releitura.promise)
    api.post.mockRejectedValueOnce(ERRO_VERSAO).mockResolvedValueOnce({ data: {} })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()

    expect(await screen.findByText(MSG_VERSAO)).toBeInTheDocument()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    // Releitura no ar
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Aceitando…' })).toBeDisabled()

    releitura.resolver(status({ consentido: false, pendente: true, versaoTermos: '2.1', versaoPrivacidade: '2.1' }))

    expect(await screen.findByText(/Termos de Uso — versão 2\.1/)).toBeInTheDocument()
    expect(screen.getByText(/Política de Privacidade — versão 2\.1/)).toBeInTheDocument()
    expect(screen.getByText(MSG_VERSAO)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Aceitar e continuar' })).toBeDisabled())
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(api.post).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar e continuar' }))
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2))
    expect(api.post).toHaveBeenLastCalledWith('/conta/consentimento', { versaoTermos: '2.1', versaoPrivacidade: '2.1' })
    await waitFor(() => expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument())
  })

  it('400 de validação (error/fields) mostra a mensagem genérica e não relê o status', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: false, pendente: true }))
    api.post.mockRejectedValueOnce({
      response: { status: 400, data: { error: 'Validation failed', fields: { versaoTermos: 'obrigatório' } } },
    })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()

    expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
    await estabilizar()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('POST com 500 mostra a mensagem genérica e não relê o status', async () => {
    api.get.mockResolvedValueOnce(status({ consentido: false, pendente: true }))
    api.post.mockRejectedValueOnce({ response: { status: 500, data: {} } })
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()

    expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
    await estabilizar()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('troca de usuário: a resposta atrasada do usuário anterior não abre o modal do novo', async () => {
    let resolverA
    api.get
      .mockReturnValueOnce(new Promise((r) => { resolverA = r }))
      .mockResolvedValueOnce(status({ consentido: true, pendente: false }))
    auth.user = { id: 'user-A' }
    const { rerender } = renderApp()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(1))

    auth.user = { id: 'user-B' }
    rerender(arvore())
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))

    resolverA(status({ consentido: false, pendente: true }))
    await estabilizar()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
  })

  it('troca de usuário durante a releitura do 400: a resposta do usuário anterior é descartada', async () => {
    const releituraA = adiada()
    api.get
      .mockResolvedValueOnce(status({ consentido: false, pendente: true }))
      .mockReturnValueOnce(releituraA.promise)
      .mockResolvedValueOnce(status({ consentido: true, pendente: false }))
    api.post.mockRejectedValueOnce(ERRO_VERSAO)
    auth.user = { id: 'user-A' }
    const { rerender } = renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))

    auth.user = { id: 'user-B' }
    rerender(arvore())
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3))
    await estabilizar()

    releituraA.resolver(status({ consentido: false, pendente: true }))
    await estabilizar()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
  })

  it('logout durante a releitura do 400: a resposta não reabre o modal', async () => {
    const releituraA = adiada()
    api.get
      .mockResolvedValueOnce(status({ consentido: false, pendente: true }))
      .mockReturnValueOnce(releituraA.promise)
    api.post.mockRejectedValueOnce(ERRO_VERSAO)
    const { rerender } = renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))

    auth.user = null
    rerender(arvore())
    await waitFor(() => expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument())

    releituraA.resolver(status({ consentido: false, pendente: true }))
    await estabilizar()
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
  })

  it.each([
    ['status sem as versões', () => api.get.mockResolvedValueOnce({ data: { consentido: false, pendente: true } })],
    ['GET com 500', () => api.get.mockRejectedValueOnce({ response: { status: 500, data: {} } })],
  ])('releitura do 400 sem status válido (%s): mensagem genérica, nada de "versão vigente"', async (_nome, releitura) => {
    api.get.mockResolvedValueOnce(status({ consentido: false, pendente: true }))
    releitura()
    api.post.mockRejectedValueOnce(ERRO_VERSAO)
    renderApp()

    await screen.findByTestId('consentimento-titulo')
    aceitar()

    expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
    expect(screen.queryByText(MSG_VERSAO)).not.toBeInTheDocument()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
  })
})
