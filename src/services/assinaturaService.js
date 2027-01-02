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

/** Código do 502 do backend quando o Mercado Pago falhou ou não respondeu. */
export const CODIGO_GATEWAY_INDISPONIVEL = 'GATEWAY_INDISPONIVEL'

/** Código do 502 do cancelamento quando o Mercado Pago não confirmou o cancelamento. */
export const CODIGO_ASSINATURA_NAO_CANCELADA = 'ASSINATURA_NAO_CANCELADA'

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

/** Código do 409 do checkout quando o primeiro clique ainda está criando o checkout (T-105). */
export const CODIGO_CHECKOUT_EM_ANDAMENTO = 'CHECKOUT_EM_ANDAMENTO'

/** Código do 409 do checkout encerrado por outra ação enquanto o Mercado Pago respondia (T-105). */
export const CODIGO_CHECKOUT_SUBSTITUIDO = 'CHECKOUT_SUBSTITUIDO'

/**
 * Código de negócio do erro. O T-105 (fortunai#81) manda `codigo`; o backend anterior
 * só mandava `erro` (com o mesmo valor). O 409 de conflito de versão traz `erro: "Conflito"`.
 */
export const codigoErro = (error) => error?.response?.data?.codigo ?? error?.response?.data?.erro

/**
 * `mensagem` do corpo do erro, pronta para mostrar, ou null (ausente ou vazia). Vem no 429 e,
 * desde o T-119/T-137 (fortunai#137, #139), no 409 CHECKOUT_EM_ANDAMENTO que não é duplo clique.
 */
export const mensagemErro = (error) => {
  const mensagem = error?.response?.data?.mensagem
  return typeof mensagem === 'string' && mensagem.trim() !== '' ? mensagem : null
}

/**
 * Classifica um erro dos endpoints de assinatura em um motivo que a tela sabe mostrar.
 * Erros do backend vêm como `{ timestamp, status, erro, codigo }`.
 * @returns {'desabilitado'|'gateway'|'reembolso-indisponivel'|'termos-pendentes'|'conflito'|'checkout-em-andamento'|'checkout-substituido'|'conflito-versao'|'limite'|'sem-assinatura'|'erro'}
 */
export const motivoErroAssinatura = (error) => {
  const status = error?.response?.status
  const codigo = codigoErro(error)
  if (status === 503 && codigo === CODIGO_PAGAMENTOS_DESABILITADOS) return 'desabilitado'
  // Só o código do backend diz que o Mercado Pago falhou. Um 5xx sem esse código não diz de onde
  // veio nem garante que nada mudou: vira 'erro'.
  if (status === 502 && (codigo === CODIGO_GATEWAY_INDISPONIVEL || codigo === CODIGO_ASSINATURA_NAO_CANCELADA)) {
    return 'gateway'
  }
  if (status === 409) {
    if (codigo === CODIGO_REEMBOLSO_INDISPONIVEL) return 'reembolso-indisponivel'
    if (codigo === CODIGO_TERMOS_PENDENTES) return 'termos-pendentes'
    if (codigo === CODIGO_ASSINATURA_VIGENTE) return 'conflito'
    if (codigo === CODIGO_CHECKOUT_EM_ANDAMENTO) return 'checkout-em-andamento'
    if (codigo === CODIGO_CHECKOUT_SUBSTITUIDO) return 'checkout-substituido'
    // Sem código conhecido é o conflito de versão (lock otimista): a tela relê o estado.
    return 'conflito-versao'
  }
  if (status === 429) return 'limite'
  if (status === 404) return 'sem-assinatura'
  return 'erro'
}

/** `retry-after` em segundos inteiros, ou null (ausente, data HTTP ou não exposto pelo CORS). */
const segundosRetryAfter = (error) => {
  const bruto = String(error?.response?.headers?.['retry-after'] ?? '')
  return /^\d+$/.test(bruto) ? Number(bruto) : null
}

/**
 * Espera antes de repetir o POST depois do 409 CHECKOUT_EM_ANDAMENTO: o `retry-after`
 * (piso de 1 s, teto de 10 s), ou 3 s quando ele falta ou não é legível.
 */
export const esperaCheckoutEmAndamento = (error) => {
  const segundos = segundosRetryAfter(error)
  return segundos === null ? 3000 : Math.min(Math.max(segundos, 1), 10) * 1000
}

/** Texto do 429 sem `retry-after` legível; o mesmo no checkout e no cancelamento. */
export const MENSAGEM_LIMITE = 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'

/**
 * Mensagem do 429. Com `retry-after` em segundos inteiros, diz quanto esperar; sem ele
 * (ausente, data HTTP ou não exposto pelo CORS), devolve `padrao`.
 */
export const mensagemLimite = (error, padrao) => {
  const segundos = segundosRetryAfter(error) ?? 0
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
   * POST /plano/assinatura → 201 (checkout novo) ou 200 (PENDENTE reaproveitada),
   * os dois com `{ assinaturaId, checkoutUrl }`.
   * 409 TERMOS_PENDENTES: falta o aceite da versão vigente dos termos; o gateway não é chamado.
   * 409 CHECKOUT_EM_ANDAMENTO sem `mensagem`: duplo clique, repetir depois do `retry-after`.
   * Com `mensagem` (T-119): pagamento em aberto ou Mercado Pago sem resposta; mostrar, nunca repetir sozinho.
   * 409 CHECKOUT_SUBSTITUIDO: reler o status e começar de novo.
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
   * `false` mantém o acesso até `acessoAte`. Numa PENDENTE (T-105) é desistir do
   * pagamento: 200 com CANCELADA, sem reembolso (nada foi pago).
   * Erros: 404 (nada a cancelar), 409 REEMBOLSO_INDISPONIVEL (fora dos 7 dias),
   * 409 genérico (conflito de versão), 502 (Mercado Pago fora; nada mudou), 503.
   * Numa PENDENTE (T-137): 409 CHECKOUT_EM_ANDAMENTO com `mensagem` = desistência negada; nada mudou.
   * Qualquer 5xx numa PENDENTE (o 502 inclusive, se o servidor já tiver a ATIVA) não diz o que houve:
   * a tela relê o status.
   */
  cancelar: (solicitarReembolso) =>
    api.post('/plano/assinatura/cancelar', { solicitarReembolso }).then((r) => r.data),
}
