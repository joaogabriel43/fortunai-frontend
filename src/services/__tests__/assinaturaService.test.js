import { vi, describe, it, expect, beforeEach } from 'vitest'
import api from '../api'
import {
  assinaturaService, CICLOS, isCheckoutUrlConfiavel, mensagemLimite, motivoErroAssinatura,
} from '../assinaturaService'

vi.mock('../api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

const erroHttp = (status, data) => Object.assign(new Error('http'), { response: { status, data } })

beforeEach(() => vi.clearAllMocks())

describe('isCheckoutUrlConfiavel', () => {
  it.each([
    'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_plan_id=1',
    'https://mercadopago.com.br/checkout/v1/redirect?pref_id=1',
  ])('aceita checkout do Mercado Pago: %s', (url) => {
    expect(isCheckoutUrlConfiavel(url)).toBe(true)
  })

  it.each([
    'http://www.mercadopago.com.br/checkout',
    'https://mercadopago.com.br.evil.com/checkout',
    'https://evilmercadopago.com.br/checkout',
    'javascript:alert(1)',
    '/plano',
    '',
    undefined,
  ])('recusa destino fora do Mercado Pago: %s', (url) => {
    expect(isCheckoutUrlConfiavel(url)).toBe(false)
  })
})

describe('motivoErroAssinatura', () => {
  it('503 com PAGAMENTOS_DESABILITADOS vira desabilitado', () => {
    expect(motivoErroAssinatura(erroHttp(503, { erro: 'PAGAMENTOS_DESABILITADOS' }))).toBe('desabilitado')
  })

  it('só lê o código no campo `erro` (contrato do fortunai#66)', () => {
    expect(motivoErroAssinatura(erroHttp(503, { codigo: 'PAGAMENTOS_DESABILITADOS' }))).toBe('erro')
  })

  it('502 é o gateway do Mercado Pago fora do ar', () => {
    expect(motivoErroAssinatura(erroHttp(502, { erro: 'GATEWAY_INDISPONIVEL' }))).toBe('gateway')
  })

  it('503 sem o código é erro genérico', () => {
    expect(motivoErroAssinatura(erroHttp(503, {}))).toBe('erro')
  })

  it('classifica 409, 429, 404 e falha de rede', () => {
    expect(motivoErroAssinatura(erroHttp(409, { erro: 'REEMBOLSO_INDISPONIVEL' }))).toBe('reembolso-indisponivel')
    expect(motivoErroAssinatura(erroHttp(409, { erro: 'TERMOS_PENDENTES' }))).toBe('termos-pendentes')
    expect(motivoErroAssinatura(erroHttp(429))).toBe('limite')
    expect(motivoErroAssinatura(erroHttp(404))).toBe('sem-assinatura')
    expect(motivoErroAssinatura(new Error('Network Error'))).toBe('erro')
  })

  describe('regressão: todo 409 virava "assinatura em vigor"', () => {
    it.each([
      [{ erro: 'ASSINATURA_VIGENTE' }, 'conflito'],
      [{ erro: 'Conflito' }, 'erro'],
      [undefined, 'erro'],
    ])('409 %j vira %s', (data, esperado) => {
      expect(motivoErroAssinatura(erroHttp(409, data))).toBe(esperado)
    })
  })
})

describe('regressão: 429 ignorava o retry-after', () => {
  const erro429 = (retryAfter) => Object.assign(new Error('http'), {
    response: { status: 429, headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter } },
  })

  it.each([
    ['1', 'Muitas tentativas. Tente novamente em 1 segundo.'],
    ['30', 'Muitas tentativas. Tente novamente em 30 segundos.'],
    ['60', 'Muitas tentativas. Tente novamente em 1 minuto.'],
    ['61', 'Muitas tentativas. Tente novamente em 2 minutos.'],
    [3600, 'Muitas tentativas. Tente novamente em 60 minutos.'],
  ])('retry-after %s', (valor, esperado) => {
    expect(mensagemLimite(erro429(valor), 'padrão')).toBe(esperado)
  })

  it.each([
    [undefined], [''], ['0'], ['-5'], ['abc'], ['1.5'], ['Wed, 21 Oct 2026 07:28:00 GMT'],
  ])('retry-after ilegível (%s) cai na mensagem padrão', (valor) => {
    expect(mensagemLimite(erro429(valor), 'padrão')).toBe('padrão')
  })

  it('erro sem resposta cai na mensagem padrão', () => {
    expect(mensagemLimite(new Error('Network Error'), 'padrão')).toBe('padrão')
  })
})

describe('assinaturaService', () => {
  it.each([
    [{ compartilhamento: false, pagamentos: true }, true],
    [{ compartilhamento: true, pagamentos: false }, false],
    [{ compartilhamento: true }, false],
    [undefined, false],
  ])('pagamentosLiberados lê /features (%#)', async (data, esperado) => {
    api.get.mockResolvedValue({ data })
    await expect(assinaturaService.pagamentosLiberados()).resolves.toBe(esperado)
    expect(api.get).toHaveBeenCalledWith('/features')
  })

  it('ofertas devolve o corpo de /plano/assinatura/ofertas', async () => {
    const corpo = { pagamentosHabilitados: true, ofertas: [{ ciclo: 'MENSAL', valor: 19.9 }] }
    api.get.mockResolvedValue({ data: corpo })
    await expect(assinaturaService.ofertas()).resolves.toEqual(corpo)
    expect(api.get).toHaveBeenCalledWith('/plano/assinatura/ofertas')
  })

  it('iniciar envia o ciclo e devolve o corpo', async () => {
    api.post.mockResolvedValue({ data: { assinaturaId: 7, checkoutUrl: 'https://www.mercadopago.com.br/x' } })
    await expect(assinaturaService.iniciar(CICLOS.ANUAL))
      .resolves.toEqual({ assinaturaId: 7, checkoutUrl: 'https://www.mercadopago.com.br/x' })
    expect(api.post).toHaveBeenCalledWith('/plano/assinatura', { ciclo: 'ANUAL' })
  })

  it('status devolve null quando o backend responde 404', async () => {
    api.get.mockRejectedValue(erroHttp(404))
    await expect(assinaturaService.status()).resolves.toBeNull()
    expect(api.get).toHaveBeenCalledWith('/plano/assinatura')
  })

  it('status devolve null com corpo vazio (204)', async () => {
    api.get.mockResolvedValue({ data: '' })
    await expect(assinaturaService.status()).resolves.toBeNull()
  })

  it('status repassa outros erros', async () => {
    api.get.mockRejectedValue(erroHttp(500))
    await expect(assinaturaService.status()).rejects.toThrow('http')
  })

  it('cancelar envia solicitarReembolso', async () => {
    api.post.mockResolvedValue({ data: {} })
    await assinaturaService.cancelar(true)
    expect(api.post).toHaveBeenCalledWith('/plano/assinatura/cancelar', { solicitarReembolso: true })
  })
})
