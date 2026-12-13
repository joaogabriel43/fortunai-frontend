import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EsqueciSenha from '../EsqueciSenha';

vi.mock('../../services/api', () => ({
  default: { post: vi.fn() },
}));

import api from '../../services/api';

const MENSAGEM = 'Se houver uma conta com esse e-mail, enviamos um link.';
const AVISO_SPAM = 'Não recebeu em alguns minutos? Confira a caixa de spam.';
const MENSAGEM_COMPLETA = `${MENSAGEM} ${AVISO_SPAM}`;

const renderPagina = () =>
  render(
    <MemoryRouter>
      <EsqueciSenha />
    </MemoryRouter>
  );

const enviar = (email = 'pessoa@exemplo.com') => {
  fireEvent.change(screen.getByLabelText(/e-mail/i), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
};

describe('EsqueciSenha — mensagem que não revela se a conta existe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('202 → mostra a mensagem exata e chama o serviço com o e-mail digitado', async () => {
    api.post.mockResolvedValue({ status: 202 });
    renderPagina();

    enviar('pessoa@exemplo.com');

    expect(await screen.findByRole('status')).toHaveTextContent(MENSAGEM);
    expect(screen.getByRole('status').textContent).toBe(MENSAGEM_COMPLETA);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith('/auth/senha/esqueci', { email: 'pessoa@exemplo.com' });
  });

  it('500 do backend → mostra a MESMA mensagem do sucesso', async () => {
    const erro = new Error('Request failed with status code 500');
    erro.response = { status: 500, data: { erro: 'ERRO_INTERNO' } };
    api.post.mockRejectedValue(erro);
    renderPagina();

    enviar();

    expect((await screen.findByRole('status')).textContent).toBe(MENSAGEM_COMPLETA);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // 429 saiu desta lista: o limite é só por IP (o limite por e-mail responde 202
  // em silêncio no backend), então ele não revela conta e ganha mensagem própria.
  it.each([400, 404])('%i do backend → mostra a MESMA mensagem do sucesso', async (status) => {
    const erro = new Error(`Request failed with status code ${status}`);
    erro.response = { status, data: {} };
    api.post.mockRejectedValue(erro);
    renderPagina();

    enviar();

    expect((await screen.findByRole('status')).textContent).toBe(MENSAGEM_COMPLETA);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('regressão: 429 e falha de rede não fingem que o link saiu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    [
      '429 (limite por IP)',
      () => Object.assign(new Error('Request failed with status code 429'), {
        response: { status: 429, data: { erro: 'RATE_LIMIT' } },
      }),
      'Muitas tentativas. Tente novamente mais tarde.',
    ],
    ['erro de rede (sem resposta)', () => new Error('Network Error'), 'Sem conexão com o servidor. Tente de novo.'],
  ])('%s → mensagem própria e o formulário pode ser reenviado', async (_caso, criarErro, esperado) => {
    api.post.mockRejectedValueOnce(criarErro()).mockResolvedValueOnce({ status: 202 });
    renderPagina();

    enviar('pessoa@exemplo.com');

    expect((await screen.findByRole('alert')).textContent).toBe(esperado);
    expect(screen.queryByRole('status')).toBeNull();

    // O e-mail segue no campo: reenviar chama o serviço de novo e chega ao 202.
    expect(screen.getByLabelText(/e-mail/i)).toHaveValue('pessoa@exemplo.com');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));

    expect((await screen.findByRole('status')).textContent).toBe(MENSAGEM_COMPLETA);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.post).toHaveBeenCalledTimes(2);
    expect(api.post).toHaveBeenNthCalledWith(2, '/auth/senha/esqueci', { email: 'pessoa@exemplo.com' });
  });

  it('dois envios no mesmo ciclo de render → uma chamada só (guarda por ref)', () => {
    api.post.mockReturnValue(new Promise(() => {}));
    renderPagina();
    fireEvent.change(screen.getByLabelText(/e-mail/i), { target: { value: 'pessoa@exemplo.com' } });
    const form = screen.getByRole('button', { name: 'Enviar link' }).closest('form');

    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    expect(api.post).toHaveBeenCalledTimes(1);
  });
});

describe('regressão: mensagem de erro some quando o e-mail é corrigido', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('429 → alerta na tela; editar o e-mail tira o alerta', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('429'), { response: { status: 429 } }));
    renderPagina();

    enviar('pessoa@exemplo.com');
    expect((await screen.findByRole('alert')).textContent).toBe('Muitas tentativas. Tente novamente mais tarde.');

    fireEvent.change(screen.getByLabelText(/e-mail/i), { target: { value: 'outra@exemplo.com' } });

    expect(screen.queryByRole('alert')).toBe(null);
    expect(screen.getByLabelText(/e-mail/i).value).toBe('outra@exemplo.com');
  });
});
