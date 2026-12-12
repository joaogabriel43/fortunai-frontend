import api from './api'

// Cobrança Premium pelo Mercado Pago (ADR-073, seção 12). Único módulo que conhece
// as rotas e os formatos da assinatura: as telas só falam com este objeto.
// Contrato confirmado em joaogabriel43/fortunai#66 (B3) e #67 (B5, cancelamento).

export const CICLOS = Object.freeze({
  MENSAL: 'MENSAL',
  ANUAL: 'ANUAL',
})

export const STATUS = Object.freeze({
  PENDENTE: 'PENDENTE',
  ATIVA: 'ATIVA',
  EM_ATRASO: 'EM_ATRASO',
  CANCELADA: 'CANCELADA',
  EXPIRADA: 'EXPIRADA',
  REEMBOLSADA: 'REEMBOLSADA',
})

/** Código do 503 que o backend devolve com a flag de pagamentos desligada. */
export const CODIGO_PAGAMENTOS_DESABILITADOS = 'PAGAMENTOS_DESABILITADOS'

/** Código do 409 do cancelamento com reembolso pedido fora dos 7 dias. */
export const CODIGO_REEMBOLSO_INDISPONIVEL = 'REEMBOLSO_INDISPONIVEL'

/** Código do 409 do checkout quando falta aceitar a versão vigente dos termos (fortunai#71). */
export const CODIGO_TERMOS_PENDENTES = 'TERMOS_PENDENTES'

/** Código do 409 do checkout quando o usuário já tem assinatura em vigor. */
export const CODIGO_ASSINATURA_VIGENTE = 'ASSINATURA_VIGENTE'

/**
 * Só redireciona para o checkout do Mercado Pago. A URL vem do nosso backend, mas
 * conferir o destino barra um open redirect caso a resposta seja adulterada.
 * O backend devolve o `init_point` em mercadopago.com.br (nunca o sandbox).
 */
export const isCheckoutUrlConfiavel = (url) => {
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:'
      && (hostname === 'mercadopago.com.br' || hostname.endsWith('.mercadopago.com.br'))
  } catch {
    return false
  }
}

/**
 * Classifica um erro dos endpoints de assinatura em um motivo que a tela sabe mostrar.
 * Erros do backend vêm como `{ timestamp, status, erro }`.
 * @returns {'desabilitado'|'gateway'|'reembolso-indisponivel'|'termos-pendentes'|'conflito'|'limite'|'sem-assinatura'|'erro'}
 */
export const motivoErroAssinatura = (error) => {
  const status = error?.response?.status
  const codigo = error?.response?.data?.erro
  if (status === 503 && codigo === CODIGO_PAGAMENTOS_DESABILITADOS) return 'desabilitado'
  if (status === 502) return 'gateway'
  if (status === 409 && codigo === CODIGO_REEMBOLSO_INDISPONIVEL) return 'reembolso-indisponivel'
  if (status === 409 && codigo === CODIGO_TERMOS_PENDENTES) return 'termos-pendentes'
  // 409 sem esse código é conflito de versão (lock otimista), não "já tem assinatura".
  if (status === 409 && codigo === CODIGO_ASSINATURA_VIGENTE) return 'conflito'
  if (status === 429) return 'limite'
  if (status === 404) return 'sem-assinatura'
  return 'erro'
}

/** Texto do 429 sem `retry-after` legível; o mesmo no checkout e no cancelamento. */
export const MENSAGEM_LIMITE = 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'

/**
 * Mensagem do 429. Com `retry-after` em segundos inteiros, diz quanto esperar; sem ele
 * (ausente, data HTTP ou não exposto pelo CORS), devolve `padrao`.
 */
export const mensagemLimite = (error, padrao) => {
  const bruto = String(error?.response?.headers?.['retry-after'] ?? '')
  const segundos = /^\d+$/.test(bruto) ? Number(bruto) : 0
  if (segundos <= 0) return padrao
  const minutos = Math.ceil(segundos / 60)
  const espera = segundos < 60
    ? `${segundos} segundo${segundos === 1 ? '' : 's'}`
    : `${minutos} minuto${minutos === 1 ? '' : 's'}`
  return `Muitas tentativas. Tente novamente em ${espera}.`
}

export const assinaturaService = {
  /**
   * GET /features → `pagamentos` vale true só com a flag global ligada e o usuário
   * na allowlist. Qualquer outra resposta conta como desligado.
   */
  pagamentosLiberados: () =>
    api.get('/features').then((r) => r?.data?.pagamentos === true),

  /**
   * GET /plano/assinatura/ofertas → `{ pagamentosHabilitados, ofertas: [{ ciclo, valor }] }`.
   * Responde 200 mesmo com os pagamentos desligados.
   */
  ofertas: () =>
    api.get('/plano/assinatura/ofertas').then((r) => r.data),

  /**
   * POST /plano/assinatura → 201 `{ assinaturaId, checkoutUrl }`.
   * 409 TERMOS_PENDENTES: falta o aceite da versão vigente dos termos; o gateway não é chamado.
   */
  iniciar: (ciclo) =>
    api.post('/plano/assinatura', { ciclo }).then((r) => r.data),

  /**
   * GET /plano/assinatura → `{ assinaturaId, status, ciclo, valor, acessoAte,
   * proximaCobrancaEm, reembolsoDisponivelAte, cancelavel, reembolsoEmProcessamento }`.
   * Sem assinatura o backend responde 404 `ASSINATURA_NAO_ENCONTRADA`: vira `null`.
   */
  status: () =>
    api.get('/plano/assinatura')
      .then((r) => r.data || null)
      .catch((error) => {
        if (error?.response?.status === 404) return null
        throw error
      }),

  /**
   * POST /plano/assinatura/cancelar `{ solicitarReembolso }` (campo obrigatório) →
   * 200 com o mesmo DTO do GET. `true` é o arrependimento dos 7 dias (CDC art. 49):
   * o acesso termina na hora e o status vira REEMBOLSADA; se o estorno falhar no
   * Mercado Pago, ainda 200, com CANCELADA + `reembolsoEmProcessamento`.
   * `false` mantém o acesso até `acessoAte`.
   * Erros: 404 (nada a cancelar), 409 REEMBOLSO_INDISPONIVEL (fora dos 7 dias),
   * 409 genérico (conflito de versão), 502 (Mercado Pago fora; nada mudou), 503.
   */
  cancelar: (solicitarReembolso) =>
    api.post('/plano/assinatura/cancelar', { solicitarReembolso }).then((r) => r.data),
}
