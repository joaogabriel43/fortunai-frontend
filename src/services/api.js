import axios from 'axios';
import { deveTentarRefresh, ehRotaDeRecuperacaoDeSenha, renovarSessao } from './tokenRefresh';
import { API_BASE_URL } from '../config/apiUrl';

const api = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: false,
});

const ORIGEM_DA_API = new URL(API_BASE_URL, window.location.origin).origin;

// O JWT só vai para o nosso backend: uma URL absoluta (ou `//host`) de outra origem
// sobrescreve o baseURL no axios e levaria o token junto.
const ehNossoBackend = ({ url, baseURL }) =>
    new URL(url ?? '', new URL(baseURL ?? '', window.location.origin)).origin === ORIGEM_DA_API;

// Define default JSON headers for POST requests
api.defaults.headers.post['Content-Type'] = 'application/json';

// Interceptor para adicionar o token JWT ao header de autorização
api.interceptors.request.use(async config => {
    const token = localStorage.getItem('authToken');
    // Recuperação de senha é pública: nunca leva o JWT de uma sessão antiga —
    // nem o do storage, nem o que o login gravou em defaults.headers.common e o
    // axios já fundiu em config.headers antes deste interceptor.
    // Outra origem: mesmo tratamento (o header padrão do login também sai).
    if (ehRotaDeRecuperacaoDeSenha(config.url) || !ehNossoBackend(config)) {
        config.headers.delete('Authorization');
    } else if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    // SEC-03: nada de log de diagnóstico aqui — este interceptor roda em TODA
    // requisição e o console do navegador não é lugar para estado de sessão.
    return config;
});

// Renovação transparente de sessão (ADR-029): 401 ou 403 (o Spring responde 403
// sem corpo para JWT expirado — Http403ForbiddenEntryPoint) → tenta rotacionar o
// refresh token UMA vez e repete a request original. Se a repetição devolver 403
// de novo, é falta de permissão: o erro sobe ao chamador sem logout. Falha na
// rotação = sessão morta → limpa storage e volta ao login.
api.interceptors.response.use(
    (response) => response,
    async (error) => {
        // 401/403 de terceiro não diz nada sobre a nossa sessão: sem refresh e sem logout.
        if (!deveTentarRefresh(error) || !ehNossoBackend(error.config)) {
            return Promise.reject(error);
        }
        error.config._retry = true;
        try {
            const novoToken = await renovarSessao(api);
            error.config.headers.Authorization = `Bearer ${novoToken}`;
            return api.request(error.config);
        } catch {
            localStorage.removeItem('authToken');
            localStorage.removeItem('refreshToken');
            window.location.assign('/login');
            return Promise.reject(error);
        }
    }
);

export default api;
