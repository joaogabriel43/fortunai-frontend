import { describe, it, expect } from 'vitest';
import { LIMITE_MAIORES, formatPercentual, montarComposicao } from '../montarComposicao';

const ativo = (ticker, tipoAtivo, totalAtual) => ({ ticker, tipoAtivo, totalAtual });

describe('montarComposicao', () => {
    it('entrada vazia ou inválida não tem composição', () => {
        for (const entrada of [[], null, undefined, 'x']) {
            expect(montarComposicao(entrada)).toEqual({
                total: 0,
                tipos: [],
                maiores: [],
                demais: [],
                totalDemais: { valor: 0, fracao: 0 },
                semCambio: 0,
            });
        }
    });

    it('soma por tipo em centavos, sem erro de ponto flutuante (0,10 + 0,20 = 0,30)', () => {
        const { total, tipos } = montarComposicao([ativo('AAAA3', 'ACAO', 0.1), ativo('BBBB3', 'ACAO', 0.2)]);

        expect(total).toBe(0.3);
        expect(tipos).toEqual([{ tipo: 'ACAO', label: 'Ações', valor: 0.3, fracao: 1 }]);
    });

    it('tipos seguem a ordem fixa, sem tipo vazio, e tipo desconhecido ou ausente vai para Outros', () => {
        const { tipos } = montarComposicao([
            ativo('XYZ', 'NOVO_TIPO', 100),
            ativo('BTC', 'CRIPTOMOEDA', 200),
            ativo('SEMTIPO', undefined, 100),
            ativo('PETR4', 'ACAO', 600),
        ]);

        expect(tipos.map((t) => [t.tipo, t.valor, t.fracao])).toEqual([
            ['ACAO', 600, 0.6],
            ['CRIPTOMOEDA', 200, 0.2],
            ['OUTROS', 200, 0.2],
        ]);
    });

    it('descarta posição zerada, negativa ou ilegível', () => {
        const { total, maiores } = montarComposicao([
            ativo('ZERO3', 'ACAO', 0),
            ativo('NEG3', 'ACAO', -50),
            ativo('NAN3', 'ACAO', 'abc'),
            ativo('PETR4', 'ACAO', 10),
        ]);

        expect(total).toBe(10);
        expect(maiores.map((a) => a.ticker)).toEqual(['PETR4']);
    });

    it(`mantém os ${LIMITE_MAIORES} maiores (empate pelo ticker) e soma o restante`, () => {
        const ativos = Array.from({ length: 12 }, (_, i) => ativo(`T${String(i).padStart(2, '0')}`, 'ACAO', 100));
        ativos.push(ativo('MAIOR3', 'EXTERIOR', 800));

        const { total, maiores, demais, totalDemais } = montarComposicao(ativos);

        expect(total).toBe(2000);
        expect(maiores).toHaveLength(10);
        expect(maiores[0]).toEqual({ ticker: 'MAIOR3', tipo: 'EXTERIOR', label: 'Exterior', valor: 800, fracao: 0.4 });
        expect(maiores[9].ticker).toBe('T08');
        expect(demais.map((a) => a.ticker)).toEqual(['T09', 'T10', 'T11']);
        expect(totalDemais).toEqual({ valor: 300, fracao: 0.15 });
    });
});

describe('regressão: posição em dólar somada como se fosse real', () => {
    const petr = { ticker: 'PETR4', tipoAtivo: 'ACAO', moeda: 'BRL', totalAtual: 450, totalAtualBrl: 450 };
    const spy = { ticker: 'SPY', tipoAtivo: 'EXTERIOR', moeda: 'USD', totalAtual: 100, totalAtualBrl: 550 };

    it('usa o valor em reais calculado pelo backend', () => {
        const { total, maiores, semCambio } = montarComposicao([petr, spy]);

        expect(total).toBe(1000);
        expect(maiores.map((a) => [a.ticker, a.valor, a.fracao])).toEqual([['SPY', 550, 0.55], ['PETR4', 450, 0.45]]);
        expect(semCambio).toBe(0);
    });

    it('sem câmbio, a posição fica fora e é contada', () => {
        const { total, tipos, semCambio } = montarComposicao([petr, { ...spy, totalAtualBrl: null }]);

        expect(total).toBe(450);
        expect(tipos.map((t) => t.tipo)).toEqual(['ACAO']);
        expect(semCambio).toBe(1);
    });
});

describe('formatPercentual', () => {
    it('formata fração como percentual pt-BR com uma casa', () => {
        expect(formatPercentual(0.832)).toBe('83,2%');
        expect(formatPercentual(0.05)).toBe('5,0%');
        expect(formatPercentual(1)).toBe('100,0%');
    });
});
