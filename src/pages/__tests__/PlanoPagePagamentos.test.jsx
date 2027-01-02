import React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'
import PlanoPage from '../PlanoPage'
import usePlano from '../../hooks/usePlano'
import usePagamentosHabilitados from '../../hooks/usePagamentosHabilitados'
import { assinaturaService } from '../../services/assinaturaService'
import api from '../../services/api'

// O aceite dos termos (ConsentimentoModal) e a consulta da versão vigente falam direto com a api.
vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
// Este arquivo cobre os pagamentos LIBERADOS; PlanoPage.test.jsx cobre o padrão (upgrade por e-mail).
// A chave dupla (constante + /api/features) é testada em usePagamentosHabilitados.test.js.
vi.mock('../../hooks/usePlano', () => ({ default: vi.fn() }))
vi.mock('../../hooks/usePagamentosHabilitados', () => ({ default: vi.fn() }))
vi.mock('../../services/assinaturaService', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, assinaturaService: { iniciar: vi.fn(), status: vi.fn(), cancelar: vi.fn(), ofertas: vi.fn() } }
})

const erroHttp = (status, data) => Object.assign(new Error('http'), { response: { status, data } })
const OFERTAS = {
  pagamentosHabilitados: true,
  ofertas: [{ ciclo: 'MENSAL', valor: 19.9 }, { ciclo: 'ANUAL', valor: 199 }],
}

let locationOriginal
let assign

beforeEach(() => {
  // reset, não clear: clearAllMocks deixa a fila dos `...Once` e as implementações de pé, e uma
  // resposta não consumida vazaria para o teste seguinte. Por isso os padrões são refeitos aqui.
  vi.resetAllMocks()
  api.get.mockResolvedValue({
    data: { consentido: false, versaoTermos: '2.0', versaoPrivacidade: '2.1', pendente: true, versaoTermosAceita: '1.0' },
  })
  api.post.mockResolvedValue({ data: null })
  usePlano.mockReturnValue({ plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar: vi.fn() })
  usePagamentosHabilitados.mockReturnValue(true)
  assinaturaService.ofertas.mockResolvedValue(OFERTAS)
  assign = vi.fn()
  locationOriginal = window.location
  Object.defineProperty(window, 'location', { configurable: true, value: { ...locationOriginal, assign } })
})

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
})

const renderPage = () => render(
  <ThemeProvider theme={theme}>
    <MemoryRouter initialEntries={['/plano']}><PlanoPage /></MemoryRouter>
  </ThemeProvider>,
)

// formatBRL usa espaço não separável depois do "R$".
const MENSAL = /^Assinar mensal R\$\s19,90 \(cartão\)$/
const ANUAL = /^Assinar anual R\$\s199,00 \(Pix ou cartão\)$/
const MENSAL_SEM_PRECO = /^Assinar mensal \(cartão\)$/
const ANUAL_SEM_PRECO = /^Assinar anual \(Pix ou cartão\)$/

/** Espera as ofertas chegarem e o botão habilitar. */
const botaoPronto = async (nome) => {
  const botao = await screen.findByRole('button', { name: nome })
  await waitFor(() => expect(botao).toBeEnabled())
  return botao
}

describe('PlanoPage com pagamentos liberados', () => {
  it('mostra os dois botões com os preços de /ofertas no lugar do upgrade por e-mail', async () => {
    renderPage()
    expect(await botaoPronto(MENSAL)).toBeInTheDocument()
    expect(await botaoPronto(ANUAL)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Começar Premium/i })).not.toBeInTheDocument()
    expect(assinaturaService.ofertas).toHaveBeenCalledTimes(1)
  })

  it('usa o preço que o backend devolve, não um valor fixo', async () => {
    assinaturaService.ofertas.mockResolvedValue({
      pagamentosHabilitados: true,
      ofertas: [{ ciclo: 'MENSAL', valor: 24.9 }, { ciclo: 'ANUAL', valor: 249 }],
    })
    renderPage()
    expect(await botaoPronto(/^Assinar mensal R\$\s24,90/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Assinar anual R\$\s249,00/ })).toBeInTheDocument()
    expect(screen.getByText(/por mês · ou R\$\s249,00 por ano/)).toBeInTheDocument()
  })

  describe('regressão: preço fixo no frontend', () => {
    it('ofertas falhando: planos sem preço e sem botão ativo', async () => {
      assinaturaService.ofertas.mockRejectedValue(erroHttp(500))
      renderPage()
      expect(await screen.findByText(/Não foi possível carregar os preços agora/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: MENSAL_SEM_PRECO })).toBeDisabled()
      expect(screen.getByRole('button', { name: ANUAL_SEM_PRECO })).toBeDisabled()
      expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
      expect(screen.getByText('cancele quando quiser')).toBeInTheDocument()
    })
  })

  it('pagamentosHabilitados false em /ofertas: botões desabilitados com aviso', async () => {
    assinaturaService.ofertas.mockResolvedValue({ ...OFERTAS, pagamentosHabilitados: false })
    renderPage()
    expect(await screen.findByText(/indisponível no momento/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: MENSAL })).toBeDisabled()
    expect(screen.getByRole('button', { name: ANUAL })).toBeDisabled()
  })

  it('ciclo ausente em /ofertas: só aquele botão fica desabilitado', async () => {
    assinaturaService.ofertas.mockResolvedValue({ pagamentosHabilitados: true, ofertas: [{ ciclo: 'ANUAL', valor: 199 }] })
    renderPage()
    expect(await botaoPronto(ANUAL)).toBeEnabled()
    expect(screen.getByRole('button', { name: MENSAL_SEM_PRECO })).toBeDisabled()
    expect(screen.getByText(/^R\$\s199,00 por ano · cancele quando quiser$/)).toBeInTheDocument()
  })

  it('anual: pede o checkout com ciclo ANUAL e redireciona para a URL do backend', async () => {
    const url = 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc'
    assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: url })
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    await waitFor(() => expect(assign).toHaveBeenCalledWith(url))
    expect(assinaturaService.iniciar).toHaveBeenCalledWith('ANUAL')
  })

  it('mensal: usa o ciclo MENSAL', async () => {
    assinaturaService.iniciar.mockResolvedValue({ checkoutUrl: 'https://www.mercadopago.com.br/subscriptions/checkout?x=1' })
    renderPage()
    await userEvent.click(await botaoPronto(MENSAL))
    await waitFor(() => expect(assinaturaService.iniciar).toHaveBeenCalledWith('MENSAL'))
  })

  it('não redireciona para URL fora do Mercado Pago', async () => {
    assinaturaService.iniciar.mockResolvedValue({ checkoutUrl: 'https://evil.example.com/pagar' })
    renderPage()
    await userEvent.click(await botaoPronto(MENSAL))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir o pagamento agora. Tente novamente.')
    expect(assign).not.toHaveBeenCalled()
  })

  it.each([
    [erroHttp(409, { erro: 'ASSINATURA_VIGENTE' }), 'já tem uma assinatura em vigor'],
    // regressão: 409 de lock otimista não é "assinatura em vigor".
    [erroHttp(409, { erro: 'Conflito' }), 'Não foi possível abrir o pagamento agora. Tente novamente.'],
    [erroHttp(429), 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'],
    [erroHttp(503, { erro: 'PAGAMENTOS_DESABILITADOS' }), 'indisponível no momento'],
    [erroHttp(502, { erro: 'GATEWAY_INDISPONIVEL' }), 'O Mercado Pago não respondeu. Nada foi cobrado nem liberado.'],
  ])('mostra a mensagem certa para o erro %#', async (erro, trecho) => {
    assinaturaService.iniciar.mockRejectedValue(erro)
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    expect(await screen.findByRole('alert')).toHaveTextContent(trecho)
    // Botões voltam a ficar disponíveis para nova tentativa.
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
  })

  it('usuário Premium não vê os botões de assinatura', async () => {
    usePlano.mockReturnValue({ plano: 'PREMIUM', isPremium: true, isLimitado: vi.fn(), getUso: vi.fn(), loading: false })
    renderPage()
    await waitFor(() => expect(assinaturaService.ofertas).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /Assinar mensal/ })).not.toBeInTheDocument()
  })
})

describe('PlanoPage: 409 TERMOS_PENDENTES no checkout (fortunai#71)', () => {
  const URL_MP = 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc'
  const ERRO_TERMOS = 'Não foi possível confirmar o aceite dos termos. Tente novamente.'
  const termosPendentes = () => erroHttp(409, { erro: 'TERMOS_PENDENTES' })

  /** Abre o modal de aceite e devolve o resultado do render (para desmontar a tela). */
  const abrirModal = async () => {
    const tela = renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    await screen.findByTestId('consentimento-titulo')
    return tela
  }
  const aceitar = async () => {
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar e continuar' }))
  }

  it('abre o modal de aceite com a versão vigente, sem erro e sem redirecionar', async () => {
    assinaturaService.iniciar.mockRejectedValue(termosPendentes())
    await abrirModal()
    expect(api.get).toHaveBeenCalledWith('/conta/consentimento/status')
    expect(screen.getByText(/Termos de Uso — versão 2[.]0/)).toBeInTheDocument()
    expect(screen.getByText(/Política de Privacidade — versão 2[.]1/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(assign).not.toHaveBeenCalled()
  })

  it('aceite grava a versão vigente e refaz o checkout uma vez', async () => {
    assinaturaService.iniciar
      .mockRejectedValueOnce(termosPendentes())
      .mockResolvedValueOnce({ assinaturaId: 1, checkoutUrl: URL_MP })
    await abrirModal()
    await aceitar()
    await waitFor(() => expect(assign).toHaveBeenCalledWith(URL_MP))
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith('/conta/consentimento', { versaoTermos: '2.0', versaoPrivacidade: '2.1' })
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
    expect(assinaturaService.iniciar).toHaveBeenNthCalledWith(2, 'ANUAL')
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
  })

  it('fechar o modal sem aceitar: sem checkout, sem erro, botões de volta', async () => {
    assinaturaService.iniciar.mockRejectedValue(termosPendentes())
    await abrirModal()
    await userEvent.click(screen.getByRole('button', { name: 'Agora não' }))
    await waitFor(() => expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument())
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(api.post).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
    expect(screen.getByRole('button', { name: MENSAL })).toBeEnabled()
  })

  it('409 repetido depois do aceite: mostra o erro e não entra em laço', async () => {
    assinaturaService.iniciar.mockRejectedValue(termosPendentes())
    await abrirModal()
    await aceitar()
    expect(await screen.findByRole('alert')).toHaveTextContent(ERRO_TERMOS)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
    expect(assign).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
  })

  it('outro erro no segundo checkout: mostra a mensagem dele', async () => {
    assinaturaService.iniciar
      .mockRejectedValueOnce(termosPendentes())
      .mockRejectedValueOnce(erroHttp(502, { erro: 'GATEWAY_INDISPONIVEL' }))
    await abrirModal()
    await aceitar()
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('O Mercado Pago não respondeu. Nada foi cobrado nem liberado.')
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
  })

  it('versão vigente indisponível: erro, sem abrir o modal com versão inventada', async () => {
    assinaturaService.iniciar.mockRejectedValue(termosPendentes())
    api.get.mockRejectedValue(erroHttp(500))
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    expect(await screen.findByRole('alert')).toHaveTextContent(ERRO_TERMOS)
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
  })

  /** Promise controlada pelo teste, para segurar o POST do aceite no meio. */
  const adiada = () => {
    let resolver
    let rejeitar
    const promise = new Promise((resolve, reject) => { resolver = resolve; rejeitar = reject })
    return { promise, resolver, rejeitar }
  }
  const statusCom = (versaoTermos, versaoPrivacidade) => ({
    data: { consentido: false, versaoTermos, versaoPrivacidade, pendente: true, versaoTermosAceita: '1.0' },
  })
  const versaoInvalida = () => erroHttp(400, { status: 400, erro: 'VERSAO_CONSENTIMENTO_INVALIDA' })

  describe('regressão: fechar o modal durante o POST do aceite seguia para o Mercado Pago', () => {
    it('Esc com o POST pendente não fecha; o aceite completa e o checkout é refeito uma vez', async () => {
      assinaturaService.iniciar
        .mockRejectedValueOnce(termosPendentes())
        .mockResolvedValueOnce({ assinaturaId: 1, checkoutUrl: URL_MP })
      const post = adiada()
      api.post.mockReturnValueOnce(post.promise)
      await abrirModal()
      await aceitar()

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

      expect(screen.getByTestId('consentimento-titulo')).toBeInTheDocument()
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)

      post.resolver({ data: null })
      await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
      expect(assign).toHaveBeenCalledWith(URL_MP)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      expect(api.post).toHaveBeenCalledTimes(1)
    })
  })

  describe('regressão: aceite que chega depois de a tela desmontar seguia para o Mercado Pago', () => {
    /** Deixa as promises encadeadas (aceite → checkout → redirecionamento) correrem até o fim. */
    const esvaziarFila = async () => {
      for (let i = 0; i < 3; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
    }

    it('desmontar com o POST do aceite pendente: o checkout não é refeito nem redireciona', async () => {
      assinaturaService.iniciar
        .mockRejectedValueOnce(termosPendentes())
        .mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
      const post = adiada()
      api.post.mockReturnValueOnce(post.promise)
      const { unmount } = await abrirModal()
      await aceitar()
      expect(api.post).toHaveBeenCalledTimes(1)

      unmount()
      post.resolver({ data: null })
      await esvaziarFila()

      // Só a tentativa que devolveu o 409; nenhuma depois do "voltar".
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)
    })

    it('desmontar com o pedido de checkout pendente: não redireciona', async () => {
      const checkout = adiada()
      assinaturaService.iniciar.mockReturnValueOnce(checkout.promise)
      const { unmount } = renderPage()
      await userEvent.click(await botaoPronto(ANUAL))
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)

      unmount()
      checkout.resolver({ assinaturaId: 1, checkoutUrl: URL_MP })
      await esvaziarFila()

      expect(assign).toHaveBeenCalledTimes(0)
    })

    it('desmontar com o checkout pendente que depois devolve 409: não consulta a versão dos termos', async () => {
      const checkout = adiada()
      assinaturaService.iniciar.mockReturnValueOnce(checkout.promise)
      const { unmount } = renderPage()
      await userEvent.click(await botaoPronto(ANUAL))
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(api.get).toHaveBeenCalledTimes(0)

      unmount()
      checkout.rejeitar(termosPendentes())
      await esvaziarFila()

      expect(api.get).toHaveBeenCalledTimes(0)
      expect(assign).toHaveBeenCalledTimes(0)
    })
  })

  describe('regressão: 400 VERSAO_CONSENTIMENTO_INVALIDA sem recuperação', () => {
    it('relê a versão vigente, troca a do modal e o novo aceite grava a versão nova', async () => {
      assinaturaService.iniciar
        .mockRejectedValueOnce(termosPendentes())
        .mockResolvedValueOnce({ assinaturaId: 1, checkoutUrl: URL_MP })
      api.get.mockResolvedValueOnce(statusCom('2.0', '2.1')).mockResolvedValueOnce(statusCom('3.0', '3.1'))
      api.post.mockRejectedValueOnce(versaoInvalida()).mockResolvedValueOnce({ data: null })
      await abrirModal()
      await aceitar()

      expect(await screen.findByText(/Termos de Uso — versão 3[.]0/)).toBeInTheDocument()
      expect(screen.getByText(/Política de Privacidade — versão 3[.]1/)).toBeInTheDocument()
      expect(screen.getByText('Atualizamos para a versão vigente; leia e aceite de novo.')).toBeInTheDocument()
      expect(screen.getByRole('checkbox')).not.toBeChecked()
      expect(api.get).toHaveBeenCalledTimes(2)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)

      await waitFor(() => expect(screen.getByRole('button', { name: 'Agora não' })).toBeEnabled())
      await aceitar()
      await waitFor(() => expect(assign).toHaveBeenCalledWith(URL_MP))
      expect(api.post).toHaveBeenCalledTimes(2)
      expect(api.post).toHaveBeenNthCalledWith(1, '/conta/consentimento', { versaoTermos: '2.0', versaoPrivacidade: '2.1' })
      expect(api.post).toHaveBeenNthCalledWith(2, '/conta/consentimento', { versaoTermos: '3.0', versaoPrivacidade: '3.1' })
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      expect(assinaturaService.iniciar).toHaveBeenNthCalledWith(2, 'ANUAL')
    })

    it.each([
      ['falha', () => Promise.reject(erroHttp(500))],
      ['vem sem versão', () => Promise.resolve({ data: { consentido: false } })],
    ])('releitura %s: fecha o modal com o erro de termos pendentes, sem checkout', async (_nome, releitura) => {
      assinaturaService.iniciar.mockRejectedValue(termosPendentes())
      api.get.mockResolvedValueOnce(statusCom('2.0', '2.1')).mockImplementationOnce(releitura)
      api.post.mockRejectedValueOnce(versaoInvalida())
      await abrirModal()
      await aceitar()

      // waitFor, não findByRole: durante a releitura o erro do próprio modal também é um alerta.
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(ERRO_TERMOS))
      expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
      expect(api.get).toHaveBeenCalledTimes(2)
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)
      expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
    })
  })

  describe('regressão: versão vigente malformada abria o modal (fail-open)', () => {
    it.each([
      ['resposta sem corpo', {}],
      ['corpo undefined', { data: undefined }],
      ['corpo null', { data: null }],
      ['corpo vazio', { data: {} }],
      ['corpo string vazia', { data: '' }],
      ['versões null', { data: { versaoTermos: null, versaoPrivacidade: null } }],
      ['versões string vazia', { data: { versaoTermos: '', versaoPrivacidade: '' } }],
      ['versões só com espaços', { data: { versaoTermos: '  ', versaoPrivacidade: ' ' } }],
      ['versões numéricas', { data: { versaoTermos: 2, versaoPrivacidade: 2.1 } }],
      ['versões objeto', { data: { versaoTermos: { v: '2.0' }, versaoPrivacidade: { v: '2.1' } } }],
      ['só a de termos válida', { data: { versaoTermos: '2.0', versaoPrivacidade: 21 } }],
      ['só a de privacidade válida', { data: { versaoTermos: ['2.0'], versaoPrivacidade: '2.1' } }],
    ])('status 200 com %s: erro, sem modal e sem aceite', async (_nome, resposta) => {
      assinaturaService.iniciar.mockRejectedValue(termosPendentes())
      api.get.mockResolvedValue(resposta)
      renderPage()
      await userEvent.click(await botaoPronto(ANUAL))

      expect(await screen.findByRole('alert')).toHaveTextContent(ERRO_TERMOS)
      expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
      expect(api.post).toHaveBeenCalledTimes(0)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)
      expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
    })
  })

  // Revisão do PR #92: um 5xx pode ter criado o checkout, então o texto é o neutro (não "tente novamente").
  it('500 no checkout: mensagem neutra, sem modal e sem consultar o consentimento', async () => {
    assinaturaService.iniciar.mockRejectedValue(erroHttp(500, { status: 500, erro: 'ERRO_INTERNO' }))
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))

    expect(await screen.findByRole('alert'))
      .toHaveTextContent('Não foi possível confirmar o pedido agora. Confira seu plano antes de tentar de novo.')
    expect(screen.queryByTestId('consentimento-titulo')).not.toBeInTheDocument()
    expect(api.get).toHaveBeenCalledTimes(0)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledTimes(0)
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
    expect(screen.getByRole('button', { name: MENSAL })).toBeEnabled()
  })
})

describe('contrato T-105 (fortunai#81): 409 CHECKOUT_EM_ANDAMENTO repete o POST', () => {
  const URL_MP = 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc'
  const MENSAGEM_NEUTRA = 'O pagamento ainda está sendo preparado. Tente de novo em alguns instantes.'
  const emAndamento = (retryAfter) => Object.assign(new Error('http'), {
    response: {
      status: 409,
      data: { status: 409, erro: 'CHECKOUT_EM_ANDAMENTO', codigo: 'CHECKOUT_EM_ANDAMENTO' },
      headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter },
    },
  })
  const avancar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  /** Clica com o relógio real; o primeiro POST só é recusado depois, já com o relógio falso. */
  const primeiroPostRecusado = async (erro) => {
    let rejeitar
    assinaturaService.iniciar.mockReturnValueOnce(new Promise((_resolve, reject) => { rejeitar = reject }))
    const utils = renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    vi.useFakeTimers()
    await act(async () => { rejeitar(erro) })
    return utils
  }

  afterEach(() => vi.useRealTimers())

  it('espera o retry-after sem mostrar erro, com os botões presos e girando, e repete o POST', async () => {
    assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
    await primeiroPostRecusado(emAndamento('3'))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: ANUAL })).toBeDisabled()
    expect(screen.getByRole('button', { name: MENSAL })).toBeDisabled()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()

    await avancar(2999)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    await avancar(1)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
    expect(assinaturaService.iniciar).toHaveBeenNthCalledWith(2, 'ANUAL')
    expect(assign).toHaveBeenCalledWith(URL_MP)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['5', 5000],
    [undefined, 3000],
    ['abc', 3000],
    ['0', 1000],
  ])('retry-after %j: repete depois de %i ms', async (retryAfter, ms) => {
    assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
    await primeiroPostRecusado(emAndamento(retryAfter))
    await avancar(ms - 1)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    await avancar(1)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
  })

  describe('regressão: 4 tentativas de checkout por clique gastavam quase todo o limite de 5 por hora (F-107)', () => {
    it('no máximo 2 repetições automáticas (3 tentativas); depois, mensagem neutra e botões de volta', async () => {
      assinaturaService.iniciar.mockRejectedValue(emAndamento('3'))
      await primeiroPostRecusado(emAndamento('3'))

      await avancar(3000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      await avancar(3000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(3)
      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_NEUTRA)
      expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
      expect(screen.getByRole('button', { name: MENSAL })).toBeEnabled()

      await avancar(60000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(3)
      expect(assign).toHaveBeenCalledTimes(0)
    })

    it('retry-after acima de 10 s espera só 10 s entre as tentativas', async () => {
      assinaturaService.iniciar.mockRejectedValue(emAndamento('60'))
      await primeiroPostRecusado(emAndamento('60'))

      await avancar(9999)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      await avancar(1)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      await avancar(10000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(3)
      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_NEUTRA)
    })
  })

  it('voltar pelo bfcache durante a espera cancela a repetição e solta os botões', async () => {
    assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
    await primeiroPostRecusado(emAndamento('3'))
    await act(async () => {
      const evento = new Event('pageshow')
      Object.defineProperty(evento, 'persisted', { value: true })
      window.dispatchEvent(evento)
    })
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
    await avancar(60000)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledTimes(0)
  })

  it('desmontar durante a espera cancela a repetição', async () => {
    assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
    const { unmount } = await primeiroPostRecusado(emAndamento('3'))
    unmount()
    await avancar(60000)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledTimes(0)
  })
})

describe('contrato T-105 (fortunai#81): 409 que pedem reler o estado', () => {
  const comRecarregar = (recarregar) => usePlano.mockReturnValue({
    plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar,
  })

  it('CHECKOUT_SUBSTITUIDO: relê o plano e pede para começar de novo', async () => {
    const recarregar = vi.fn().mockResolvedValue(undefined)
    comRecarregar(recarregar)
    assinaturaService.iniciar.mockRejectedValue(
      erroHttp(409, { status: 409, erro: 'CHECKOUT_SUBSTITUIDO', codigo: 'CHECKOUT_SUBSTITUIDO' }),
    )
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('O pagamento anterior foi encerrado. Escolha o plano e comece de novo.')
    expect(recarregar).toHaveBeenCalledTimes(1)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledTimes(0)
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
  })

  it.each([
    ['resolve', () => Promise.resolve(undefined)],
    ['rejeita', () => Promise.reject(new Error('rede'))],
  ])('409 sem `codigo` (conflito de versão): relê o plano (recarga que %s) e mostra a mensagem genérica', async (_nome, recarga) => {
    const recarregar = vi.fn(recarga)
    comRecarregar(recarregar)
    assinaturaService.iniciar.mockRejectedValue(
      erroHttp(409, { status: 409, erro: 'Conflito', mensagem: 'A conta foi atualizada por outra operação. Recarregue e tente novamente.' }),
    )
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível abrir o pagamento agora. Tente novamente.')
    expect(recarregar).toHaveBeenCalledTimes(1)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
  })

  it('ASSINATURA_VIGENTE com `codigo`: relê o plano e mantém a mensagem de assinatura em vigor', async () => {
    const recarregar = vi.fn().mockResolvedValue(undefined)
    comRecarregar(recarregar)
    assinaturaService.iniciar.mockRejectedValue(
      erroHttp(409, { status: 409, erro: 'ASSINATURA_VIGENTE', codigo: 'ASSINATURA_VIGENTE' }),
    )
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    expect(await screen.findByRole('alert'))
      .toHaveTextContent('Você já tem uma assinatura em vigor. Veja os detalhes em Configurações > Conta.')
    expect(recarregar).toHaveBeenCalledTimes(1)
  })
})

describe('PlanoPage com pagamentos não liberados pelo backend', () => {
  it('volta ao upgrade por e-mail e nem consulta as ofertas', () => {
    usePagamentosHabilitados.mockReturnValue(false)
    renderPage()
    expect(screen.getByRole('button', { name: /Começar Premium/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assinar mensal/ })).not.toBeInTheDocument()
    expect(assinaturaService.ofertas).not.toHaveBeenCalled()
  })

  it('enquanto /features responde, não mostra nenhum dos dois caminhos', () => {
    usePagamentosHabilitados.mockReturnValue(null)
    renderPage()
    expect(screen.queryByRole('button', { name: /Começar Premium/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Assinar mensal/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Carregando planos')).toBeInTheDocument()
  })
})

describe('regressão: botões presos ao voltar do Mercado Pago pelo bfcache', () => {
  const pageshow = (persisted) => {
    const evento = new Event('pageshow')
    Object.defineProperty(evento, 'persisted', { value: persisted })
    act(() => { window.dispatchEvent(evento) })
  }
  const sairParaOCheckout = async () => {
    assinaturaService.iniciar.mockResolvedValue({ checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc' })
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: ANUAL })).toBeDisabled()
  }

  it('pageshow com persisted: os dois botões voltam a ficar disponíveis', async () => {
    await sairParaOCheckout()
    pageshow(true)
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
    expect(screen.getByRole('button', { name: MENSAL })).toBeEnabled()
  })

  it('pageshow sem persisted (carga normal) não mexe no estado', async () => {
    await sairParaOCheckout()
    pageshow(false)
    expect(screen.getByRole('button', { name: ANUAL })).toBeDisabled()
  })
})

describe('regressão: assinante Premium via "Assinar" antes de /plano/status responder', () => {
  it('com o plano carregando: nenhum botão de assinatura, só o esqueleto', async () => {
    // Antes da resposta o hook devolve isPremium false para todo mundo.
    usePlano.mockReturnValue({ plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: true })
    renderPage()
    await waitFor(() => expect(assinaturaService.ofertas).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('button', { name: /Assinar/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Carregando planos')).toBeInTheDocument()
  })

  it('/plano/status falhou: não oferece o checkout e deixa tentar de novo', async () => {
    const recarregar = vi.fn()
    usePlano.mockReturnValue({
      plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, erro: true, recarregar,
    })
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível confirmar seu plano agora.')
    expect(screen.queryByRole('button', { name: /Assinar/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(recarregar).toHaveBeenCalledTimes(1)
    expect(assinaturaService.iniciar).not.toHaveBeenCalled()
  })

  describe('regressão: "Tentar de novo" ficava travado se a recarga rejeitasse', () => {
    it('recarregar rejeita: o botão volta a habilitar', async () => {
      const recarregar = vi.fn().mockRejectedValue(new Error('rede'))
      usePlano.mockReturnValue({
        plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, erro: true, recarregar,
      })
      renderPage()
      const botao = await screen.findByRole('button', { name: 'Tentar de novo' })
      await userEvent.click(botao)
      expect(recarregar).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(botao).toBeEnabled())
    })
  })
})

describe('regressão: 429 do checkout ignorava o retry-after', () => {
  it('retry-after legível entra na mensagem', async () => {
    assinaturaService.iniciar.mockRejectedValue(
      Object.assign(new Error('http'), { response: { status: 429, headers: { 'retry-after': '120' } } }),
    )
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Tente novamente em 2 minutos.')
  })
})

describe('contrato T-119 (fortunai#137): mensagens do checkout', () => {
  const URL_MP = 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc'
  // Textos do backend (AssinaturaCheckoutService, fortunai#137): a tela mostra como vêm.
  const MSG_EM_ANALISE = 'Já existe um pagamento em aberto para esta assinatura. '
    + 'Conclua esse pagamento ou aguarde a confirmação dele antes de tentar de novo.'
  const MSG_CONSULTA_FALHOU = 'Não foi possível confirmar agora se já existe um pagamento em '
    + 'aberto para esta assinatura. Tente de novo em alguns minutos.'
  const MSG_GATEWAY = 'O Mercado Pago não respondeu. Nada foi cobrado nem liberado.'
  const comHeaders = (status, data, headers = {}) =>
    Object.assign(new Error('http'), { response: { status, data, headers } })
  const emAndamento = (mensagem) => comHeaders(409, {
    status: 409, erro: 'CHECKOUT_EM_ANDAMENTO', codigo: 'CHECKOUT_EM_ANDAMENTO', ...(mensagem ? { mensagem } : {}),
  }, { 'retry-after': '3' })
  const avancar = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  /** Clica com o relógio real; o primeiro POST só é recusado depois, já com o relógio falso. */
  const primeiroPostRecusado = async (erro) => {
    let rejeitar
    assinaturaService.iniciar.mockReturnValueOnce(new Promise((_resolve, reject) => { rejeitar = reject }))
    renderPage()
    await userEvent.click(await botaoPronto(ANUAL))
    vi.useFakeTimers()
    await act(async () => { rejeitar(erro) })
  }

  afterEach(() => vi.useRealTimers())

  describe('caso 1: pedido bloqueado mostra o motivo e não se repete sozinho', () => {
    it.each([
      ['pagamento em aberto', MSG_EM_ANALISE],
      ['consulta com falha', MSG_CONSULTA_FALHOU],
    ])('409 CHECKOUT_EM_ANDAMENTO com mensagem (%s): mostra a mensagem e não repete o POST', async (_nome, mensagem) => {
      assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
      await primeiroPostRecusado(emAndamento(mensagem))

      expect(screen.getByRole('alert')).toHaveTextContent(mensagem)
      expect(screen.getByText(mensagem)).toBeInTheDocument()
      // O Retry-After: 3 não é o prazo real: não vira texto na tela.
      expect(screen.queryByText(/3 segundos/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()

      await avancar(60000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)
    })

    it('409 com mensagem relê o plano uma vez (o pagamento pode ter sido aprovado)', async () => {
      const recarregar = vi.fn().mockResolvedValue(undefined)
      usePlano.mockReturnValue({
        plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar,
      })
      assinaturaService.iniciar.mockRejectedValue(emAndamento(MSG_EM_ANALISE))
      renderPage()
      await userEvent.click(await botaoPronto(ANUAL))
      expect(await screen.findByText(MSG_EM_ANALISE)).toBeInTheDocument()
      await waitFor(() => expect(recarregar).toHaveBeenCalledTimes(1))
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    })

    it('409 sem mensagem (duplo clique) continua repetindo o POST e não relê o plano', async () => {
      const recarregar = vi.fn()
      usePlano.mockReturnValue({
        plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar,
      })
      assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
      await primeiroPostRecusado(emAndamento())
      await avancar(3000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      expect(recarregar).not.toHaveBeenCalled()
    })

    it('sem resposta (rede caiu ou pedido abortado): relê o plano e não repete o POST', async () => {
      const recarregar = vi.fn().mockResolvedValue(undefined)
      usePlano.mockReturnValue({
        plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar,
      })
      await primeiroPostRecusado(Object.assign(new Error('timeout of 0ms exceeded'), { code: 'ECONNABORTED' }))
      // Revisão do PR #92: o checkout pode ter sido criado, então o texto é o neutro.
      expect(screen.getByRole('alert'))
        .toHaveTextContent('Não foi possível confirmar o pedido agora. Confira seu plano antes de tentar de novo.')
      expect(recarregar).toHaveBeenCalledTimes(1)
      await avancar(120000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    })

    it('duplo clique seguido de 409 com mensagem: para na mensagem, sem terceira tentativa', async () => {
      assinaturaService.iniciar.mockRejectedValue(emAndamento(MSG_EM_ANALISE))
      await primeiroPostRecusado(emAndamento())

      await avancar(3000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      expect(screen.getByText(MSG_EM_ANALISE)).toBeInTheDocument()
      await avancar(60000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
    })

    it('429 RATE_LIMIT: mostra o motivo e o prazo do Retry-After, sem repetir o POST', async () => {
      await primeiroPostRecusado(comHeaders(429, {
        erro: 'RATE_LIMIT', mensagem: 'Muitas tentativas. Tente novamente em 3600 segundos.',
      }, { 'retry-after': '3600' }))

      expect(screen.getByRole('alert')).toHaveTextContent('Muitas tentativas. Tente novamente em 60 minutos.')
      await avancar(3601 * 1000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    })

    it('429 sem Retry-After legível: mostra a mensagem do backend', async () => {
      assinaturaService.iniciar.mockRejectedValue(comHeaders(429, {
        erro: 'RATE_LIMIT', mensagem: 'Muitas tentativas. Tente novamente em 3600 segundos.',
      }))
      renderPage()
      await userEvent.click(await botaoPronto(ANUAL))
      expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Tente novamente em 3600 segundos.')
    })

    // T-138 (fortunai#141): depois de desistir de uma PENDENTE ou de trocar de ciclo, o 409 com
    // `mensagem` vem em qualquer ciclo. O tratamento não depende do ciclo.
    it.each([
      ['ANUAL', ANUAL, `${MSG_EM_ANALISE} Se for um Pix, ele vence em até 24 horas depois que o pagamento foi iniciado.`],
      ['MENSAL', MENSAL, MSG_EM_ANALISE],
    ])('409 com mensagem no ciclo %s: mostra a mensagem, relê o plano e não repete', async (_ciclo, botao, mensagem) => {
      const recarregar = vi.fn().mockResolvedValue(undefined)
      usePlano.mockReturnValue({
        plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar,
      })
      assinaturaService.iniciar.mockRejectedValue(emAndamento(mensagem))
      renderPage()
      await userEvent.click(await botaoPronto(botao))
      expect(await screen.findByText(mensagem)).toBeInTheDocument()
      await waitFor(() => expect(recarregar).toHaveBeenCalledTimes(1))
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      expect(assign).toHaveBeenCalledTimes(0)
    })
  })

  describe('caso 2: Mercado Pago sem resposta', () => {
    it('502: diz que nada foi cobrado nem liberado e só repete no clique de "Tentar de novo"', async () => {
      assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
      await primeiroPostRecusado(comHeaders(502, { erro: 'GATEWAY_INDISPONIVEL', codigo: 'GATEWAY_INDISPONIVEL' }))

      expect(screen.getByText(MSG_GATEWAY)).toBeInTheDocument()
      await avancar(60000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)

      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' })) })
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
      expect(assinaturaService.iniciar).toHaveBeenNthCalledWith(2, 'ANUAL')
      expect(assign).toHaveBeenCalledWith(URL_MP)
      await avancar(60000)
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
    })

    describe('regressão: 5xx sem código no checkout culpava o Mercado Pago', () => {
      // Só o GATEWAY_INDISPONIVEL do backend diz que o Mercado Pago falhou. Um 5xx sem esse código
      // não diz se o checkout foi criado: relê o plano e não oferece repetir.
      const MSG_NEUTRA = 'Não foi possível confirmar o pedido agora. Confira seu plano antes de tentar de novo.'
      it.each([
        ['502 sem codigo', 502, undefined],
        ['504 sem codigo', 504, {}],
        ['520 sem codigo', 520, undefined],
        ['524 sem codigo', 524, undefined],
        ['500 ERRO_INTERNO', 500, { erro: 'ERRO_INTERNO' }],
      ])('%s: mensagem neutra, relê o plano e não repete', async (_nome, status, data) => {
        const recarregar = vi.fn().mockResolvedValue(undefined)
        usePlano.mockReturnValue({
          plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false, recarregar,
        })
        await primeiroPostRecusado(comHeaders(status, data))

        expect(screen.getByText(MSG_NEUTRA)).toBeInTheDocument()
        expect(screen.queryByText(MSG_GATEWAY)).not.toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument()
        expect(recarregar).toHaveBeenCalledTimes(1)
        await avancar(60000)
        expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
      })
    })

    it('outros erros não oferecem "Tentar de novo"', async () => {
      assinaturaService.iniciar.mockRejectedValue(emAndamento(MSG_EM_ANALISE))
      renderPage()
      await userEvent.click(await botaoPronto(ANUAL))
      await screen.findByText(MSG_EM_ANALISE)
      expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument()
    })
  })

  describe('caso 4: espera longa', () => {
    it('com o POST em curso, o botão fica desativado, aria-busy e com aviso de processamento', async () => {
      let rejeitar
      assinaturaService.iniciar.mockReturnValueOnce(new Promise((_resolve, reject) => { rejeitar = reject }))
      renderPage()
      await userEvent.click(await botaoPronto(ANUAL))

      const botao = screen.getByRole('button', { name: ANUAL })
      expect(botao).toBeDisabled()
      expect(botao).toHaveAttribute('aria-busy', 'true')
      expect(screen.getByRole('status')).toHaveTextContent('Processando…')

      await act(async () => { rejeitar(comHeaders(500, { erro: 'ERRO_INTERNO' })) })
      expect(botao).toBeEnabled()
      expect(botao).not.toHaveAttribute('aria-busy', 'true')
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })

    it('segundo clique com o pedido em curso é ignorado', async () => {
      assinaturaService.iniciar.mockReturnValueOnce(new Promise(() => {}))
      renderPage()
      await userEvent.click(await botaoPronto(ANUAL))
      fireEvent.click(screen.getByRole('button', { name: ANUAL }))
      fireEvent.click(screen.getByRole('button', { name: MENSAL }))
      expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    })

    it('na espera automática do duplo clique o aviso de processamento continua', async () => {
      assinaturaService.iniciar.mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
      await primeiroPostRecusado(emAndamento())
      expect(screen.getByRole('button', { name: ANUAL })).toHaveAttribute('aria-busy', 'true')
      expect(screen.getByRole('status')).toHaveTextContent('Processando…')
    })
  })
})
