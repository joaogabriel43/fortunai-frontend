import React from 'react'
import { render as renderRTL, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import Configuracoes from '../Configuracoes'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockService = vi.hoisted(() => ({
  getPerfil: vi.fn(),
  atualizarPerfil: vi.fn(),
  alterarSenha: vi.fn(),
  getPreferencias: vi.fn(),
  atualizarPreferencias: vi.fn(),
  uploadFoto: vi.fn(),
  desativarConta: vi.fn(),
}))

// Referencias estaveis: os testes do F-126 conferem logout e navegacao.
const mockAuth = vi.hoisted(() => ({ logout: vi.fn(), updateUser: vi.fn() }))
const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'uuid-1', nome: 'Joao Silva', email: 'joao@example.com', fotoUrl: null },
    ...mockAuth,
  }),
}))

vi.mock('../../services/configuracaoService', () => ({
  configuracaoService: mockService,
}))

// ExclusaoContaModal usa useNavigate
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  Link: ({ children, to }) => <a href={to}>{children}</a>,
}))

vi.mock('../../services/api', () => ({
  default: { delete: vi.fn().mockResolvedValue({ data: null }) },
}))

// A seção de assinatura tem teste próprio (AssinaturaStatus.test.jsx); aqui só o gate.
const mockPagamentos = vi.hoisted(() => vi.fn(() => false))
vi.mock('../../hooks/usePagamentosHabilitados', () => ({ default: mockPagamentos }))
vi.mock('../../components/assinatura/AssinaturaStatus', () => ({
  default: () => <div data-testid="assinatura-status" />,
}))

// ── Setup ──────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks()
  mockPagamentos.mockReturnValue(false)
  mockService.getPreferencias.mockResolvedValue({
    temaEscuro: true,
    notificacaoEmailAtiva: true,
    digestSemanalAtivo: true,
  })
})

// ── Testes ─────────────────────────────────────────────────────────────────

// O componente le tokens customizados do tema (palette.lines / palette.surfaces
// / palette.series), entao precisa do ThemeProvider no teste — regra do
// design system.
const render = (ui) => renderRTL(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

describe('Configuracoes — pagina de configuracoes', () => {

  it('renderiza o titulo e as 4 abas', () => {
    render(<Configuracoes />)
    expect(screen.getByText('Configurações')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Perfil' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Segurança' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Notificações' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Conta' })).toBeInTheDocument()
  })

  it('aba Perfil exibe nome e email do usuario', () => {
    render(<Configuracoes />)
    expect(screen.getByDisplayValue('Joao Silva')).toBeInTheDocument()
    expect(screen.getByDisplayValue('joao@example.com')).toBeInTheDocument()
  })

  it('aba Perfil: erro se nome vazio ao salvar', async () => {
    render(<Configuracoes />)
    const nomeInput = screen.getByDisplayValue('Joao Silva')
    fireEvent.change(nomeInput, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar perfil/i }))
    await waitFor(() => {
      expect(screen.getByText('Nome e email são obrigatórios')).toBeInTheDocument()
    })
    expect(mockService.atualizarPerfil).not.toHaveBeenCalled()
  })

  it('aba Perfil: chama service ao salvar com dados validos', async () => {
    mockService.atualizarPerfil.mockResolvedValue({ nome: 'Joao Silva', email: 'joao@example.com' })
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('button', { name: /salvar perfil/i }))
    await waitFor(() => {
      expect(mockService.atualizarPerfil).toHaveBeenCalledWith('Joao Silva', 'joao@example.com')
    })
  })

  it('navega para aba Seguranca ao clicar', () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Segurança' }))
    expect(screen.getByLabelText(/senha atual/i)).toBeInTheDocument()
    expect(screen.getAllByLabelText(/nova senha/i).length).toBeGreaterThan(0)
  })

  it('aba Seguranca: erro se nova senha diferente da confirmacao', async () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Segurança' }))

    fireEvent.change(screen.getByLabelText(/senha atual/i), { target: { value: 'antiga123' } })
    const [novaSenhaInput] = screen.getAllByLabelText(/nova senha/i)
    fireEvent.change(novaSenhaInput, { target: { value: 'nova123' } })
    fireEvent.change(screen.getByLabelText(/confirmar nova senha/i), { target: { value: 'diferente' } })
    fireEvent.click(screen.getByRole('button', { name: /alterar senha/i }))

    await waitFor(() => {
      expect(screen.getByText('A nova senha e a confirmação não coincidem')).toBeInTheDocument()
    })
    expect(mockService.alterarSenha).not.toHaveBeenCalled()
  })

  it('aba Seguranca: erro 422 exibe mensagem de senha incorreta', async () => {
    mockService.alterarSenha.mockRejectedValue({ response: { status: 422 } })
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Segurança' }))

    fireEvent.change(screen.getByLabelText(/senha atual/i), { target: { value: 'errada' } })
    const [novaSenhaInput422] = screen.getAllByLabelText(/nova senha/i)
    fireEvent.change(novaSenhaInput422, { target: { value: 'nova123' } })
    fireEvent.change(screen.getByLabelText(/confirmar nova senha/i), { target: { value: 'nova123' } })
    fireEvent.click(screen.getByRole('button', { name: /alterar senha/i }))

    await waitFor(() => {
      expect(screen.getByText(/senha atual incorreta/i)).toBeInTheDocument()
    })
  })

  it('aba Seguranca: erro se nova senha muito curta', async () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Segurança' }))

    fireEvent.change(screen.getByLabelText(/senha atual/i), { target: { value: 'antiga123' } })
    const [novaSenhaCurta] = screen.getAllByLabelText(/nova senha/i)
    fireEvent.change(novaSenhaCurta, { target: { value: '123' } })
    fireEvent.change(screen.getByLabelText(/confirmar nova senha/i), { target: { value: '123' } })
    fireEvent.click(screen.getByRole('button', { name: /alterar senha/i }))

    await waitFor(() => {
      expect(screen.getByText(/pelo menos 6 caracteres/i)).toBeInTheDocument()
    })
  })

  it('aba Notificações carrega preferências da API', async () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Notificações' }))
    await waitFor(() => {
      expect(mockService.getPreferencias).toHaveBeenCalled()
    })
    // Dark-only (D4): o toggle "Tema escuro" foi removido; valida outra preferência
    expect(await screen.findByText('Notificações por e-mail')).toBeInTheDocument()
    expect(screen.getByText(/digest semanal/i)).toBeInTheDocument()
  })

  // ── Upload de foto de perfil (alinhado ao backend — ADR-047) ───────────────

  const dispararUploadFoto = (container) => {
    const input = container.querySelector('input[type="file"]')
    const file = new File(['bytes'], 'foto.png', { type: 'image/png' })
    fireEvent.change(input, { target: { files: [file] } })
    return input
  }

  it('aba Perfil: seletor de foto aceita apenas os formatos que o backend valida', () => {
    const { container } = render(<Configuracoes />)
    const input = container.querySelector('input[type="file"]')
    expect(input).toHaveAttribute('accept', 'image/jpeg,image/png')
  })

  it('aba Perfil: exibe a mensagem real do backend quando o upload falha (422)', async () => {
    mockService.uploadFoto.mockRejectedValue({
      response: { status: 422, data: { message: 'Formato de imagem inválido. Apenas JPEG e PNG são aceitos.' } },
    })
    const { container } = render(<Configuracoes />)

    await act(async () => { dispararUploadFoto(container) })

    await waitFor(() => {
      expect(screen.getByText(/apenas jpeg e png são aceitos/i)).toBeInTheDocument()
    })
  })

  it('aba Perfil: cai na mensagem generica quando o erro nao traz corpo do backend', async () => {
    mockService.uploadFoto.mockRejectedValue(new Error('Network Error'))
    const { container } = render(<Configuracoes />)

    await act(async () => { dispararUploadFoto(container) })

    await waitFor(() => {
      expect(screen.getByText(/erro ao enviar foto/i)).toBeInTheDocument()
    })
  })

  // Testes atualizados para o novo fluxo LGPD (ExclusaoContaModal com "EXCLUIR")

  it('aba Conta exibe seção Zona de Perigo com botão de exclusão', () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Conta' }))

    // Nova LGPD: "Zona de Perigo" + botão "Excluir minha conta"
    expect(screen.getByText(/zona de perigo/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /excluir minha conta/i })).toBeInTheDocument()
  })

  it.each([
    [false, false],
    [null, false],
    [true, true],
  ])('aba Conta: seção Assinatura com pagamentos = %s → visível %s', (valor, visivel) => {
    mockPagamentos.mockReturnValue(valor)
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Conta' }))
    expect(screen.queryByTestId('assinatura-status') !== null).toBe(visivel)
  })

  it('aba Conta: clicar em "Excluir minha conta" abre ExclusaoContaModal', () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Conta' }))

    fireEvent.click(screen.getByRole('button', { name: /excluir minha conta/i }))

    // ExclusaoContaModal exige "EXCLUIR" — campo de confirmação deve aparecer
    expect(screen.getByTestId('exclusao-titulo')).toBeInTheDocument()
  })

  it('aba Conta: ExclusaoContaModal pode ser fechado com Cancelar', () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Conta' }))

    // Abrir modal
    fireEvent.click(screen.getByRole('button', { name: /excluir minha conta/i }))
    expect(screen.getByTestId('exclusao-titulo')).toBeInTheDocument()

    // Fechar com Cancelar
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }))
    expect(screen.queryByTestId('exclusao-titulo')).not.toBeInTheDocument()
  })
})

describe('regressão: erro ao salvar preferências aparece como sucesso', () => {
  it('mostra o toast com severidade error quando o PUT das preferências falha', async () => {
    mockService.atualizarPreferencias.mockRejectedValue(new Error('Network Error'))
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Notificações' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar preferências' }))

    const alerta = (await screen.findByText('Erro ao salvar preferências')).closest('[role="alert"]')
    expect(alerta).toHaveClass('MuiAlert-colorError')
  })
})

describe('regressão: falha ao ler as preferências deixa salvar os padrões por cima', () => {
  const abrirNotificacoes = () => {
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Notificações' }))
  }
  const toggles = () => ['Notificações por e-mail', 'Digest semanal']
    .map((name) => screen.getByRole('switch', { name }))

  it('mostra o erro, desabilita controles e não envia o PUT', async () => {
    mockService.getPreferencias.mockRejectedValue(new Error('Network Error'))
    abrirNotificacoes()

    const salvar = await screen.findByRole('button', { name: 'Salvar preferências' })
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar suas preferências.')
    expect(salvar).toBeDisabled()
    expect(toggles().map((t) => t.disabled)).toEqual([true, true])

    fireEvent.click(salvar)
    expect(mockService.atualizarPreferencias).toHaveBeenCalledTimes(0)
  })

  it('nova falha no retry mantém tudo desabilitado e sem PUT', async () => {
    mockService.getPreferencias.mockRejectedValue(new Error('Network Error'))
    abrirNotificacoes()

    fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }))
    const alerta = await screen.findByRole('alert')

    const salvar = screen.getByRole('button', { name: 'Salvar preferências' })
    expect(salvar).toBeDisabled()
    expect(salvar).toHaveAttribute('aria-describedby', alerta.id)
    expect(toggles().map((s) => s.disabled)).toEqual([true, true])
    toggles().forEach((s) => expect(s.getAttribute('aria-describedby').split(' ')).toContain(alerta.id))
    expect(mockService.getPreferencias).toHaveBeenCalledTimes(2)
    expect(mockService.atualizarPreferencias).toHaveBeenCalledTimes(0)
  })

  it('resposta fora do formato conta como falha de leitura', async () => {
    mockService.getPreferencias.mockResolvedValue('<html>')
    abrirNotificacoes()

    const salvar = await screen.findByRole('button', { name: 'Salvar preferências' })
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar suas preferências.')
    expect(salvar).toBeDisabled()
    fireEvent.click(salvar)
    expect(mockService.atualizarPreferencias).toHaveBeenCalledTimes(0)
  })

  it('"Tentar novamente" relê e libera a edição com os valores reais', async () => {
    const reais = { temaEscuro: false, notificacaoEmailAtiva: false, digestSemanalAtivo: true }
    mockService.getPreferencias.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue(reais)
    mockService.atualizarPreferencias.mockResolvedValue(reais)
    abrirNotificacoes()

    fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }))
    const salvar = await screen.findByRole('button', { name: 'Salvar preferências' })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(toggles().map((t) => [t.disabled, t.checked])).toEqual([[false, false], [false, true]])
    await act(async () => { fireEvent.click(salvar) })
    expect(mockService.atualizarPreferencias).toHaveBeenCalledWith(reais)
    expect(mockService.getPreferencias).toHaveBeenCalledTimes(2)
  })
})

describe('regressão: senha atual ao trocar e-mail e excluir conta', () => {
  const EMAIL_NOVO = 'novo@example.com'
  const trocarEmail = (valor) =>
    fireEvent.change(screen.getByDisplayValue('joao@example.com'), { target: { value: valor } })
  const salvar = () => fireEvent.click(screen.getByRole('button', { name: /salvar perfil/i }))
  const preencherESalvar = (senha = 'segredo1') => {
    trocarEmail(EMAIL_NOVO)
    fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: senha } })
    salvar()
  }

  it('só o nome muda: não pede a senha, não envia senhaAtual e não sai da tela', async () => {
    mockService.atualizarPerfil.mockResolvedValue({})
    render(<Configuracoes />)
    fireEvent.change(screen.getByDisplayValue('Joao Silva'), { target: { value: 'Joao Souza' } })
    expect(screen.queryByLabelText('Senha atual')).toBeNull()
    salvar()

    expect(await screen.findByText('Perfil atualizado com sucesso')).toBeInTheDocument()
    expect(mockService.atualizarPerfil).toHaveBeenCalledWith('Joao Souza', 'joao@example.com')
    expect(mockAuth.updateUser).toHaveBeenCalledTimes(1)
    expect(mockAuth.logout).toHaveBeenCalledTimes(0)
    expect(mockNavigate).toHaveBeenCalledTimes(0)
  })

  it('e-mail diferente mostra o campo de senha atual', () => {
    render(<Configuracoes />)
    trocarEmail(EMAIL_NOVO)
    const campo = screen.getByLabelText('Senha atual')
    expect(campo).toHaveAttribute('type', 'password')
    expect(campo).toHaveAttribute('autocomplete', 'current-password')

    // o campo agora mostra o e-mail novo: voltar ao original some com a senha
    fireEvent.change(screen.getByDisplayValue(EMAIL_NOVO), { target: { value: 'joao@example.com' } })
    expect(screen.queryByLabelText('Senha atual')).toBeNull()
  })

  it('e-mail trocado: envia senhaAtual, encerra a sessão e vai ao login com o aviso', async () => {
    mockService.atualizarPerfil.mockResolvedValue({})
    render(<Configuracoes />)
    preencherESalvar()

    await waitFor(() => expect(mockAuth.logout).toHaveBeenCalledTimes(1))
    expect(mockService.atualizarPerfil).toHaveBeenCalledWith('Joao Silva', EMAIL_NOVO, 'segredo1')
    // A navegacao unica e do AuthContext: a tela so passa o state do aviso ao logout.
    expect(mockAuth.logout).toHaveBeenCalledWith({ state: { emailAlterado: true } })
    expect(mockNavigate).toHaveBeenCalledTimes(0)
    expect(mockAuth.updateUser).toHaveBeenCalledTimes(0)
  })

  it('voltar o e-mail ao original descarta a senha digitada', () => {
    render(<Configuracoes />)
    trocarEmail(EMAIL_NOVO)
    fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: 'segredo1' } })
    fireEvent.change(screen.getByDisplayValue(EMAIL_NOVO), { target: { value: 'joao@example.com' } })
    trocarEmail(EMAIL_NOVO)

    expect(screen.getByLabelText('Senha atual')).toHaveValue('')
  })

  it('só o nome muda e o backend responde 422: mensagem genérica, não "Senha atual incorreta."', async () => {
    mockService.atualizarPerfil.mockRejectedValue({ response: { status: 422, data: { message: 'texto do backend' } } })
    render(<Configuracoes />)
    fireEvent.change(screen.getByDisplayValue('Joao Silva'), { target: { value: 'Joao Souza' } })
    salvar()

    expect(await screen.findByText('Não foi possível salvar o perfil. Tente novamente.')).toBeInTheDocument()
    expect(screen.queryByText('Senha atual incorreta.')).toBeNull()
  })

  it('só o nome muda e o backend responde 429: mantém a mensagem de muitas tentativas', async () => {
    mockService.atualizarPerfil.mockRejectedValue({
      response: { status: 429, headers: { 'retry-after': '120' }, data: { message: 'texto do backend' } },
    })
    render(<Configuracoes />)
    fireEvent.change(screen.getByDisplayValue('Joao Silva'), { target: { value: 'Joao Souza' } })
    salvar()

    expect(await screen.findByText('Muitas tentativas. Tente novamente em 2 minutos.')).toBeInTheDocument()
    expect(screen.queryByText('Não foi possível salvar o perfil. Tente novamente.')).toBeNull()
  })

  it('só o nome muda e o backend responde 503: mantém a mensagem de serviço indisponível', async () => {
    mockService.atualizarPerfil.mockRejectedValue({ response: { status: 503, data: { message: 'texto do backend' } } })
    render(<Configuracoes />)
    fireEvent.change(screen.getByDisplayValue('Joao Silva'), { target: { value: 'Joao Souza' } })
    salvar()

    expect(await screen.findByText('Serviço indisponível no momento. Tente novamente em instantes.')).toBeInTheDocument()
    expect(screen.queryByText('Não foi possível salvar o perfil. Tente novamente.')).toBeNull()
  })

  it('mudar só maiúsculas do e-mail também pede e envia a senha', async () => {
    mockService.atualizarPerfil.mockResolvedValue({})
    render(<Configuracoes />)
    trocarEmail('Joao@example.com')
    fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: 'segredo1' } })
    salvar()

    await waitFor(() => expect(mockAuth.logout).toHaveBeenCalledTimes(1))
    expect(mockService.atualizarPerfil).toHaveBeenCalledWith('Joao Silva', 'Joao@example.com', 'segredo1')
  })

  it('e-mail trocado sem senha: avisa no campo e não chama o backend', async () => {
    render(<Configuracoes />)
    trocarEmail(EMAIL_NOVO)
    salvar()

    expect(await screen.findByText('Informe a senha atual para alterar o e-mail.')).toBeInTheDocument()
    expect(mockService.atualizarPerfil).toHaveBeenCalledTimes(0)
  })

  it.each([
    [{ status: 400, data: { error: 'Validation Failed', fields: { senhaAtual: 'obrigatória' } } }, 'Informe a senha atual para alterar o e-mail.'],
    [{ status: 400, data: { error: 'Validation Failed', fields: { email: 'E-mail inválido' } } }, 'E-mail inválido'],
    [{ status: 422, data: { message: 'texto do backend' } }, 'Senha atual incorreta.'],
    [{ status: 409, data: { erro: 'Conflito', mensagem: 'texto do backend' } }, 'Este e-mail já está cadastrado.'],
    [{ status: 429, data: { codigo: 'RATE_LIMIT' }, headers: { 'retry-after': '600' } }, 'Muitas tentativas. Tente novamente em 10 minutos.'],
    [{ status: 429, data: { codigo: 'RATE_LIMIT' }, headers: { 'retry-after': '45' } }, 'Muitas tentativas. Tente novamente em 1 minuto.'],
    [{ status: 429, data: { codigo: 'RATE_LIMIT' }, headers: {} }, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'],
    [{ status: 503, data: { mensagem: 'texto do backend' } }, 'Serviço indisponível no momento. Tente novamente em instantes.'],
  ])('perfil: resposta %j mostra "%s", limpa a senha e mantém a sessão', async (response, mensagem) => {
    mockService.atualizarPerfil.mockRejectedValue({ response })
    render(<Configuracoes />)
    preencherESalvar()

    expect(await screen.findByText(mensagem)).toBeInTheDocument()
    expect(screen.getByLabelText('Senha atual')).toHaveValue('')
    expect(mockAuth.logout).toHaveBeenCalledTimes(0)
    expect(mockNavigate).toHaveBeenCalledTimes(0)
  })

  it('troca de senha: 429 mostra o tempo de espera e limpa a senha atual', async () => {
    mockService.alterarSenha.mockRejectedValue({
      response: { status: 429, data: { codigo: 'RATE_LIMIT' }, headers: { 'retry-after': '600' } },
    })
    render(<Configuracoes />)
    fireEvent.click(screen.getByRole('tab', { name: 'Segurança' }))
    fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: 'antiga123' } })
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: 'nova123' } })
    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: 'nova123' } })
    fireEvent.click(screen.getByRole('button', { name: /alterar senha/i }))

    expect(await screen.findByText('Muitas tentativas. Tente novamente em 10 minutos.')).toBeInTheDocument()
    expect(screen.getByLabelText('Senha atual')).toHaveValue('')
  })
})
