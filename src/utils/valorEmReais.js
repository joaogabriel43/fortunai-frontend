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
