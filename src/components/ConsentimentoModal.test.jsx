import React from 'react'
import { render as renderRTL, screen, fireEvent, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'

// ← RED: ConsentimentoModal.jsx não existe ainda
import ConsentimentoModal from './ConsentimentoModal'

vi.mock('../services/api', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: null }),
  },
}))

import api from '../services/api'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../theme'

// O componente le tokens customizados do tema (palette.lines / palette.surfaces
// / palette.series), entao precisa do ThemeProvider no teste — regra do
// design system.
const render = (ui) => renderRTL(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

// As versões vêm do status do servidor (props obrigatórias); o modal não tem mais padrão do bundle.
const VERSOES = { versaoTermos: '2.0', versaoPrivacidade: '2.0' }
const MSG_GENERICA = 'Não foi possível registrar seu consentimento. Tente novamente.'
const ERRO_VERSAO = { response: { status: 400, data: { erro: 'VERSAO_CONSENTIMENTO_INVALIDA' } } }

describe('ConsentimentoModal', () => {
  const onAceitar = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
  })

  // 1. Modal aparece quando aberto (consentimentoPendente = true)
  it('renderiza quando open=true com texto de atualização de termos', () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    // Usa data-testid para evitar múltiplos matches de "Termos de Uso" no DOM
    expect(screen.getByTestId('consentimento-titulo')).toBeInTheDocument()
    expect(screen.getByTestId('consentimento-titulo')).toHaveTextContent(/Termos|Política|atualizados/i)
  })

  // 2. Não renderiza quando open=false
  it('não renderiza conteúdo quando open=false', () => {
    render(<ConsentimentoModal open={false} onAceitar={onAceitar} {...VERSOES} />)

    expect(
      screen.queryByText(/Termos de Uso|Política de Privacidade/i)
    ).not.toBeInTheDocument()
  })

  // 3. Checkbox obrigatório antes de habilitar "Aceitar"
  it('botão "Aceitar" desabilitado até marcar checkbox', () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    const btn = screen.getByRole('button', { name: /aceitar/i })
    expect(btn).toBeDisabled()
  })

  it('botão "Aceitar" habilitado após marcar checkbox', () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    const checkbox = screen.getByRole('checkbox')
    fireEvent.click(checkbox)

    const btn = screen.getByRole('button', { name: /aceitar/i })
    expect(btn).not.toBeDisabled()
  })

  // 4. Clicar "Aceitar" chama POST /api/conta/consentimento
  it('clicar "Aceitar e continuar" chama POST /api/conta/consentimento', async () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/conta/consentimento',
        expect.objectContaining({
          versaoTermos: expect.any(String),
          versaoPrivacidade: expect.any(String),
        })
      )
    })
  })

  // Versão 2.0 = Termos/Política do plano pago (ADR-073), recebida do status do servidor.
  it('envia e exibe a versão recebida por props (2.0)', async () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    expect(screen.getByText(/Termos de Uso — versão 2\.0/)).toBeInTheDocument()
    expect(screen.getByText(/Política de Privacidade — versão 2\.0/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/conta/consentimento', {
        versaoTermos: '2.0',
        versaoPrivacidade: '2.0',
      })
    })
  })

  // 5. Após aceitar → callback onAceitar é chamado
  it('após POST bem-sucedido chama callback onAceitar', async () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

    await waitFor(() => {
      expect(onAceitar).toHaveBeenCalledTimes(1)
    })
  })

  // B6 do backend (fortunai#71): aceite com versão diferente da vigente → 400 VERSAO_CONSENTIMENTO_INVALIDA
  describe('regressão: versão do consentimento diferente da vigente', () => {
    it('400 VERSAO_CONSENTIMENTO_INVALIDA mostra mensagem específica e pede recarga do status', async () => {
      const onVersaoInvalida = vi.fn()
      api.post.mockRejectedValueOnce(ERRO_VERSAO)
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onVersaoInvalida={onVersaoInvalida} />)

      fireEvent.click(screen.getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

      expect(await screen.findByText(
        'A versão dos Termos de Uso ou da Política de Privacidade mudou. Recarregue a página para ler a versão vigente e aceitar de novo.'
      )).toBeInTheDocument()
      expect(onVersaoInvalida).toHaveBeenCalledTimes(1)
      expect(onAceitar).not.toHaveBeenCalled()
      expect(api.post).toHaveBeenCalledTimes(1)
    })

    it('outro erro mantém a mensagem genérica e não recarrega o status', async () => {
      const onVersaoInvalida = vi.fn()
      api.post.mockRejectedValueOnce({ response: { status: 500, data: {} } })
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onVersaoInvalida={onVersaoInvalida} />)

      fireEvent.click(screen.getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

      expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
      expect(onVersaoInvalida).not.toHaveBeenCalled()
    })

    it('400 de validação (error/fields) não chama onVersaoInvalida', async () => {
      const onVersaoInvalida = vi.fn()
      api.post.mockRejectedValueOnce({
        response: { status: 400, data: { error: 'Validation failed', fields: { versaoTermos: 'obrigatório' } } },
      })
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onVersaoInvalida={onVersaoInvalida} />)

      fireEvent.click(screen.getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

      expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
      expect(onVersaoInvalida).not.toHaveBeenCalled()
    })
  })

  describe('regressão: aceite sem versão do servidor (fail-closed)', () => {
    it('sem versões: "Aceitar" fica desabilitado mesmo com o checkbox marcado e nada é enviado', () => {
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} />)

      fireEvent.click(screen.getByRole('checkbox'))
      const btn = screen.getByRole('button', { name: /aceitar/i })
      expect(btn).toBeDisabled()
      fireEvent.click(btn)
      expect(api.post).not.toHaveBeenCalled()
    })

    it('só uma das versões: "Aceitar" continua desabilitado', () => {
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} versaoTermos="2.0" />)

      fireEvent.click(screen.getByRole('checkbox'))
      expect(screen.getByRole('button', { name: /aceitar/i })).toBeDisabled()
    })
  })

  // 6. Modal não pode ser fechado sem aceitar (sem botão X)
  it('não exibe botão de fechar — modal é obrigatório', () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    // Não deve haver botão de fechar / cancelar
    expect(screen.queryByRole('button', { name: /fechar|cancelar|x/i })).not.toBeInTheDocument()
  })

  // 7. Links para /termos e /privacidade presentes
  it('contém links para /termos e /privacidade', () => {
    render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

    // getAllByRole evita falha por múltiplos links com texto similar
    const termosLinks = screen.getAllByRole('link').filter(
      (el) => /termos/i.test(el.textContent)
    )
    const privacidadeLinks = screen.getAllByRole('link').filter(
      (el) => /privacidade/i.test(el.textContent)
    )
    expect(termosLinks.length).toBeGreaterThan(0)
    expect(privacidadeLinks.length).toBeGreaterThan(0)
  })
})
