import ComposicaoPorTipo from '../investimentos/ComposicaoPorTipo'

/**
 * Card de composição do Dashboard: adapta a composição do backend
 * (`{ name, value }`, com `tipoAtivo` quando a carteira o informa) para o
 * componente compartilhado com a tela de Investimentos.
 *
 * @param {{name: string, value: number, tipoAtivo?: string}[]} data
 * @param {boolean} [tiposIndisponiveis] a carteira (fonte dos tipos) falhou
 */
export default function ComposicaoCard({ data, tiposIndisponiveis = false }) {
  if (!data || data.length === 0) return null

  return (
    <ComposicaoPorTipo
      tiposIndisponiveis={tiposIndisponiveis}
      ativos={data.map((item) => ({
        ticker: item.name,
        tipoAtivo: item.tipoAtivo,
        totalAtual: item.value,
      }))}
    />
  )
}
