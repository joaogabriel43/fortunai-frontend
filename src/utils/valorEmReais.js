/**
 * Valor atual de uma posição em reais, como o backend o calculou (ADR-074).
 *
 * `totalAtual` vem na moeda da posição: somar o de um ativo em dólar como se
 * fosse real inventa patrimônio. `totalAtualBrl` é o valor já convertido, e
 * `null` nele significa "sem câmbio agora". O frontend nunca converte moeda.
 *
 * @param {{totalAtual?: number, totalAtualBrl?: number|null, moeda?: string}} ativo
 * @returns {number|null} null quando não há valor em reais confiável
 */
export function valorEmReais(ativo) {
  // Campo ausente = resposta anterior ao ADR-074, em que tudo era real.
  const bruto = ativo?.totalAtualBrl === undefined && (ativo?.moeda ?? 'BRL') === 'BRL'
    ? ativo?.totalAtual
    : ativo?.totalAtualBrl
  if (bruto === null || bruto === undefined) return null
  const numero = Number(bruto)
  return Number.isFinite(numero) ? numero : null
}

/**
 * Quantas posições em moeda estrangeira ficaram fora dos totais em reais
 * por falta de câmbio (ADR-074, decisão 7: fora da soma, com aviso).
 * Regra única: o card de composição e o panorama do Painel leem daqui.
 *
 * @param {object[]|null} ativos
 * @returns {number}
 */
export function contarSemCambio(ativos) {
  if (!Array.isArray(ativos)) return 0
  return ativos.filter((ativo) => (ativo?.moeda ?? 'BRL') !== 'BRL' && valorEmReais(ativo) === null).length
}
