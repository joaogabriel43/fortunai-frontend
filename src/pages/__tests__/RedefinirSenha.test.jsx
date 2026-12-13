import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import RedefinirSenha from '../RedefinirSenha';
import { AuthProvider, useAuth } from '../../contexts/AuthContext';

vi.mock('../../services/api', () => ({
  default: { post: vi.fn(), get: vi.fn(), defaults: { headers: { common: {} } } },
}));

import api from '../../services/api';

const TOKEN = 'tok-abc-123';
const MENSAGEM_POLITICA = 'A senha precisa ter pelo menos 8 caracteres, com pelo menos 1 letra e 1 número.';
const MENSAGEM_FALHA = 'Não foi possível redefinir a senha agora. Tente novamente em instantes.';

const Rota = () => <div data-testid="rota-atual">{useLocation().pathname}</div>;

// Como no App.jsx: a rota pública fica dentro do AuthProvider.
const renderPagina = (urlDoNavegador, sonda = null) => {
  window.history.replaceState(null, '', urlDoNavegador);
  return render(
    <MemoryRouter initialEntries={['/redefinir-senha']}>
      <AuthProvider>
        {sonda}
        <Routes>
          <Route path="/redefinir-senha" element={<RedefinirSenha />} />
          <Route path="/login" element={<Rota />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
};

const preencher = (senha, confirmar = senha) => {
  fireEvent.change(screen.getByLabelText(/^nova senha/i), { target: { value: senha } });
  fireEvent.change(screen.getByLabelText(/^confirmar nova senha/i), { target: { value: confirmar } });
};

const enviar = () => fireEvent.click(screen.getByRole('button', { name: 'Redefinir senha' }));

const erroHttp = (status, data) => {
  const erro = new Error(`Request failed with status code ${status}`);
  erro.response = { status, data };
  return erro;
};

describe('RedefinirSenha', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  describe('leitura do token', () => {
    it('lê o token do fragmento e limpa o fragmento com replaceState (pathname + search)', () => {
      window.history.replaceState(null, '', '/redefinir-senha?origem=email#token=abc');
      const replaceState = vi.spyOn(window.history, 'replaceState');
      render(
        <MemoryRouter>
          <AuthProvider>
            <RedefinirSenha />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(screen.getByLabelText(/^nova senha/i)).toBeInTheDocument();
      expect(replaceState).toHaveBeenCalledTimes(1);
      expect(replaceState.mock.calls[0][2]).toBe('/redefinir-senha?origem=email');
      expect(window.location.hash).toBe('');
    });

    it('envia exatamente { token, novaSenha } com o token do fragmento', async () => {
      api.post.mockResolvedValue({ status: 204 });
      renderPagina('/redefinir-senha#token=abc');

      preencher('novaSenha1');
      enviar();

      await screen.findByText(/senha redefinida com sucesso/i);
      expect(api.post).toHaveBeenCalledTimes(1);
      expect(api.post).toHaveBeenCalledWith('/auth/senha/redefinir', { token: 'abc', novaSenha: 'novaSenha1' });
    });

    it('?token= na query string é ignorado → link inválido, API nunca chamada', () => {
      renderPagina('/redefinir-senha?token=abc');

      expect(screen.getByText(/link inválido ou expirado/i)).toBeInTheDocument();
      expect(screen.queryByLabelText(/^nova senha/i)).toBeNull();
      expect(screen.getByRole('link', { name: 'Pedir outro link' })).toHaveAttribute('href', '/esqueci-senha');
      expect(api.post).not.toHaveBeenCalled();
    });

    it('nunca grava o token em localStorage/sessionStorage', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      api.post.mockResolvedValue({ status: 204 });
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();
      await screen.findByText(/senha redefinida com sucesso/i);

      const comToken = setItem.mock.calls.filter((args) => args.some((v) => String(v).includes(TOKEN)));
      expect(comToken).toEqual([]);
    });
  });

  describe('política de senha no cliente', () => {
    it.each([
      ['curta', 'abc1234'],
      ['sem número', 'abcdefgh'],
      ['sem letra', '12345678'],
    ])('senha %s → mensagem da política e API não chamada', (_caso, senha) => {
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher(senha);
      enviar();

      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_POLITICA);
      expect(api.post).not.toHaveBeenCalled();
    });

    it('confirmação diferente → "As senhas não coincidem" e API não chamada', () => {
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1', 'novaSenha2');
      enviar();

      expect(screen.getByText('As senhas não coincidem')).toBeInTheDocument();
      expect(api.post).not.toHaveBeenCalled();
    });
  });

  describe('respostas do backend', () => {
    it('204 → mensagem de sucesso e redireciona para /login após 5 s, não antes', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      api.post.mockResolvedValue({ status: 204 });
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Senha redefinida com sucesso. Redirecionando para o login...'
      );
      expect(screen.queryByTestId('rota-atual')).toBeNull();

      // Tempo de leitura para quem usa leitor de tela: aos 2 s ainda está aqui.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(screen.queryByTestId('rota-atual')).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });

      expect((await screen.findByTestId('rota-atual')).textContent).toBe('/login');
    });

    it('500 → erro genérico, formulário segue disponível', async () => {
      api.post.mockRejectedValue(erroHttp(500, {}));
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();

      expect(
        await screen.findByText('Não foi possível redefinir a senha agora. Tente novamente em instantes.')
      ).toBeInTheDocument();
      expect(screen.getByLabelText(/^nova senha/i)).toBeInTheDocument();
      expect(screen.queryByText(MENSAGEM_POLITICA)).toBeNull();
    });

    it('após 500, reenviar posta de novo exatamente o mesmo corpo (mesmo token e mesma senha)', async () => {
      api.post.mockRejectedValue(erroHttp(500, {}));
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();
      await screen.findByText('Não foi possível redefinir a senha agora. Tente novamente em instantes.');

      enviar();
      await vi.waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));

      expect(api.post).toHaveBeenNthCalledWith(2, '/auth/senha/redefinir', {
        token: TOKEN,
        novaSenha: 'novaSenha1',
      });
    });
  });

  // ADR-076: nestas rotas o corpo de erro é exatamente { codigo }, não { erro }.
  describe('regressão: corpo de erro { codigo } do ADR-076', () => {
    it('400 {codigo:TOKEN_INVALIDO} → link inválido com caminho para pedir outro link', async () => {
      api.post.mockRejectedValue(erroHttp(400, { codigo: 'TOKEN_INVALIDO' }));
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();

      expect((await screen.findByText(/link inválido ou expirado/i)).textContent).toBe(
        'Link inválido ou expirado. Peça um novo link para redefinir a senha.'
      );
      expect(screen.getByRole('link', { name: 'Pedir outro link' })).toHaveAttribute('href', '/esqueci-senha');
      expect(screen.queryByLabelText(/^nova senha/i)).toBeNull();
      expect(screen.queryByText(MENSAGEM_POLITICA)).toBeNull();
    });

    it('400 {codigo:SENHA_INVALIDA} → política, formulário usável e o mesmo token no reenvio', async () => {
      api.post
        .mockRejectedValueOnce(erroHttp(400, { codigo: 'SENHA_INVALIDA' }))
        .mockResolvedValueOnce({ status: 204 });
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();

      expect((await screen.findByRole('alert')).textContent).toBe(MENSAGEM_POLITICA);
      expect(screen.queryByText(/link inválido ou expirado/i)).toBeNull();
      expect(screen.queryByText(MENSAGEM_FALHA)).toBeNull();

      // A senha fraca não queima o token: outra senha vai com o mesmo link.
      preencher('outraSenha2');
      enviar();

      await screen.findByText(/senha redefinida com sucesso/i);
      expect(api.post).toHaveBeenNthCalledWith(2, '/auth/senha/redefinir', {
        token: TOKEN,
        novaSenha: 'outraSenha2',
      });
    });

    it.each([
      ['400 sem codigo (JSON malformado)', () => erroHttp(400, { erro: 'Requisição inválida' })],
      ['400 com o código no campo antigo erro', () => erroHttp(400, { erro: 'TOKEN_INVALIDO' })],
      // O backend não devolve 422 nesta rota; se vier, é falha genérica, não política.
      ['422 (fora do contrato do ADR-076)', () => erroHttp(422, { error: 'Unprocessable Entity' })],
      ['erro de rede', () => new Error('Network Error')],
    ])('%s → mensagem genérica, formulário segue usável', async (_caso, criarErro) => {
      api.post.mockRejectedValue(criarErro());
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();

      expect((await screen.findByText(MENSAGEM_FALHA)).textContent).toBe(MENSAGEM_FALHA);
      expect(screen.queryByText(MENSAGEM_POLITICA)).toBeNull();
      expect(screen.queryByText(/link inválido ou expirado/i)).toBeNull();
      expect(screen.getByLabelText(/^nova senha/i)).toBeInTheDocument();
    });
  });

  describe('regressão: 429 com mensagem própria', () => {
    const erro429 = (headers) => {
      const erro = erroHttp(429, { erro: 'RATE_LIMIT', mensagem: 'Muitas tentativas' });
      erro.response.headers = headers;
      return erro;
    };

    it.each([
      ['Retry-After 120', { 'retry-after': '120' }, 'Muitas tentativas. Tente novamente em 2 minutos.'],
      ['Retry-After 61', { 'retry-after': '61' }, 'Muitas tentativas. Tente novamente em 2 minutos.'],
      ['Retry-After 60', { 'retry-after': '60' }, 'Muitas tentativas. Tente novamente em 1 minuto.'],
      ['Retry-After 30', { 'retry-after': '30' }, 'Muitas tentativas. Tente novamente em 30 segundos.'],
      ['Retry-After 1', { 'retry-after': '1' }, 'Muitas tentativas. Tente novamente em 1 segundo.'],
      ['sem Retry-After (CORS não expõe)', {}, 'Muitas tentativas. Tente novamente mais tarde.'],
      ['sem headers', undefined, 'Muitas tentativas. Tente novamente mais tarde.'],
      ['Retry-After em data HTTP', { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' }, 'Muitas tentativas. Tente novamente mais tarde.'],
      ['Retry-After 0', { 'retry-after': '0' }, 'Muitas tentativas. Tente novamente mais tarde.'],
    ])('%s → mensagem exata e o mesmo token no reenvio', async (_caso, headers, esperado) => {
      api.post.mockRejectedValueOnce(erro429(headers)).mockResolvedValueOnce({ status: 204 });
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();

      expect((await screen.findByText(esperado)).textContent).toBe(esperado);
      expect(screen.queryByText(MENSAGEM_FALHA)).toBeNull();
      expect(screen.queryByText(/link inválido ou expirado/i)).toBeNull();

      enviar();
      await screen.findByText(/senha redefinida com sucesso/i);
      expect(api.post).toHaveBeenNthCalledWith(2, '/auth/senha/redefinir', { token: TOKEN, novaSenha: 'novaSenha1' });
    });
  });

  describe('regressão: acessibilidade e duplo envio', () => {
    it('"As senhas não coincidem" é anunciado como alerta', () => {
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1', 'novaSenha2');
      enviar();

      expect(screen.getByRole('alert').textContent).toBe('As senhas não coincidem');
    });

    it('dois envios no mesmo ciclo de render → uma chamada só (guarda por ref)', () => {
      api.post.mockReturnValue(new Promise(() => {}));
      renderPagina(`/redefinir-senha#token=${TOKEN}`);
      preencher('novaSenha1');
      const form = screen.getByRole('button', { name: 'Redefinir senha' }).closest('form');

      act(() => {
        fireEvent.submit(form);
        fireEvent.submit(form);
      });

      expect(api.post).toHaveBeenCalledTimes(1);
    });
  });

  describe('logs sem o token', () => {
    it('500 → nenhum console.error/log/warn contém o token', async () => {
      const spies = ['error', 'log', 'warn'].map((nome) => vi.spyOn(console, nome).mockImplementation(() => {}));
      api.post.mockRejectedValue(erroHttp(500, {}));
      renderPagina(`/redefinir-senha#token=${TOKEN}`);

      preencher('novaSenha1');
      enviar();
      await screen.findByText('Não foi possível redefinir a senha agora. Tente novamente em instantes.');

      expect(console.error).toHaveBeenCalled();
      const comToken = spies.flatMap((spy) => spy.mock.calls).filter((args) => JSON.stringify(args).includes(TOKEN));
      spies.forEach((spy) => spy.mockRestore());
      expect(comToken).toEqual([]);
    });
  });
});

describe('regressão: 204 encerra também a sessão em memória', () => {
  const JWT_VALIDO = `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.y`;
  let contexto;
  const Sonda = () => {
    contexto = useAuth();
    return <div data-testid="usuario">{contexto.user?.id ?? ''}</div>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('authToken', JWT_VALIDO);
    localStorage.setItem('refreshToken', 'refresh-antigo');
    api.defaults.headers.common.Authorization = `Bearer ${JWT_VALIDO}`;
    api.get.mockResolvedValue({ data: { id: 'user-123' } });
  });

  afterEach(() => {
    localStorage.clear();
    delete api.defaults.headers.common.Authorization;
    window.history.replaceState(null, '', '/');
  });

  it('sem Authorization padrão no axios, usuário e token nulos, e a tela de sucesso fica', async () => {
    api.post.mockResolvedValue({ status: 204 });
    renderPagina(`/redefinir-senha#token=${TOKEN}`, <Sonda />);
    await screen.findByText('user-123');

    preencher('novaSenha1');
    enviar();

    await screen.findByText(/senha redefinida com sucesso/i);
    expect('Authorization' in api.defaults.headers.common).toBe(false);
    expect(contexto.user).toBe(null);
    expect(contexto.token).toBe(null);
    expect(contexto.isAuthenticated).toBe(false);
    expect(localStorage.getItem('authToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(screen.getByTestId('usuario').textContent).toBe('');
    expect(screen.queryByTestId('rota-atual')).toBe(null);
  });

  it('/auth/me da montagem que responde depois do 204 não ressuscita o usuário', async () => {
    let responderMe;
    api.get.mockReturnValue(new Promise((resolve) => { responderMe = resolve; }));
    api.post.mockResolvedValue({ status: 204 });
    renderPagina(`/redefinir-senha#token=${TOKEN}`, <Sonda />);

    preencher('novaSenha1');
    enviar();
    await screen.findByText(/senha redefinida com sucesso/i);
    expect(contexto.token).toBe(null);

    await act(async () => { responderMe({ data: { id: 'user-123' } }); });

    expect(api.get).toHaveBeenCalledWith('/auth/me');
    expect(contexto.user).toBe(null);
    expect(contexto.token).toBe(null);
    expect(screen.getByTestId('usuario').textContent).toBe('');
  });

  it('storage limpo por fora (logout em outra aba) com o /auth/me pendente → user e token nulos', async () => {
    let responderMe;
    api.get.mockReturnValue(new Promise((resolve) => { responderMe = resolve; }));
    renderPagina(`/redefinir-senha#token=${TOKEN}`, <Sonda />);
    expect(api.get).toHaveBeenCalledWith('/auth/me');
    expect(contexto.token).toBe(JWT_VALIDO);

    localStorage.clear();
    await act(async () => { responderMe({ data: { id: 'user-123' } }); });

    expect(contexto.user).toBe(null);
    expect(contexto.token).toBe(null);
    expect(screen.getByTestId('usuario').textContent).toBe('');
  });

  it('falha → a sessão em memória fica como estava', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('500'), { response: { status: 500 } }));
    renderPagina(`/redefinir-senha#token=${TOKEN}`, <Sonda />);
    await screen.findByText('user-123');

    preencher('novaSenha1');
    enviar();

    await screen.findByText(MENSAGEM_FALHA);
    expect(api.defaults.headers.common.Authorization).toBe(`Bearer ${JWT_VALIDO}`);
    expect(contexto.user).toEqual({ id: 'user-123' });
    expect(contexto.token).toBe(JWT_VALIDO);
  });
});
