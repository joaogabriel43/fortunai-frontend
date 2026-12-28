import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'
import LandingPage from '../LandingPage'
import HomeRoute from '../../components/HomeRoute'

vi.mock('../../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
import { useAuth } from '../../contexts/AuthContext'

const renderLanding = () =>
    render(
        <ThemeProvider theme={theme}>
            <MemoryRouter>
                <LandingPage />
            </MemoryRouter>
        </ThemeProvider>
    )

describe('LandingPage — página pública de apresentação (ADR-039)', () => {
    it('posiciona organização financeira integrada como proposta principal', () => {
        renderLanding()

        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            /clareza para organizar suas finanças/i
        )
        expect(screen.getByText('Orçamento e investimentos em uma visão integrada')).toBeInTheDocument()
        expect(screen.getByText('Organização assistida')).toBeInTheDocument()
        expect(screen.getByText('Centralize sua rotina')).toBeInTheDocument()
        expect(screen.queryByText(/recomendação de investimento/i)).not.toBeInTheDocument()
    })

    it('responde no FAQ o que o plano gratuito cobre e o que o Premium aumenta', () => {
        renderLanding()

        expect(screen.getByText('Sim — o plano gratuito cobre orçamento, metas e acompanhamento da carteira, com limites de uso nas análises e na IA. O Premium aumenta esses limites e libera exportação em PDF e alertas de preço.')).toBeInTheDocument()
    })

    describe('regressão: texto da faixa de números estoura a coluna em 375px', () => {
        // jsdom não faz layout: o que dá para travar é a quebra que impede o estouro.
        it.each(['35+', 'Acesso antecipado', 'Dados protegidos', 'R$ 0'])('"%s" pode quebrar dentro da coluna', (numero) => {
            renderLanding()
            expect(getComputedStyle(screen.getByText(numero)).overflowWrap).toBe('anywhere')
        })
    })

    it('expande siglas na primeira menção e mantém a copy de conformidade da main', () => {
        renderLanding()

        expect(screen.getByText('Dados protegidos')).toBeInTheDocument()
        expect(screen.getByText('Dados tratados em conformidade com a LGPD.')).toBeInTheDocument()
        expect(screen.queryByText(/100% em conformidade/i)).not.toBeInTheDocument()
        expect(screen.getAllByText(/Lei Geral de Proteção de Dados \(LGPD\)/)).toHaveLength(1)
        expect(screen.getByText(/assinaturas como Netflix, Uber One e iFood/)).toBeInTheDocument()
    })

    it('apresenta o estágio real do produto sem usar contagem técnica como prova social', () => {
        renderLanding()

        expect(screen.queryByText(/960\+/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/testes automatizados/i)).not.toBeInTheDocument()
        expect(screen.getByText('Pondero está em desenvolvimento')).toBeInTheDocument()
    })

    it('usa o header público compartilhado mantendo a navegação da landing', () => {
        renderLanding()

        const header = screen.getByTestId('public-header')
        expect(header).toBeInTheDocument()
        expect(within(header).getByRole('link', { name: 'Pondero' })).toHaveAttribute('href', '/')
        expect(within(header).getByRole('button', { name: 'Recursos' })).toBeInTheDocument()
    })

    it('renderiza headline, CTAs de cadastro/login e footer legal', () => {
        renderLanding()
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/finanças/i)

        // CTA primário aponta para o registro; secundário para o login
        expect(screen.getByTestId('landing-cta-hero')).toHaveAttribute('href', '/registrar')
        expect(screen.getByTestId('landing-btn-criar-conta')).toHaveAttribute('href', '/registrar')
        expect(screen.getByTestId('landing-btn-entrar')).toHaveAttribute('href', '/login')
        expect(screen.getByTestId('landing-cta-final')).toHaveAttribute('href', '/registrar')

        // Links legais (LGPD) presentes
        expect(screen.getByText('Termos de Uso')).toHaveAttribute('href', '/termos')
        expect(screen.getByText('Política de Privacidade')).toHaveAttribute('href', '/privacidade')
    })

    // 4 e não 6: "Orçamento a dois" (COMPARTILHAMENTO_HABILITADO) e IR (IR_APURACAO_HABILITADA) escondidos
    // (src/config/features.js). Cada flag ligada devolve um card.
    it('mostra as 4 features (Orçamento a dois e IR escondidos)', () => {
        renderLanding()
        expect(screen.getAllByTestId('landing-feature-card')).toHaveLength(4)
    })

    it('oferece o alternador de tema no header público da landing', () => {
        renderLanding()
        const header = screen.getByTestId('public-header')
        expect(within(header).getByTestId('theme-toggle')).toBeInTheDocument()
    })

    describe('regressão: placeholder "imagem em breve" exposto na landing pública', () => {
        it('não renderiza o placeholder da prévia do dashboard', () => {
            renderLanding()
            expect(screen.queryByTestId('landing-placeholder-screenshot')).not.toBeInTheDocument()
            expect(screen.queryByText(/imagem em breve/i)).not.toBeInTheDocument()
        })
    })

    describe('regressão: bloco de vídeo "em breve" exposto na landing pública', () => {
        it('não renderiza placeholder nem texto de vídeo de demonstração', () => {
            renderLanding()
            expect(screen.queryByTestId('landing-placeholder-video')).not.toBeInTheDocument()
            expect(screen.queryByText(/Vídeo de demonstração/i)).not.toBeInTheDocument()
        })
    })

    it('não faz nenhuma chamada de API (página 100% estática)', () => {
        // sem mock de api: se algum fetch/api fosse chamado, o import real de axios
        // dispararia rede no jsdom e o teste falharia por unhandled rejection
        renderLanding()
        expect(screen.getAllByTestId('landing-feature-card')).toHaveLength(4)
    })
})

describe('HomeRoute — porta de entrada da rota /', () => {
    const LANDING_STUB = <div data-testid="landing-stub" />
    beforeEach(() => vi.clearAllMocks())

    const renderHome = () =>
        render(
            <ThemeProvider theme={theme}>
                <MemoryRouter initialEntries={['/']}>
                    <HomeRoute landing={LANDING_STUB} />
                </MemoryRouter>
            </ThemeProvider>
        )

    it('visitante (não autenticado) vê a landing', () => {
        useAuth.mockReturnValue({ isAuthenticated: false, loading: false })
        renderHome()
        expect(screen.getByTestId('landing-stub')).toBeInTheDocument()
    })

    it('enquanto a sessão carrega, não renderiza nada (sem flash)', () => {
        useAuth.mockReturnValue({ isAuthenticated: false, loading: true })
        renderHome()
        expect(screen.queryByTestId('landing-stub')).not.toBeInTheDocument()
    })

    it('usuário autenticado é redirecionado (landing não aparece)', () => {
        useAuth.mockReturnValue({ isAuthenticated: true, loading: false })
        renderHome()
        expect(screen.queryByTestId('landing-stub')).not.toBeInTheDocument()
    })
})
