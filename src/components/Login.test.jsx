import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import Login from './Login';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ login: vi.fn().mockResolvedValue({ token: 'fake' }) }),
}));

const renderLogin = () =>
  render(
    <MemoryRouter>
      <Login />
    </MemoryRouter>
  );

describe('Login — integração com a navegação pública', () => {
  it('exibe o header público com logo e navegação de volta ao início', () => {
    renderLogin();

    expect(screen.getByTestId('public-header')).toBeInTheDocument();
    expect(screen.getByTestId('theme-toggle')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pondero' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: /voltar ao início/i })).toHaveAttribute('href', '/');
  });
});

describe('Login — recuperação de senha', () => {
  it('link "Esqueci minha senha" aponta para /esqueci-senha', () => {
    renderLogin();

    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute('href', '/esqueci-senha');
  });
});

describe('Login — mostrar/ocultar senha', () => {
  it('campo de senha começa oculto (type="password") com botão "Mostrar senha"', () => {
    renderLogin();

    expect(screen.getByLabelText(/^senha/i)).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: /mostrar senha/i })).toBeInTheDocument();
  });

  it('clicar no ícone de olho revela a senha (type="text")', () => {
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: /mostrar senha/i }));

    expect(screen.getByLabelText(/^senha/i)).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /ocultar senha/i })).toBeInTheDocument();
  });
});

describe('regressão: aviso de e-mail alterado no login', () => {
  const AVISO = 'E-mail alterado. Entre novamente com o novo e-mail.';

  it('mostra o aviso quando a navegação traz state.emailAlterado', () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { emailAlterado: true } }]}>
        <Login />
      </MemoryRouter>
    );

    expect(screen.getByText(AVISO)).toBeInTheDocument();
  });

  it('limpa o state do histórico e mantém o aviso na tela', () => {
    const Sonda = () => <span data-testid="state">{JSON.stringify(useLocation().state)}</span>;
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { emailAlterado: true } }]}>
        <Login />
        <Sonda />
      </MemoryRouter>
    );

    expect(screen.getByTestId('state').textContent).toBe('null');
    expect(screen.getByText(AVISO)).toBeInTheDocument();
  });

  // O ProtectedRoute redireciona para /login sem state antes de o logout navegar com
  // o aviso: o Login já está montado quando o state chega.
  it('state chega com o Login já montado: mostra o aviso, limpa o state e mantém query e hash', async () => {
    const Sonda = () => {
      const { search, hash, state } = useLocation();
      return <span data-testid="local">{JSON.stringify([search, hash, state])}</span>;
    };
    const Ir = () => {
      const navigate = useNavigate();
      return (
        <button onClick={() => navigate('/login?x=1#y', { replace: true, state: { emailAlterado: true } })}>
          ir
        </button>
      );
    };
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
        <Sonda />
        <Ir />
      </MemoryRouter>
    );
    expect(screen.queryByText(AVISO)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ir' }));

    expect(await screen.findByText(AVISO)).toBeInTheDocument();
    expect(screen.getByTestId('local').textContent).toBe('["?x=1","#y",null]');
  });

  it('não mostra o aviso em um acesso comum ao login', () => {
    renderLogin();

    expect(screen.queryByText(AVISO)).toBeNull();
  });
});
