import React from 'react'
import { render as renderRTL, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'

// ← RED: ExclusaoContaModal.jsx não existe ainda
import ExclusaoContaModal from './ExclusaoContaModal'

vi.mock('../services/api', () => ({
  default: {
    delete: vi.fn().mockResolvedValue({ data: null }),
  },
}))

// Referencias estaveis: os testes do F-126 conferem logout e navegacao.
const mockLogout = vi.hoisted(() => vi.fn())
const mockNavigate = vi.hoisted(() => vi.fn())

vi.mock('../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 'test-uuid', email: 'test@test.com' },
    logout: mockLogout,
  })),
}))

// ExclusaoContaModal usa useNavigate para redirect após exclusão
vi.mock('react-router-dom', () => ({
  useNavigate: vi.fn(() => mockNavigate),
}))

import api from '../services/api'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../theme'

// O componente le tokens customizados do tema (palette.lines / palette.surfaces
// / palette.series), entao precisa do ThemeProvider no teste — regra do
// design system.
const render = (ui) => renderRTL(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

describe('ExclusaoContaModal', () => {
  const onClose = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  // 1. Renderiza quando open=true
  it('renderiza aviso de exclusão permanente quando open=true', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    // data-testid evita múltiplos matches de texto entre elementos pai/filho
    expect(screen.getByTestId('exclusao-titulo')).toBeInTheDocument()
    expect(screen.getByTestId('exclusao-titulo')).toHaveTextContent(/permanente|excluir conta/i)
  })

  // 2. Campo de confirmação presente com instrução de digitar "EXCLUIR"
  it('exibe campo pedindo para digitar EXCLUIR', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    // Busca em todos os elementos — "Digite" + "EXCLUIR" podem estar em elementos separados
    const elementos = screen.getAllByText(/EXCLUIR/i)
    expect(elementos.length).toBeGreaterThan(0)
  })

  // 3. Botão confirmar desabilitado até texto correto
  it('botão de confirmar desabilitado quando campo está vazio', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    const confirmarBtn = screen.getByRole('button', { name: /excluir.*conta|confirmar/i })
    expect(confirmarBtn).toBeDisabled()
  })

  it('botão de confirmar desabilitado com texto errado', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'excluir' } }) // minúsculas

    const confirmarBtn = screen.getByRole('button', { name: /excluir.*conta|confirmar/i })
    expect(confirmarBtn).toBeDisabled()
  })

  // F-126: alem do texto, a senha atual passou a ser obrigatoria.
  it('botão de confirmar habilitado quando texto é exatamente "EXCLUIR" e a senha atual foi informada', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'EXCLUIR' } })
    fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: 'segredo1' } })

    const confirmarBtn = screen.getByRole('button', { name: /excluir.*conta|confirmar/i })
    expect(confirmarBtn).not.toBeDisabled()
  })

  // 4. Confirmar chama DELETE /api/conta com { confirmacao: "EXCLUIR" }
  it('ao confirmar chama DELETE /api/conta com corpo { confirmacao: "EXCLUIR" }', async () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'EXCLUIR' } })
    // F-126: sem a senha atual o botao fica desabilitado.
    fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: 'segredo1' } })
    fireEvent.click(screen.getByRole('button', { name: /excluir.*conta|confirmar/i }))

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith(
        '/conta',
        expect.objectContaining({
          data: expect.objectContaining({ confirmacao: 'EXCLUIR' }),
        })
      )
    })
  })

  // 5. Botão cancelar fecha o modal
  it('botão Cancelar chama onClose', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('regressão: senha atual ao excluir a conta', () => {
  const onClose = vi.fn()
  const botao = () => screen.getByRole('button', { name: 'Excluir minha conta' })
  const campoSenha = () => screen.getByLabelText('Senha atual')
  const preencher = (senha = 'segredo1') => {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'EXCLUIR' } })
    fireEvent.change(campoSenha(), { target: { value: senha } })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    api.delete.mockResolvedValue({ data: null })
  })

  it('campo de senha atual é do tipo password com autocomplete current-password', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)
    expect(campoSenha()).toHaveAttribute('type', 'password')
    expect(campoSenha()).toHaveAttribute('autocomplete', 'current-password')
  })

  it('botão fica desabilitado com "EXCLUIR" digitado e sem a senha', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'EXCLUIR' } })
    expect(botao()).toBeDisabled()
  })

  it('envia confirmacao e senhaAtual no corpo do DELETE /conta, sai da conta e vai para a home', async () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)
    preencher()
    fireEvent.click(botao())

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'))
    expect(api.delete).toHaveBeenCalledTimes(1)
    expect(api.delete).toHaveBeenCalledWith('/conta', {
      data: { confirmacao: 'EXCLUIR', senhaAtual: 'segredo1' },
    })
    expect(mockLogout).toHaveBeenCalledTimes(1)
  })

  it.each([
    [{ status: 400, data: { error: 'Validation Failed', fields: { senhaAtual: 'obrigatória' } } }, 'Informe a senha atual para excluir a conta.'],
    [{ status: 422, data: { message: 'texto do backend' } }, 'Senha atual incorreta.'],
    [{ status: 429, data: { codigo: 'RATE_LIMIT' }, headers: { 'retry-after': '600' } }, 'Muitas tentativas. Tente novamente em 10 minutos.'],
    [{ status: 429, data: { codigo: 'RATE_LIMIT' }, headers: {} }, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'],
    [{ status: 503, data: { mensagem: 'texto do backend' }, headers: { 'retry-after': '300' } }, 'Serviço indisponível no momento. Tente novamente em instantes.'],
  ])('resposta %j mostra "%s", limpa a senha e mantém a sessão', async (response, mensagem) => {
    api.delete.mockRejectedValue({ response })
    render(<ExclusaoContaModal open={true} onClose={onClose} />)
    preencher()
    fireEvent.click(botao())

    expect(await screen.findByText(mensagem)).toBeInTheDocument()
    expect(campoSenha()).toHaveValue('')
    expect(botao()).toBeDisabled()
    expect(mockLogout).toHaveBeenCalledTimes(0)
    expect(mockNavigate).toHaveBeenCalledTimes(0)
  })

  it('depois de um 503, tentar de novo reenvia a senha digitada', async () => {
    api.delete.mockRejectedValueOnce({
      response: { status: 503, data: {}, headers: { 'retry-after': '300' } },
    })
    render(<ExclusaoContaModal open={true} onClose={onClose} />)
    preencher()
    fireEvent.click(botao())
    await screen.findByText('Serviço indisponível no momento. Tente novamente em instantes.')

    fireEvent.change(campoSenha(), { target: { value: 'segredo1' } })
    fireEvent.click(botao())

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/'))
    expect(api.delete).toHaveBeenCalledTimes(2)
    expect(api.delete).toHaveBeenLastCalledWith('/conta', {
      data: { confirmacao: 'EXCLUIR', senhaAtual: 'segredo1' },
    })
  })

  it('Cancelar limpa a senha digitada', () => {
    render(<ExclusaoContaModal open={true} onClose={onClose} />)
    preencher()
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }))
    expect(campoSenha()).toHaveValue('')
  })
})
