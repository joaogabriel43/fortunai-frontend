import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Registro from '../Registro';

vi.mock('../../services/authService', () => ({
  default: { registrar: vi.fn() },
}));
vi.mock('../../services/api', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

import authService from '../../services/authService';
import api from '../../services/api';

const renderRegistro = () =>
  render(
    <MemoryRouter>
      <Registro />
    </MemoryRouter>
  );

const preencher = ({
  email = 'novo@test.com',
  senha = 'senha123',
  confirmarSenha = senha,
  aceitar = true,
} = {}) => {
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/^senha/i), { target: { value: senha } });
  fireEvent.change(screen.getByLabelText(/confirmar senha/i), { target: { value: confirmarSenha } });
  if (aceitar) fireEvent.click(screen.getByRole('checkbox'));
};

describe('Registro — política de senha (ADR-028)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exibe o checklist da política de senha', () => {
    renderRegistro();
    expect(screen.getByText(/mínimo de 8 caracteres/i)).toBeInTheDocument();
    expect(screen.getByText(/pelo menos 1 letra/i)).toBeInTheDocument();
    expect(screen.getByText(/pelo menos 1 número/i)).toBeInTheDocument();
  });

  it('botão fica desabilitado com senha fora da política, mesmo com termos aceitos', () => {
    renderRegistro();
    preencher({ senha: 'abc' });
    expect(screen.getByRole('button', { name: /criar conta/i })).toBeDisabled();
    expect(authService.registrar).not.toHaveBeenCalled();
  });

  it('botão habilita com senha válida + termos aceitos e o registro é chamado', async () => {
    authService.registrar.mockResolvedValueOnce({});
    renderRegistro();
    preencher({ senha: 'senha123' });

    const botao = screen.getByRole('button', { name: /criar conta/i });
    expect(botao).toBeEnabled();

    fireEvent.click(botao);
    await waitFor(() =>
      expect(authService.registrar).toHaveBeenCalledWith('novo@test.com', 'senha123')
    );
  });

  it('400 do backend (política de senha) exibe a mensagem do Bean Validation', async () => {
    authService.registrar.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { fields: { senha: 'A senha deve ter no mínimo 8 caracteres, incluindo pelo menos 1 letra e 1 número.' } },
      },
    });
    renderRegistro();
    preencher({ senha: 'senha123' });
    fireEvent.click(screen.getByRole('button', { name: /criar conta/i }));

    expect(await screen.findByText(/no mínimo 8 caracteres/i)).toBeInTheDocument();
  });

  it('429 do rate limit exibe a mensagem do backend com tempo de espera', async () => {
    authService.registrar.mockRejectedValueOnce({
      response: {
        status: 429,
        data: { erro: 'RATE_LIMIT', mensagem: 'Muitas tentativas. Tente novamente em 3600 segundos.' },
      },
    });
    renderRegistro();
    preencher({ senha: 'senha123' });
    fireEvent.click(screen.getByRole('button', { name: /criar conta/i }));

    expect(await screen.findByText(/muitas tentativas/i)).toBeInTheDocument();
  });
});

describe('Registro — integração com a navegação pública', () => {
  it('exibe o header público com logo e navegação de volta ao início', () => {
    renderRegistro();

    expect(screen.getByTestId('public-header')).toBeInTheDocument();
    expect(screen.getByTestId('theme-toggle')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pondero' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /voltar ao início/i })).toHaveAttribute('href', '/');
  });
});

describe('Registro — confirmação de senha', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('senhas coincidentes habilitam o botão "Criar conta" e o registro é chamado', async () => {
    authService.registrar.mockResolvedValueOnce({});
    renderRegistro();
    preencher({ senha: 'senha123', confirmarSenha: 'senha123' });

    const botao = screen.getByRole('button', { name: /criar conta/i });
    expect(botao).toBeEnabled();

    fireEvent.click(botao);
    await waitFor(() =>
      expect(authService.registrar).toHaveBeenCalledWith('novo@test.com', 'senha123')
    );
  });

  it('senhas diferentes mantêm o botão desabilitado e exibem mensagem de erro', () => {
    renderRegistro();
    preencher({ senha: 'senha123', confirmarSenha: 'senha456' });

    expect(screen.getByRole('button', { name: /criar conta/i })).toBeDisabled();
    expect(screen.getByText(/as senhas não coincidem/i)).toBeInTheDocument();
    expect(authService.registrar).not.toHaveBeenCalled();
  });

  it('não exibe erro de confirmação enquanto o campo "Confirmar senha" está vazio', () => {
    renderRegistro();
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'novo@test.com' } });
    fireEvent.change(screen.getByLabelText(/^senha/i), { target: { value: 'senha123' } });

    expect(screen.queryByText(/as senhas não coincidem/i)).not.toBeInTheDocument();
  });

  it('o campo "Confirmar senha" também tem o botão de mostrar/ocultar senha', () => {
    renderRegistro();
    const confirmarInput = screen.getByLabelText(/confirmar senha/i);
    expect(confirmarInput).toHaveAttribute('type', 'password');

    const botoesMostrar = screen.getAllByRole('button', { name: /mostrar senha/i });
    expect(botoesMostrar.length).toBe(2); // Senha + Confirmar senha

    fireEvent.click(botoesMostrar[1]);
    expect(confirmarInput).toHaveAttribute('type', 'text');
  });
});

describe('regressão: consentimento do Registro usa a versão do servidor', () => {
  const AUTH = { headers: { Authorization: 'Bearer tok-teste' } };
  const postConsentimento = () => api.post.mock.calls.filter(([url]) => url === '/conta/consentimento');

  const registrar = async () => {
    authService.registrar.mockResolvedValueOnce({});
    api.post.mockImplementation((url) =>
      Promise.resolve(url === '/auth/login' ? { data: { token: 'tok-teste' } } : { data: {} })
    );
    renderRegistro();
    preencher({ senha: 'senha123' });
    fireEvent.click(screen.getByRole('button', { name: /criar conta/i }));
    await screen.findByText(/registrado com sucesso/i);
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('status em 2.1: o POST de consentimento sai com 2.1 e o Bearer do login', async () => {
    api.get.mockResolvedValueOnce({ data: { consentido: false, versaoTermos: '2.1', versaoPrivacidade: '2.1' } });
    await registrar();

    expect(api.get).toHaveBeenCalledWith('/conta/consentimento/status', AUTH);
    expect(postConsentimento()).toEqual([
      ['/conta/consentimento', { versaoTermos: '2.1', versaoPrivacidade: '2.1' }, AUTH],
    ]);
  });

  it('GET do status falhou: não envia consentimento', async () => {
    api.get.mockRejectedValueOnce({ response: { status: 500, data: {} } });
    await registrar();

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(postConsentimento()).toEqual([]);
  });

  it('status sem versão: não envia consentimento', async () => {
    api.get.mockResolvedValueOnce({ data: { consentido: false } });
    await registrar();

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(postConsentimento()).toEqual([]);
  });
});
