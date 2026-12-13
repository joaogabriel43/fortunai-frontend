import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import HomeRoute from './components/HomeRoute';
import ErrorBoundary from './components/ErrorBoundary';
import PageLoader from './components/ui/PageLoader';
import ConsentimentoModal from './components/ConsentimentoModal';
import { versoesDoStatus } from './utils/consentimento';
import TutorialOnboarding from './components/onboarding/TutorialOnboarding';
import PWAInstallBanner from './components/pwa/PWAInstallBanner';
import CookieConsentBanner from './components/consent/CookieConsentBanner';
import OfflinePage from './components/pwa/OfflinePage';
import api from './services/api';
import usePagamentosHabilitados from './hooks/usePagamentosHabilitados';

const LandingPage             = lazy(() => import('./pages/LandingPage'));
const LoginPage               = lazy(() => import('./pages/LoginPage'));
const Registro                = lazy(() => import('./pages/Registro'));
const Dashboard               = lazy(() => import('./pages/Dashboard'));
const Chat                    = lazy(() => import('./pages/Chat'));
const Orcamento               = lazy(() => import('./pages/Orcamento'));
const Investimentos           = lazy(() => import('./pages/Investimentos'));
const Questionario            = lazy(() => import('./pages/Questionario'));
const FluxoCaixa              = lazy(() => import('./pages/FluxoCaixa'));
const Metas                   = lazy(() => import('./pages/Metas'));
const Configuracoes           = lazy(() => import('./pages/Configuracoes'));
const CalculadorasPage        = lazy(() => import('./pages/CalculadorasPage'));
const StatusPage              = lazy(() => import('./pages/StatusPage'));
const NotFound                = lazy(() => import('./pages/NotFound'));
const PlanoPage               = lazy(() => import('./pages/PlanoPage'));
const CheckoutRetorno         = lazy(() => import('./pages/CheckoutRetorno'));
const IrPage                  = lazy(() => import('./pages/IrPage'));
const ResumoInteligente       = lazy(() => import('./pages/ResumoInteligente'));
const TermosUsoPage           = lazy(() => import('./pages/TermosUsoPage'));
const PoliticaPrivacidadePage = lazy(() => import('./pages/PoliticaPrivacidadePage'));

/**
 * Status do consentimento (B6): { pendente, versaoTermos, versaoPrivacidade } ou null.
 * null = falha ou status sem as versões vigentes: sem modal e sem aceite (fail-closed, nunca
 * as constantes do bundle). pendente ausente = backend antigo, decide só por consentido.
 */
const buscarStatusConsentimento = () => api.get('/conta/consentimento/status')
    .then(res => {
        const versoes = versoesDoStatus(res.data);
        return versoes && { pendente: res.data.pendente === true || !res.data.consentido, ...versoes };
    })
    .catch(() => null); // falha silenciosa — não bloqueia o uso

/**
 * Rotas onde o ConsentimentoModal NÃO deve aparecer:
 * - Páginas legais (usuário precisa conseguir LER antes de aceitar)
 * - Páginas públicas de auth (sem sessão ativa ainda)
 */
const ROTAS_SEM_MODAL = ['/termos', '/privacidade', '/login', '/registrar', '/status'];

/** Rota que só existe com os pagamentos liberados (constante + /api/features, ADR-073). */
function SoComPagamentos({ children }) {
    const liberado = usePagamentosHabilitados();
    if (liberado === null) return <PageLoader />;
    return liberado ? children : <NotFound />;
}

/**
 * Wrapper interno (dentro de AuthProvider + Router) — controla os overlays globais:
 * 1. ConsentimentoModal LGPD — exibido PRIMEIRO, bloqueia tutorial até aceite
 * 2. TutorialOnboarding — exibido APÓS consentimento aceito
 * 3. PWAInstallBanner e OfflinePage — sem restrição de consentimento
 *
 * FIX: ConsentimentoModal suprimido em /termos e /privacidade para que o usuário
 * consiga ler os documentos antes de aceitar.
 */
export function AppContent({ children }) {
    const { user } = useAuth();
    const location = useLocation();
    // Um estado só: pendência e versões vêm sempre da mesma resposta do status
    const [consentimento, setConsentimento] = useState(null);
    const userId = user?.id;
    // Dono do status na tela: a releitura do 400 só grava se ainda for o mesmo usuário
    const userIdAtual = useRef(userId);

    useEffect(() => {
        userIdAtual.current = userId;
        setConsentimento(null);
        if (!userId) return;
        // Resposta atrasada do usuário anterior (troca de conta) é descartada
        let ignore = false;
        buscarStatusConsentimento().then(s => { if (!ignore && s) setConsentimento(s); });
        return () => { ignore = true; };
    }, [userId]);

    // 400 VERSAO_CONSENTIMENTO_INVALIDA: relê o status. Devolve a promise para o modal esperar a releitura.
    // Resposta de outro usuário (logout ou troca de conta no meio) é descartada. Sem status válido
    // a promise rejeita: o modal mostra o erro genérico em vez de fingir que a versão foi atualizada.
    const recarregarStatus = () => {
        const doPedido = userId;
        return buscarStatusConsentimento().then(s => {
            if (userIdAtual.current !== doPedido) return;
            if (!s) throw new Error('Status do consentimento indisponível');
            setConsentimento(s);
        });
    };

    const consentimentoPendente = consentimento?.pendente === true;
    // Modal só aparece em rotas que não sejam as páginas legais/auth
    const exibirModal = consentimentoPendente &&
        !ROTAS_SEM_MODAL.includes(location.pathname);

    return (
        <>
            {children}

            {/* ConsentimentoModal — PRIMEIRO overlay (bloqueia tutorial enquanto pendente) */}
            <ConsentimentoModal
                open={exibirModal}
                onAceitar={() => setConsentimento(null)}
                onVersaoInvalida={recarregarStatus}
                versaoTermos={consentimento?.versaoTermos}
                versaoPrivacidade={consentimento?.versaoPrivacidade}
            />

            {/* TutorialOnboarding — só exibido APÓS consentimento aceito
                Se consentimentoPendente, não renderiza para evitar conflito de overlays */}
            {!consentimentoPendente && <TutorialOnboarding />}

            <CookieConsentBanner />
            <PWAInstallBanner />
            <OfflinePage />
        </>
    );
}

function App() {
    return (
        <Router>
            <AuthProvider>
              <ErrorBoundary>
                <AppContent>
                  <Suspense fallback={<PageLoader />}>
                    <Routes>
                        {/* Rotas Públicas — acessíveis sem login (inclui páginas legais LGPD) */}
                        {/* Landing page (ADR-039): visitante vê a apresentação; logado vai ao dashboard */}
                        <Route path="/" element={<HomeRoute landing={<LandingPage />} />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/registrar" element={<Registro />} />
                        <Route path="/status" element={<StatusPage />} />
                        <Route path="/termos" element={<TermosUsoPage />} />
                        <Route path="/privacidade" element={<PoliticaPrivacidadePage />} />

                        {/* Rotas Protegidas aninhadas sob o ProtectedRoute */}
                        <Route element={<ProtectedRoute />}>
                            <Route path="/dashboard" element={<Dashboard />} />
                            <Route path="/chat" element={<Chat />} />
                            <Route path="/orcamento" element={<Orcamento />} />
                            <Route path="/investimentos" element={<Investimentos />} />
                            <Route path="/questionario" element={<Questionario />} />
                            <Route path="/questionario-perfil" element={<Questionario />} />
                            <Route path="/fire-calculator" element={<Navigate to="/calculadoras" replace />} />
                            <Route path="/fluxo-caixa" element={<FluxoCaixa />} />
                            <Route path="/metas" element={<Metas />} />
                            <Route path="/configuracoes" element={<Configuracoes />} />
                            <Route path="/calculadoras" element={<CalculadorasPage />} />
                            <Route path="/plano" element={<PlanoPage />} />
                            <Route path="/plano/retorno" element={<SoComPagamentos><CheckoutRetorno /></SoComPagamentos>} />
                            <Route path="/ir" element={<IrPage />} />
                            <Route path="/resumo" element={<ResumoInteligente />} />
                        </Route>

                        {/* Rota Catch-all para caminhos não encontrados */}
                        <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </AppContent>
              </ErrorBoundary>
            </AuthProvider>
        </Router>
    );
}

export default App;
