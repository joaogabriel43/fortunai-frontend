import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@mui/material/styles';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import theme from '@/theme';
import ComposicaoPorTipo from '../ComposicaoPorTipo';
import AlocacaoAtivosChart from '../AlocacaoAtivosChart';

// Referência estável: um objeto novo a cada render refaria a busca em loop.
vi.mock('../../../contexts/AuthContext', () => {
    const user = { id: 'user-123' };
    return { useAuth: () => ({ user }) };
});

vi.mock('../../../services/api', () => ({ default: { get: vi.fn() } }));

vi.mock('../../../utils/apiErrorUtils', () => ({ logErroSeguro: vi.fn() }));

import api from '../../../services/api';

// Total R$ 10.000,00: Ações 3.000 | FIIs 2.000 | Renda fixa 2.500 |
// Exterior 1.000 | Cripto 1.000 | Outros (tipo novo ou ausente) 500.
// 12 ativos: os 2 menores (PEQ3 60, MIN11 40) ficam fora do top 10.
const carteira = [
    { ticker: 'AAAA3', tipoAtivo: 'ACAO', totalAtual: 1940 },
    { ticker: 'BBBB3', tipoAtivo: 'ACAO', totalAtual: 1000 },
    { ticker: 'PEQ3', tipoAtivo: 'ACAO', totalAtual: 60 },
    { ticker: 'HGLG11', tipoAtivo: 'FUNDO_IMOBILIARIO', totalAtual: 1460 },
    { ticker: 'KNRI11', tipoAtivo: 'FUNDO_IMOBILIARIO', totalAtual: 500 },
    { ticker: 'MIN11', tipoAtivo: 'FUNDO_IMOBILIARIO', totalAtual: 40 },
    { ticker: 'TESOURO', tipoAtivo: 'RENDA_FIXA', totalAtual: 2500 },
    { ticker: 'IVVB11', tipoAtivo: 'EXTERIOR', totalAtual: 1000 },
    { ticker: 'BTC', tipoAtivo: 'CRIPTOMOEDA', totalAtual: 800 },
    { ticker: 'ETH', tipoAtivo: 'CRIPTOMOEDA', totalAtual: 200 },
    { ticker: 'XYZ', tipoAtivo: 'TIPO_NOVO', totalAtual: 300 },
    { ticker: 'ABC', totalAtual: 200 },
];

// Intl usa espaço não separável entre "R$" e o número.
const texto = (el) => el.textContent.replace(/\s/g, ' ');

const comTema = (ui) => render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>);

beforeEach(() => {
    vi.clearAllMocks();
});

describe('ComposicaoPorTipo', () => {
    it('legenda por tipo, na ordem fixa, com valor e percentual exatos', () => {
        comTema(<ComposicaoPorTipo ativos={carteira} />);

        const linhas = within(screen.getByRole('list', { name: 'Valor por tipo de ativo' })).getAllByRole('listitem');
        expect(linhas.map(texto)).toEqual([
            'AçõesR$ 3.000,0030,0%',
            'FIIsR$ 2.000,0020,0%',
            'Renda fixaR$ 2.500,0025,0%',
            'ExteriorR$ 1.000,0010,0%',
            'CriptoR$ 1.000,0010,0%',
            'OutrosR$ 500,005,0%',
        ]);
        // Total por extenso fecha a legenda, fora da lista de tipos.
        expect(texto(screen.getByTestId('composicao-total'))).toBe('TotalR$ 10.000,00100,0%');
    });

    it('rosca descreve a divisão por tipo e o total para leitor de tela', () => {
        comTema(<ComposicaoPorTipo ativos={carteira} />);

        const rosca = screen.getByRole('img', { name: /^Composição por tipo de ativo/ });
        expect(rosca.getAttribute('aria-label').replace(/\s/g, ' ')).toBe(
            'Composição por tipo de ativo: Ações 30,0%, FIIs 20,0%, Renda fixa 25,0%, '
                + 'Exterior 10,0%, Cripto 10,0%, Outros 5,0%. Total R$ 10.000,00.',
        );
        expect(within(rosca).getByText('Total')).toBeInTheDocument();
    });

    it('mostra os 10 maiores ativos em ordem, com barra na cor do tipo e na mesma escala', () => {
        comTema(<ComposicaoPorTipo ativos={carteira} />);

        const barras = screen.getByTestId('composicao-barras');
        const tickers = within(barras)
            .getAllByRole('listitem')
            .slice(0, 10)
            .map((li) => li.querySelector('p, span').textContent);
        expect(tickers).toEqual(['TESOURO', 'AAAA3', 'HGLG11', 'BBBB3', 'IVVB11', 'BTC', 'KNRI11', 'XYZ', 'ABC', 'ETH']);

        // Escala = o maior ativo (2.500): 500 ocupa 20% e o "Outros" (100), 4%.
        expect(screen.getByTestId('barra-TESOURO').style.width).toBe('100%');
        expect(screen.getByTestId('barra-KNRI11').style.width).toBe('20%');
        expect(screen.getByTestId('barra-outros').style.width).toBe('4%');
        expect(screen.getByTestId('barra-KNRI11')).toHaveStyle({
            backgroundColor: 'var(--fa-palette-tipoAtivo-FUNDO_IMOBILIARIO)',
        });
    });

    it('"Outros" soma o restante e revela os ativos ao expandir', () => {
        comTema(<ComposicaoPorTipo ativos={carteira} />);

        const botao = screen.getByRole('button', { name: 'Outros (2 ativos)' });
        const demais = screen.getByTestId('composicao-demais');
        expect(botao).toHaveAttribute('aria-expanded', 'false');
        expect(botao).toHaveAttribute('aria-controls', demais.id);
        expect(demais).not.toBeVisible();
        expect(texto(botao.closest('li'))).toContain('R$ 100,001,0%');
        expect(screen.queryByText('PEQ3')).not.toBeInTheDocument();

        fireEvent.click(botao);

        expect(botao).toHaveAttribute('aria-expanded', 'true');
        expect(demais).toBeVisible();
        expect(within(demais).getAllByRole('listitem').map(texto)).toEqual([
            'PEQ3AçõesR$ 60,000,6%',
            'MIN11FIIsR$ 40,000,4%',
        ]);
    });

    it('um ativo só fora do top 10 usa o singular', () => {
        comTema(<ComposicaoPorTipo ativos={carteira.filter((a) => a.ticker !== 'MIN11')} />);

        expect(screen.getByRole('button', { name: 'Outros (1 ativo)' })).toBeInTheDocument();
    });

    it('até 10 ativos não há "Outros"', () => {
        comTema(<ComposicaoPorTipo ativos={carteira.slice(0, 10)} />);

        expect(screen.queryByRole('button', { name: /^Outros/ })).not.toBeInTheDocument();
        expect(screen.queryByTestId('barra-outros')).not.toBeInTheDocument();
    });

    it('sem nenhum ativo convida a adicionar', () => {
        comTema(<ComposicaoPorTipo ativos={[]} />);

        expect(screen.getByText('Adicione ativos para ver sua composição')).toBeInTheDocument();
        expect(screen.queryByTestId('composicao-por-tipo')).not.toBeInTheDocument();
    });

    it('posições valendo zero mostram mensagem neutra, não o convite para adicionar', () => {
        comTema(
            <ComposicaoPorTipo
                ativos={[
                    { ticker: 'ZERO3', tipoAtivo: 'ACAO', totalAtual: 0 },
                    { ticker: 'NADA11', tipoAtivo: 'FUNDO_IMOBILIARIO', totalAtual: 0 },
                ]}
            />,
        );

        expect(screen.getByText('Suas posições não têm valor para exibir no gráfico agora.')).toBeInTheDocument();
        expect(screen.queryByText('Adicione ativos para ver sua composição')).not.toBeInTheDocument();
        expect(screen.queryByTestId('composicao-por-tipo')).not.toBeInTheDocument();
    });
});

describe('ComposicaoPorTipo sem câmbio', () => {
    const spy = { ticker: 'SPY', tipoAtivo: 'EXTERIOR', moeda: 'USD', totalAtual: 100, totalAtualBrl: null };

    it('avisa quantos ativos ficaram fora do total', () => {
        comTema(<ComposicaoPorTipo ativos={[...carteira, spy, { ...spy, ticker: 'PGX' }]} />);

        expect(screen.getByRole('status')).toHaveTextContent(
            '2 ativos em moeda estrangeira ficaram fora do total: câmbio indisponível no momento.',
        );
        expect(texto(screen.getByTestId('composicao-total'))).toBe('TotalR$ 10.000,00100,0%');
    });

    it('carteira só em dólar mostra o aviso, não o convite para adicionar ativos', () => {
        comTema(<ComposicaoPorTipo ativos={[spy]} />);

        expect(screen.getByRole('status')).toHaveTextContent(
            '1 ativo em moeda estrangeira ficou fora do total: câmbio indisponível no momento.',
        );
        expect(screen.queryByText('Adicione ativos para ver sua composição')).not.toBeInTheDocument();
    });

    it('com câmbio não há aviso', () => {
        comTema(<ComposicaoPorTipo ativos={carteira} />);

        expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });
});

describe('AlocacaoAtivosChart (Investimentos)', () => {
    it('busca a carteira do usuário e mostra a composição por tipo', async () => {
        api.get.mockResolvedValue({ data: carteira });

        comTema(<AlocacaoAtivosChart />);

        expect(screen.getByTestId('composicao-carregando')).toBeInTheDocument();
        expect(await screen.findByTestId('legenda-RENDA_FIXA')).toHaveTextContent(/25,0%/);
        expect(api.get).toHaveBeenCalledTimes(1);
        expect(api.get).toHaveBeenCalledWith('/investimentos/dashboard/user-123');
    });

    it('falha na busca mostra o erro em vez da composição', async () => {
        api.get.mockRejectedValue(new Error('rede'));

        comTema(<AlocacaoAtivosChart />);

        expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a composição da carteira.');
        expect(screen.queryByTestId('composicao-por-tipo')).not.toBeInTheDocument();
    });

    it('carteira vazia mostra o estado vazio', async () => {
        api.get.mockResolvedValue({ data: [] });

        comTema(<AlocacaoAtivosChart />);

        await waitFor(() => expect(screen.getByText('Adicione ativos para ver sua composição')).toBeInTheDocument());
    });
});

describe('regressão: aviso sem câmbio lido duas vezes / texto com resumo fora do ar', () => {
    it('em Investimentos o aviso do card continua sendo região viva', async () => {
        const spy = { ticker: 'SPY', tipoAtivo: 'EXTERIOR', moeda: 'USD', totalAtual: 100, totalAtualBrl: null };
        api.get.mockResolvedValue({ data: [...carteira, spy] });

        comTema(<AlocacaoAtivosChart />);

        expect((await screen.findByRole('status')).textContent).toBe(
            '1 ativo em moeda estrangeira ficou fora do total: câmbio indisponível no momento.',
        );
    });
});
