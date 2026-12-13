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
    // reset, não clear: clearAllMocks deixa a fila dos `...Once` de pé e uma resposta não
    // consumida vazaria para o teste seguinte. O padrão do POST é refeito aqui.
    vi.resetAllMocks()
    api.post.mockResolvedValue({ data: null })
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

      // Mensagem do modal do PR #25 (vence no rebase): com onVersaoInvalida o pai relê a versão.
      expect(await screen.findByText('Atualizamos para a versão vigente; leia e aceite de novo.')).toBeInTheDocument()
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

  describe('aceite pedido por um fluxo (checkout do Premium)', () => {
    it('grava as versões vigentes recebidas por prop', async () => {
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} versaoTermos="2.0" versaoPrivacidade="2.1" />)

      fireEvent.click(screen.getByRole('checkbox'))
      fireEvent.click(screen.getByRole('button', { name: /aceitar/i }))

      await waitFor(() => {
        expect(api.post).toHaveBeenCalledWith('/conta/consentimento', { versaoTermos: '2.0', versaoPrivacidade: '2.1' })
      })
    })

    it('com onFechar mostra "Agora não", que fecha sem registrar aceite', () => {
      const onFechar = vi.fn()
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onFechar={onFechar} />)

      fireEvent.click(screen.getByRole('button', { name: 'Agora não' }))

      expect(onFechar).toHaveBeenCalledTimes(1)
      expect(api.post).not.toHaveBeenCalled()
      expect(onAceitar).not.toHaveBeenCalled()
    })
  })

  const erroHttp = (status, data) => Object.assign(new Error('http'), { response: { status, data } })
  /** Promise controlada pelo teste, para segurar o POST ou a releitura no meio. */
  const adiada = () => {
    let resolver
    const promise = new Promise((resolve) => { resolver = resolve })
    return { promise, resolver }
  }
  const marcarEAceitar = () => {
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar e continuar' }))
  }

  describe('regressão: fechar o modal durante o POST do aceite', () => {
    it('Esc com o POST pendente não chama onFechar', async () => {
      const post = adiada()
      api.post.mockReturnValueOnce(post.promise)
      const onFechar = vi.fn()
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onFechar={onFechar} />)

      marcarEAceitar()
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

      expect(onFechar).toHaveBeenCalledTimes(0)
      expect(screen.getByRole('button', { name: 'Agora não' })).toBeDisabled()

      post.resolver({ data: null })
      await waitFor(() => expect(onAceitar).toHaveBeenCalledTimes(1))
      expect(onFechar).toHaveBeenCalledTimes(0)
    })

    it('Esc sem POST em andamento continua fechando', () => {
      const onFechar = vi.fn()
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onFechar={onFechar} />)

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

      expect(onFechar).toHaveBeenCalledTimes(1)
    })
  })

  describe('regressão: 400 VERSAO_CONSENTIMENTO_INVALIDA sem recuperação', () => {
    const MSG_VERSAO = 'Atualizamos para a versão vigente; leia e aceite de novo.'
    const MSG_SEM_RELEITURA = 'Os termos foram atualizados. Tente novamente em instantes ou fale com o suporte.'
    const MSG_GENERICA = 'Não foi possível registrar seu consentimento. Tente novamente.'
    const versaoInvalida = () => erroHttp(400, { status: 400, erro: 'VERSAO_CONSENTIMENTO_INVALIDA' })

    it('chama onVersaoInvalida, desmarca o aceite e segura o loading até a releitura terminar', async () => {
      api.post.mockRejectedValueOnce(versaoInvalida())
      const releitura = adiada()
      const onVersaoInvalida = vi.fn(() => releitura.promise)
      render(
        <ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onFechar={vi.fn()} onVersaoInvalida={onVersaoInvalida} />,
      )

      marcarEAceitar()

      expect(await screen.findByText(MSG_VERSAO)).toBeInTheDocument()
      expect(onVersaoInvalida).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('checkbox')).not.toBeChecked()
      expect(onAceitar).toHaveBeenCalledTimes(0)
      // Releitura pendente: o modal continua em loading (não dá para fechar nem reenviar).
      expect(screen.getByRole('button', { name: 'Agora não' })).toBeDisabled()
      expect(screen.getByRole('progressbar')).toBeInTheDocument()

      releitura.resolver()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Agora não' })).toBeEnabled())
      expect(screen.getByRole('button', { name: 'Aceitar e continuar' })).toBeDisabled()
      expect(screen.getByText(MSG_VERSAO)).toBeInTheDocument()
    })

    // Sem a prop ninguém relê a versão: dizer "atualizamos" seria falso (revisão 2 do PR #25, achado B).
    // Recarregar também não resolve no modal global, que manda a versão fixa (revisão 3).
    it('sem a prop onVersaoInvalida não diz que atualizou nem manda recarregar, e desmarca o aceite', async () => {
      api.post.mockRejectedValueOnce(versaoInvalida())
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

      marcarEAceitar()

      expect(await screen.findByText(MSG_SEM_RELEITURA)).toBeInTheDocument()
      expect(screen.queryByText(MSG_VERSAO)).not.toBeInTheDocument()
      expect(screen.queryByText(/Recarregue/)).not.toBeInTheDocument()
      expect(screen.getByRole('checkbox')).not.toBeChecked()
      expect(onAceitar).toHaveBeenCalledTimes(0)
    })

    it('onVersaoInvalida que rejeita: mensagem genérica, loading desligado e nenhuma rejeição solta', async () => {
      api.post.mockRejectedValueOnce(versaoInvalida())
      const onVersaoInvalida = vi.fn(() => Promise.reject(new Error('releitura falhou')))
      const soltas = []
      const aoRejeitar = (motivo) => soltas.push(motivo)
      // Os testes rodam no Node (jsdom): é o processo que avisa da promise rejeitada sem tratamento.
      const processo = globalThis.process
      processo.on('unhandledRejection', aoRejeitar)
      try {
        render(
          <ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onFechar={vi.fn()} onVersaoInvalida={onVersaoInvalida} />,
        )

        marcarEAceitar()

        expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
        expect(screen.queryByText(MSG_VERSAO)).not.toBeInTheDocument()
        expect(onVersaoInvalida).toHaveBeenCalledTimes(1)
        expect(onAceitar).toHaveBeenCalledTimes(0)
        await waitFor(() => expect(screen.getByRole('button', { name: 'Agora não' })).toBeEnabled())
        // O Node só avisa da rejeição sem tratamento depois de esvaziar as microtarefas.
        await new Promise((resolve) => setTimeout(resolve, 0))
        expect(soltas).toHaveLength(0)
      } finally {
        processo.off('unhandledRejection', aoRejeitar)
      }
    })

    it('contrato T-105 (fortunai#81): lê o código em `codigo` mesmo sem `erro`', async () => {
      api.post.mockRejectedValueOnce(erroHttp(400, { status: 400, codigo: 'VERSAO_CONSENTIMENTO_INVALIDA' }))
      const onVersaoInvalida = vi.fn(() => Promise.resolve())
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onVersaoInvalida={onVersaoInvalida} />)

      marcarEAceitar()

      expect(await screen.findByText(MSG_VERSAO)).toBeInTheDocument()
      expect(onVersaoInvalida).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('checkbox')).not.toBeChecked()
    })

    it.each([
      ['400 de validação (chave error)', erroHttp(400, { status: 400, error: 'Validation Failed', fields: { versaoTermos: 'x' } })],
      ['500 com o mesmo código', erroHttp(500, { erro: 'VERSAO_CONSENTIMENTO_INVALIDA' })],
      ['falha de rede', new Error('Network Error')],
    ])('%s: mensagem genérica, sem releitura e aceite ainda marcado', async (_nome, erro) => {
      api.post.mockRejectedValueOnce(erro)
      const onVersaoInvalida = vi.fn()
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} onVersaoInvalida={onVersaoInvalida} />)

      marcarEAceitar()

      expect(await screen.findByText(MSG_GENERICA)).toBeInTheDocument()
      expect(onVersaoInvalida).toHaveBeenCalledTimes(0)
      expect(screen.getByRole('checkbox')).toBeChecked()
      expect(screen.queryByText(MSG_VERSAO)).not.toBeInTheDocument()
    })
  })

  describe('regressão: erro e loading do aceite sem nome para leitor de tela', () => {
    it('a mensagem de erro é anunciada (role="alert")', async () => {
      api.post.mockRejectedValueOnce(new Error('Network Error'))
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

      marcarEAceitar()

      expect(await screen.findByRole('alert'))
        .toHaveTextContent('Não foi possível registrar seu consentimento. Tente novamente.')
    })

    it('sem erro não há alerta', () => {
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('em loading o botão mantém nome acessível e aria-busy', async () => {
      const post = adiada()
      api.post.mockReturnValueOnce(post.promise)
      render(<ConsentimentoModal open={true} onAceitar={onAceitar} {...VERSOES} />)
      expect(screen.getByRole('button', { name: 'Aceitar e continuar' })).not.toHaveAttribute('aria-busy', 'true')

      marcarEAceitar()

      const botao = screen.getByRole('button', { name: 'Aceitando…' })
      expect(botao).toHaveAttribute('aria-busy', 'true')
      expect(botao).toBeDisabled()

      post.resolver({ data: null })
      await waitFor(() => expect(onAceitar).toHaveBeenCalledTimes(1))
      expect(screen.getByRole('button', { name: 'Aceitar e continuar' })).not.toHaveAttribute('aria-busy', 'true')
    })
  })

  describe('regressão: estado do modal persiste ao reabrir', () => {
    it('fechar e reabrir zera o aceite marcado e a mensagem de erro', async () => {
      api.post.mockRejectedValueOnce(new Error('Network Error'))
      const arvore = (open) => (
        <ThemeProvider theme={theme}><ConsentimentoModal open={open} onAceitar={onAceitar} {...VERSOES} /></ThemeProvider>
      )
      const { rerender } = renderRTL(arvore(true))
      marcarEAceitar()
      expect(await screen.findByText('Não foi possível registrar seu consentimento. Tente novamente.')).toBeInTheDocument()
      expect(screen.getByRole('checkbox')).toBeChecked()

      rerender(arvore(false))
      rerender(arvore(true))

      expect(screen.getByRole('checkbox')).not.toBeChecked()
      expect(screen.queryByText('Não foi possível registrar seu consentimento. Tente novamente.')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Aceitar e continuar' })).toBeDisabled()
    })
  })
})
