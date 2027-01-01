// src/components/investimentos/montarComposicao.js
// ───────────────────────────────────────────────────────────────────
// Monta a composição da carteira para exibição: totais por tipo, os
// maiores ativos e o agrupamento do restante. Só apresentação — soma
// valores que o backend já calculou e deriva a fatia de cada um no
// total exibido. Nenhuma métrica financeira nasce aqui.

import { valorEmReais } from '../../utils/valorEmReais';
import { GRUPOS_ATIVO, GRUPO_OUTROS, grupoDoTipo } from '../../constants/gruposAtivo';

export const LIMITE_MAIORES = 10;

const percentual = new Intl.NumberFormat('pt-BR', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
});

/** Fração (0–1) como percentual pt-BR com uma casa: 0.832 -> "83,2%". */
export const formatPercentual = (fracao) => percentual.format(fracao);

// Soma em centavos inteiros para não acumular erro de ponto flutuante.
const emCentavos = (valor) => Math.round((valor ?? 0) * 100);
const somar = (itens) => itens.reduce((soma, item) => soma + item.centavos, 0);

/**
 * @param {{ticker: string, tipoAtivo?: string, moeda?: string, totalAtual: number, totalAtualBrl?: number|null}[]} ativos
 * @returns composição em reais; `semCambio` conta as posições em moeda
 *   estrangeira que ficaram fora por falta de conversão no backend
 */
export function montarComposicao(ativos) {
    // Posição sem valor (zero, negativa ou ilegível) não tem fatia a mostrar.
    const lista = Array.isArray(ativos) ? ativos : [];
    const posicoes = lista
        .map((ativo) => ({
            ticker: String(ativo?.ticker ?? ''),
            grupo: grupoDoTipo(ativo?.tipoAtivo),
            centavos: emCentavos(valorEmReais(ativo)),
        }))
        .filter((posicao) => posicao.centavos > 0)
        .sort((a, b) => b.centavos - a.centavos || a.ticker.localeCompare(b.ticker));

    const totalCentavos = somar(posicoes);
    const fatia = (centavos) => ({
        valor: centavos / 100,
        fracao: totalCentavos > 0 ? centavos / totalCentavos : 0,
    });
    const linha = ({ ticker, grupo, centavos }) => ({
        ticker,
        tipo: grupo.tipo,
        label: grupo.label,
        ...fatia(centavos),
    });

    const tipos = [...GRUPOS_ATIVO, GRUPO_OUTROS]
        .map((grupo) => ({
            ...grupo,
            ...fatia(somar(posicoes.filter((posicao) => posicao.grupo.tipo === grupo.tipo))),
        }))
        .filter((tipo) => tipo.valor > 0);

    const resto = posicoes.slice(LIMITE_MAIORES);

    return {
        total: totalCentavos / 100,
        tipos,
        maiores: posicoes.slice(0, LIMITE_MAIORES).map(linha),
        demais: resto.map(linha),
        totalDemais: fatia(somar(resto)),
        semCambio: lista.filter((ativo) => (ativo?.moeda ?? 'BRL') !== 'BRL' && valorEmReais(ativo) === null).length,
    };
}
