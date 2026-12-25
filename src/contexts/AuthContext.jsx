import React, { createContext, useState, useContext, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { login as authLogin, logout as authLogout, getToken as getStoredToken } from '../services/authService';

// Export nomeado exigido
export const AuthContext = createContext(null);

// L-5 (auditoria 2026-09-12): lê o `exp` do payload do JWT (base64url) só para decidir se a sessão
// local ainda faz sentido — NÃO verifica assinatura (isso é papel do backend). Token ilegível ou
// sem `exp` conta como expirado (fail-closed).
// Payload decodificado, ou null se o token for ilegível.
const lerPayload = (jwt) => {
    try {
        return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    } catch (_) {
        return null;
    }
};

// Devolve o `exp` em milissegundos, ou NaN se o token for ilegível ou não tiver `exp` numérico.
const expiracaoMs = (jwt) => {
    const exp = lerPayload(jwt)?.exp;
    return typeof exp === 'number' ? exp * 1000 : NaN;
};

// F-115: o token relido do storage é de outro usuário quando os dois `sub` são legíveis e
// diferentes. Token ilegível não conta aqui: segue o caminho de hoje (fail-closed pelo `exp`).
const subDoToken = (jwt) => {
    const sub = lerPayload(jwt)?.sub;
    return typeof sub === 'string' ? sub : null;
};
const deOutroUsuario = (relido, atual) => {
    const subRelido = subDoToken(relido);
    const subAtual = subDoToken(atual);
    return !!subRelido && !!subAtual && subRelido !== subAtual;
};

// NaN > x é false: token ilegível conta como expirado.
const tokenExpirado = (jwt) => !(expiracaoMs(jwt) > Date.now());

// Maior atraso que o setTimeout aceita (~24,8 dias); acima disso ele dispara na hora.
const MAX_ATRASO_TIMER_MS = 2 ** 31 - 1;

// Access token vencido continua sendo sessão válida enquanto houver refresh token: o interceptor
// do api.js renova no primeiro 401 (ADR-029). Sem refresh, não há como a sessão se recuperar.
const sessaoValida = (jwt) =>
    !!jwt && (!tokenExpirado(jwt) || !!localStorage.getItem('refreshToken'));

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(null);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    // F-115: reload() não descarrega a página na hora, e o evento storage e a volta do /auth/me
    // podem pedir cada um o seu. A guarda fica num ref para sobreviver à reexecução dos efeitos.
    const recarregandoRef = useRef(false);
    const recarregar = useCallback(() => {
        if (recarregandoRef.current) return;
        recarregandoRef.current = true;
        window.location.reload();
    }, []);

    // Carrega somente o usuário se houver token armazenado. NÃO redireciona.
    useEffect(() => {
        const existingToken = getStoredToken();
        if (existingToken && !sessaoValida(existingToken)) {
            // L-5: token vencido e sem refresh — descarta sem gastar uma ida ao /auth/me.
            localStorage.removeItem('authToken');
            setLoading(false);
        } else if (existingToken) {
            setToken(existingToken);
            api.get('/auth/me')
                .then(response => {
                    // A sessão pode ter caído enquanto o /auth/me voava (204 do
                    // RedefinirSenha, logout em outra aba): sem token no storage, não
                    // ressuscita o usuário e derruba também o token em memória, senão
                    // o ProtectedRoute renderiza o Layout com user nulo.
                    const atual = getStoredToken();
                    if (atual && deOutroUsuario(atual, existingToken)) {
                        // F-115: outra aba entrou com outra conta enquanto o /auth/me voava.
                        recarregar();
                    } else if (atual) {
                        setUser(response.data);
                    } else {
                        setUser(null);
                        setToken(null);
                    }
                })
                .catch(() => {
                    // F-115: recarregando, o authToken no storage é o da outra aba: não apaga.
                    if (recarregandoRef.current) return;
                    // F-115: a outra aba pode ter gravado outra conta antes de o evento storage chegar.
                    const atual = getStoredToken();
                    if (atual && deOutroUsuario(atual, existingToken)) {
                        recarregar();
                        return;
                    }
                    localStorage.removeItem('authToken');
                    setUser(null);
                    setToken(null);
                    // também zera header default por segurança
                    try { delete api.defaults.headers.common['Authorization']; } catch (_) {}
                })
                // Recarregando, o loading fica de pé: o ProtectedRoute não monta o Layout com user nulo.
                .finally(() => { if (!recarregandoRef.current) setLoading(false); });
        } else {
            setLoading(false);
        }
    }, [recarregar]);

    const login = useCallback(async (credentials) => {
        // Sinaliza início do processo de autenticação
        setLoading(true);
        // remove qualquer Authorization antigo antes de chamar /auth/login
        try { delete api.defaults.headers.common['Authorization']; } catch (_) {}

        const data = await authLogin(credentials.username, credentials.password);
        if (!data?.token) {
            setLoading(false); // garante que o loading finalize em falha precoce
            return data;
        }

        setToken(data.token);
        api.defaults.headers.common['Authorization'] = `Bearer ${data.token}`;

        try {
            const userResponse = await api.get('/auth/me');
            const userData = userResponse.data;
            setUser(userData);
            if (userData && userData.questionarioRespondido === false) {
                navigate('/questionario');
            } else {
                navigate('/dashboard');
            }
        } catch (e) {
            // await: a limpeza do Cache Storage precisa terminar antes de a UI
            // liberar a próxima tentativa de login (F-01).
            await authLogout();
            setUser(null);
            setToken(null);
            try { delete api.defaults.headers.common['Authorization']; } catch (_) {}
        } finally {
            setLoading(false);
        }
        return data;
    }, [navigate, authLogout]);

    // Derruba só a sessão em memória, sem navegar. Usado também pelo
    // RedefinirSenha: no 204 o backend já revogou as sessões e a tela de
    // sucesso precisa continuar de pé até o redirecionamento.
    const encerrarSessaoLocal = useCallback(() => {
        setUser(null);
        setToken(null);
        try { delete api.defaults.headers.common['Authorization']; } catch (_) {}
    }, []);

    // F-01: assíncrono de propósito. A sessão em memória cai imediatamente, mas
    // só navegamos para /login depois que o Cache Storage do usuário anterior
    // foi destruído — antes, a limpeza era uma promise solta e a próxima conta
    // podia logar com o cache da anterior ainda de pé. `authLogout` nunca
    // rejeita e tem teto de tempo próprio, então isto não trava a UI.
    // F-126: `opcoes.state` leva um aviso à tela de login (ex.: e-mail alterado) na
    // mesma e única navegação. Sem argumento, o comportamento é o de sempre.
    const logout = useCallback(async (opcoes) => {
        encerrarSessaoLocal();
        await authLogout();
        if (opcoes?.state) navigate('/login', { replace: true, state: opcoes.state });
        else navigate('/login');
    }, [navigate, encerrarSessaoLocal]);

    // F-110 (L-5): o `isAuthenticated` só é recalculado em render, então um token que vence com a
    // tela parada não deslogava. Um timer no `exp` do token atual reavalia a sessão com o storage
    // daquele momento. Com refresh token NÃO renova por conta própria: renovar sozinho manteria
    // uma sessão ociosa viva para sempre; a próxima requisição passa pelo interceptor (ADR-029).
    // Reexecuta também a cada troca de rota (`logout` depende de `navigate`); é idempotente:
    // a limpeza desfaz timer e listeners e o novo agendamento sai do mesmo `exp`.
    useEffect(() => {
        if (!token) return undefined;
        let timer;
        let encerrado = false;

        const reavaliar = () => {
            if (encerrado || recarregandoRef.current) return;
            const atual = getStoredToken();
            if (atual && atual !== token) {
                if (deOutroUsuario(atual, token)) {
                    // F-115: outra aba entrou com outra conta. Adotar o token deixaria a tela com os
                    // dados de A em memória e as requisições saindo como B: recarrega do zero.
                    encerrado = true;
                    clearTimeout(timer);
                    recarregar();
                    return;
                }
                // O interceptor rotacionou o token: o estado acompanha e o timer é refeito no novo `exp`.
                setToken(atual);
                return;
            }
            if (!sessaoValida(atual)) {
                encerrado = true;
                clearTimeout(timer);
                logout();
                return;
            }
            // O timer é monotônico e o `exp` é relógio de parede: com a hora ajustada para trás ele
            // dispara antes do vencimento. Ainda válido = reagenda (vencido com refresh fica com o interceptor).
            if (!tokenExpirado(atual)) {
                clearTimeout(timer);
                agendar();
            }
        };

        // Encadeia em fatias de no máximo MAX_ATRASO_TIMER_MS; NaN (token ilegível) reavalia na hora.
        const agendar = () => {
            const restante = expiracaoMs(token) - Date.now();
            timer = restante > MAX_ATRASO_TIMER_MS
                ? setTimeout(agendar, MAX_ATRASO_TIMER_MS)
                : setTimeout(reavaliar, Math.max(restante, 0) || 0);
        };

        // Aba em segundo plano ou PC suspenso atrasam o timer: ao voltar, reavalia na hora.
        const aoVoltar = () => {
            if (document.visibilityState === 'visible') reavaliar();
        };

        // F-115: outra aba gravou ou apagou o token (key null = localStorage.clear()). O evento
        // também chega para o sessionStorage, que não guarda o token: esse é ignorado.
        const aoMudarStorage = (evento) => {
            if (evento.storageArea !== localStorage) return;
            if (evento.key === 'authToken' || evento.key === null) reavaliar();
        };

        agendar();
        document.addEventListener('visibilitychange', aoVoltar);
        // Ao acordar o PC com a aba já visível, o visibilitychange pode não vir; o focus vem.
        window.addEventListener('focus', reavaliar);
        window.addEventListener('storage', aoMudarStorage);
        return () => {
            encerrado = true;
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', aoVoltar);
            window.removeEventListener('focus', reavaliar);
            window.removeEventListener('storage', aoMudarStorage);
        };
    }, [token, logout, recarregar]);

    const updateUser = useCallback((partial) => {
        if (partial && typeof partial === 'object' && !Array.isArray(partial)) {
            // Merge parcial: updateUser({ tutorialConcluido: true })
            setUser(prev => prev ? { ...prev, ...partial } : prev)
        } else {
            // Fallback: re-fetch completo (chamada legada sem argumento)
            api.get('/auth/me')
                .then(me => setUser(me.data))
                .catch(() => {/* ignore */})
        }
    }, []);

    const value = useMemo(() => ({
        user,
        token,
        loading,
        login,
        logout,
        encerrarSessaoLocal,
        updateUser,
        isAuthenticated: sessaoValida(token)
    }), [user, token, loading, login, logout, encerrarSessaoLocal, updateUser]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export function useAuth() { return useContext(AuthContext); }
