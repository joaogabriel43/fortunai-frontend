import { vi, describe, it, expect, beforeEach } from 'vitest'
import api from '../api'
import {
  assinaturaService, CICLOS, codigoErro, esperaCheckoutEmAndamento, isCheckoutUrlConfiavel,
  mensagemLimite, motivoErroAssinatura,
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

  // Contrato T-105 (fortunai#81): `codigo` é o campo do código; `erro` fica como fallback
  // para o backend da main, que ainda não manda `codigo`.
  it('lê o código em `codigo` mesmo sem `erro` (contrato T-105)', () => {
    expect(motivoErroAssinatura(erroHttp(503, { codigo: 'PAGAMENTOS_DESABILITADOS' }))).toBe('desabilitado')
  })

  it('`codigo` tem precedência sobre `erro`', () => {
    expect(motivoErroAssinatura(erroHttp(409, { codigo: 'TERMOS_PENDENTES', erro: 'Conflito' }))).toBe('termos-pendentes')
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
      [{ codigo: 'ASSINATURA_VIGENTE', erro: 'ASSINATURA_VIGENTE' }, 'conflito'],
      // Conflito de versão (lock otimista) não tem `codigo`: a tela relê o estado.
      [{ erro: 'Conflito' }, 'conflito-versao'],
      [undefined, 'conflito-versao'],
    ])('409 %j vira %s', (data, esperado) => {
      expect(motivoErroAssinatura(erroHttp(409, data))).toBe(esperado)
    })
  })

  describe('códigos do contrato T-105 (fortunai#81)', () => {
    it.each([
      [409, { codigo: 'CHECKOUT_EM_ANDAMENTO', erro: 'CHECKOUT_EM_ANDAMENTO' }, 'checkout-em-andamento'],
      [409, { codigo: 'CHECKOUT_SUBSTITUIDO', erro: 'CHECKOUT_SUBSTITUIDO' }, 'checkout-substituido'],
      [409, { codigo: 'REEMBOLSO_INDISPONIVEL', erro: 'REEMBOLSO_INDISPONIVEL' }, 'reembolso-indisponivel'],
      [404, { codigo: 'ASSINATURA_NAO_ENCONTRADA', erro: 'ASSINATURA_NAO_ENCONTRADA' }, 'sem-assinatura'],
      [502, { codigo: 'GATEWAY_INDISPONIVEL', erro: 'GATEWAY_INDISPONIVEL' }, 'gateway'],
      // Revisão do PR #92: ASSINATURA_NAO_CANCELADA só sai do DELETE /api/conta (exclusão de conta),
      // nunca do POST /cancelar nem do checkout. Aqui não é o Mercado Pago fora: cai no estado incerto.
      [502, { codigo: 'ASSINATURA_NAO_CANCELADA', erro: 'ASSINATURA_NAO_CANCELADA' }, 'erro'],
      [429, { codigo: 'RATE_LIMIT', erro: 'RATE_LIMIT' }, 'limite'],
    ])('%i %j vira %s', (status, data, esperado) => {
      expect(motivoErroAssinatura(erroHttp(status, data))).toBe(esperado)
    })
  })

  // Revisão do PR #92: um 5xx sem `codigo` não quer dizer que o Mercado Pago falhou nem que
  // nada mudou no backend.
  describe('regressão: 5xx sem código virava "gateway"', () => {
    it.each([
      [502, undefined],
      [502, {}],
      [502, { erro: 'Bad Gateway' }],
      [504, undefined],
      [520, undefined],
      [524, undefined],
    ])('%i %j vira erro', (status, data) => {
      expect(motivoErroAssinatura(erroHttp(status, data))).toBe('erro')
    })
  })
})

describe('codigoErro', () => {
  it.each([
    [{ codigo: 'CHECKOUT_SUBSTITUIDO', erro: 'CHECKOUT_SUBSTITUIDO' }, 'CHECKOUT_SUBSTITUIDO'],
    [{ codigo: 'TERMOS_PENDENTES', erro: 'outro' }, 'TERMOS_PENDENTES'],
    [{ erro: 'Conflito' }, 'Conflito'],
    [{}, undefined],
    [undefined, undefined],
  ])('%j → %s', (data, esperado) => {
    expect(codigoErro(erroHttp(409, data))).toBe(esperado)
  })

  it('erro sem resposta não tem código', () => {
    expect(codigoErro(new Error('Network Error'))).toBe(undefined)
  })
})

describe('esperaCheckoutEmAndamento', () => {
  const erro409 = (retryAfter) => Object.assign(new Error('http'), {
    response: {
      status: 409,
      data: { codigo: 'CHECKOUT_EM_ANDAMENTO' },
      headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter },
    },
  })

  it.each([
    ['3', 3000],
    ['5', 5000],
    [2, 2000],
    // Piso de 1 s: um "0" não pode virar POST em rajada.
    ['0', 1000],
    // Teto de 10 s: um Retry-After exagerado não prende o botão.
    ['3600', 10000],
    // Sem header legível, 3 s (o valor fixo do backend).
    [undefined, 3000],
    ['', 3000],
    ['abc', 3000],
    ['1.5', 3000],
    ['-5', 3000],
    ['Wed, 21 Oct 2026 07:28:00 GMT', 3000],
  ])('retry-after %s → %i ms', (valor, esperado) => {
    expect(esperaCheckoutEmAndamento(erro409(valor))).toBe(esperado)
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

  // T-105: 200 é o checkout pendente reaproveitado; 201, o criado agora. Os dois valem.
  it('iniciar aceita 200 (checkout reaproveitado) e devolve o corpo', async () => {
    api.post.mockResolvedValue({ status: 200, data: { assinaturaId: 7, checkoutUrl: 'https://www.mercadopago.com.br/y' } })
    await expect(assinaturaService.iniciar(CICLOS.MENSAL))
      .resolves.toEqual({ assinaturaId: 7, checkoutUrl: 'https://www.mercadopago.com.br/y' })
    expect(api.post).toHaveBeenCalledTimes(1)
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

  it('cancelar(false) envia solicitarReembolso: false (desistir do PENDENTE)', async () => {
    api.post.mockResolvedValue({ data: {} })
    await assinaturaService.cancelar(false)
    expect(api.post).toHaveBeenCalledWith('/plano/assinatura/cancelar', { solicitarReembolso: false })
  })
})
