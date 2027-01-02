import React from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import theme, { createAppTheme } from '../../../theme'
import { ratio } from '../../../__tests__/contraste'
import AssinaturaStatus from '../AssinaturaStatus'
import { assinaturaService } from '../../../services/assinaturaService'

vi.mock('../../../services/assinaturaService', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, assinaturaService: { status: vi.fn(), cancelar: vi.fn() } }
})
const hojeLocal = vi.hoisted(() => vi.fn())
vi.mock('../../../utils/dateUtils', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, hojeLocal }
})

const mensalAtiva = {
  status: 'ATIVA',
  ciclo: 'MENSAL',
  acessoAte: '2026-12-10',
  proximaCobrancaEm: '2026-12-10',
  reembolsoDisponivelAte: '2026-11-17',
  cancelavel: true,
}

const renderStatus = (onSuccess = vi.fn()) => render(
  <ThemeProvider theme={theme}>
    <MemoryRouter><AssinaturaStatus onSuccess={onSuccess} /></MemoryRouter>
  </ThemeProvider>,
)

// resetAllMocks, não clearAllMocks: o clear não esvazia as filas de mock*Once.
beforeEach(() => {
  vi.resetAllMocks()
  hojeLocal.mockReturnValue('2026-11-14')
})

describe('AssinaturaStatus', () => {
  it('mostra status, próxima cobrança, acesso até e o texto do arrependimento', async () => {
    assinaturaService.status.mockResolvedValue(mensalAtiva)
    renderStatus()
    expect(await screen.findByText('Premium mensal')).toBeInTheDocument()
    expect(screen.getByText('Ativa')).toBeInTheDocument()
    expect(screen.getByText('Próxima cobrança')).toBeInTheDocument()
    expect(screen.getAllByText('10 de dezembro de 2026')).toHaveLength(2)
    expect(screen.getByText(/em até 7 dias da contratação/)).toBeInTheDocument()
  })

  it('sem assinatura mostra o plano Gratuito e o link para /plano', async () => {
    assinaturaService.status.mockResolvedValue(null)
    renderStatus()
    expect(await screen.findByRole('link', { name: 'Ver planos' })).toHaveAttribute('href', '/plano')
    expect(screen.getByText('Você está no plano Gratuito. O Premium aumenta os limites de uso e libera exportação em PDF e alertas de preço.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar assinatura' })).not.toBeInTheDocument()
  })

  it('não oferece cancelar quando cancelavel é false', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null })
    renderStatus()
    expect(await screen.findByText('Cancelada — acesso até 10/12')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar assinatura' })).not.toBeInTheDocument()
  })

  it('mostra reembolso em processamento', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'REEMBOLSADA', reembolsoEmProcessamento: true, cancelavel: false })
    renderStatus()
    expect(await screen.findByText(/Reembolso em processamento/)).toBeInTheDocument()
  })

  it('cancelar exige confirmação e, sem marcar o reembolso, envia false', async () => {
    const onSuccess = vi.fn()
    assinaturaService.status.mockResolvedValue(mensalAtiva)
    assinaturaService.cancelar.mockResolvedValue({})
    renderStatus(onSuccess)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
    expect(assinaturaService.cancelar).not.toHaveBeenCalled()

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Você mantém o Premium até 10 de dezembro de 2026/)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar cancelamento' }))

    await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledWith(false))
    expect(onSuccess).toHaveBeenCalledWith('Assinatura cancelada.')
    // Relê o status depois de cancelar.
    expect(assinaturaService.status).toHaveBeenCalledTimes(2)
  })

  it('dentro dos 7 dias oferece o reembolso e envia true quando marcado', async () => {
    const onSuccess = vi.fn()
    assinaturaService.status.mockResolvedValue(mensalAtiva)
    assinaturaService.cancelar.mockResolvedValue({ ...mensalAtiva, status: 'REEMBOLSADA', cancelavel: false })
    renderStatus(onSuccess)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
    await userEvent.click(screen.getByRole('checkbox', { name: /direito de arrependimento/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
    await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledWith(true))
    expect(onSuccess).toHaveBeenCalledWith('Assinatura cancelada e reembolso concluído.')
  })

  describe('regressão: respostas do cancelamento (fortunai#67)', () => {
    const erroHttp = (status, data) => Object.assign(new Error('http'), { response: { status, data } })
    const abrirEConfirmar = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
    }

    it('200 com o DTO: usa a resposta sem reler o status', async () => {
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      assinaturaService.cancelar.mockResolvedValue({ ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null })
      renderStatus()
      await abrirEConfirmar()
      expect(await screen.findByText('Cancelada — acesso até 10/12')).toBeInTheDocument()
      expect(assinaturaService.status).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('button', { name: 'Cancelar assinatura' })).not.toBeInTheDocument()
    })

    it('200 com reembolsoEmProcessamento: avisa que o reembolso está em processamento', async () => {
      const onSuccess = vi.fn()
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      assinaturaService.cancelar.mockResolvedValue({ ...mensalAtiva, status: 'CANCELADA', reembolsoEmProcessamento: true, cancelavel: false })
      renderStatus(onSuccess)
      await abrirEConfirmar()
      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('Assinatura cancelada. Reembolso em processamento.'))
      expect(screen.getByText('Reembolso em processamento. O valor volta pelo mesmo meio de pagamento.')).toBeInTheDocument()
    })

    it('404: fecha o diálogo, avisa e relê o status', async () => {
      const onSuccess = vi.fn()
      assinaturaService.status.mockResolvedValueOnce(mensalAtiva).mockResolvedValueOnce(null)
      assinaturaService.cancelar.mockRejectedValue(erroHttp(404, { erro: 'ASSINATURA_NAO_ENCONTRADA' }))
      renderStatus(onSuccess)
      await abrirEConfirmar()
      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('Não há assinatura para cancelar.'))
      expect(await screen.findByRole('link', { name: 'Ver planos' })).toBeInTheDocument()
      expect(assinaturaService.status).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('409 REEMBOLSO_INDISPONIVEL: tira o reembolso e oferece só o cancelamento simples', async () => {
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      assinaturaService.cancelar
        .mockRejectedValueOnce(erroHttp(409, { erro: 'REEMBOLSO_INDISPONIVEL' }))
        .mockResolvedValueOnce({ ...mensalAtiva, status: 'CANCELADA', cancelavel: false })
      renderStatus()
      await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
      await userEvent.click(screen.getByRole('checkbox', { name: /direito de arrependimento/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'O prazo de 7 dias para reembolso terminou. Você ainda pode cancelar sem reembolso.',
      )
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
      expect(assinaturaService.cancelar).toHaveBeenNthCalledWith(1, true)
      // Contrato 4.4: o 409 relê o status (o prazo pode ter passado).
      await waitFor(() => expect(assinaturaService.status).toHaveBeenCalledTimes(2))

      await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
      await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenNthCalledWith(2, false))
    })

    it('502: Mercado Pago fora, nada mudou, diálogo continua aberto', async () => {
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      assinaturaService.cancelar.mockRejectedValue(erroHttp(502, { erro: 'GATEWAY_INDISPONIVEL' }))
      renderStatus()
      await abrirEConfirmar()
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'O Mercado Pago não respondeu. Tente de novo em instantes; nada foi alterado.',
      )
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(assinaturaService.status).toHaveBeenCalledTimes(1)
    })
  })

  it('prazo sem fuso no dia de hoje (14/11) ainda oferece o reembolso', async () => {
    // Borda `>=` de dentroDoPrazo: o dia do prazo é hoje (hojeLocal mockado em 14/11).
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, reembolsoDisponivelAte: '2026-11-14' })
    renderStatus()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
    expect(screen.queryAllByRole('checkbox')).toHaveLength(1)
  })

  it('fora dos 7 dias não oferece o reembolso', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, reembolsoDisponivelAte: '2026-11-13' })
    renderStatus()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('falha ao cancelar mantém o diálogo aberto com a mensagem', async () => {
    assinaturaService.status.mockResolvedValue(mensalAtiva)
    assinaturaService.cancelar.mockRejectedValue(new Error('rede'))
    renderStatus()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível cancelar agora')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  describe('regressão: 429 no cancelamento caía no erro genérico', () => {
    const erro429 = (headers) => Object.assign(new Error('http'), { response: { status: 429, headers } })
    const abrirEConfirmar = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
    }

    it.each([
      // Mesmo texto padrão do checkout (PlanoPage): uma mensagem só para o 429.
      [undefined, 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.'],
      [{ 'retry-after': '30' }, 'Muitas tentativas. Tente novamente em 30 segundos.'],
    ])('headers %j', async (headers, esperado) => {
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      assinaturaService.cancelar.mockRejectedValue(erro429(headers))
      renderStatus()
      await abrirEConfirmar()
      expect(await screen.findByRole('alert')).toHaveTextContent(esperado)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
  })

  describe('regressão: diálogo prometia "mantém o Premium" com o reembolso marcado', () => {
    it('marcar o reembolso troca o texto; desmarcar devolve', async () => {
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      renderStatus()
      await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
      const dialog = screen.getByRole('dialog')
      const caixa = within(dialog).getByRole('checkbox', { name: /direito de arrependimento/ })

      await userEvent.click(caixa)
      expect(within(dialog).queryByText(/Você mantém o Premium/)).not.toBeInTheDocument()
      expect(within(dialog).getByText('A assinatura é cancelada com reembolso e o acesso Premium termina agora.')).toBeInTheDocument()

      await userEvent.click(caixa)
      expect(within(dialog).getByText('As cobranças param. Você mantém o Premium até 10 de dezembro de 2026.')).toBeInTheDocument()
    })
  })

  describe('regressão: assinatura CANCELADA dentro da janela não oferecia o reembolso (F-107)', () => {
    const erroHttp = (status, data) => Object.assign(new Error('http'), { response: { status, data } })
    const canceladaNaJanela = {
      ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null, reembolsoEmProcessamento: false,
    }
    const abrirEConfirmar = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Pedir reembolso' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar reembolso' }))
    }

    it('mostra o prazo, confirma num diálogo e envia solicitarReembolso true', async () => {
      const onSuccess = vi.fn()
      assinaturaService.status.mockResolvedValue(canceladaNaJanela)
      assinaturaService.cancelar.mockResolvedValue({
        ...canceladaNaJanela, status: 'REEMBOLSADA', reembolsoDisponivelAte: null,
      })
      renderStatus(onSuccess)

      expect(await screen.findByText('Reembolso disponível até')).toBeInTheDocument()
      expect(screen.getByText('17 de novembro de 2026')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cancelar assinatura' })).not.toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Pedir reembolso' }))
      expect(assinaturaService.cancelar).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByText('Pedir reembolso?')).toBeInTheDocument()
      expect(within(dialog).getByText(
        'Reembolso disponível até 17 de novembro de 2026. O acesso Premium termina agora e o valor volta pelo mesmo meio de pagamento.',
      )).toBeInTheDocument()
      expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar reembolso' }))
      await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledWith(true))
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      expect(onSuccess).toHaveBeenCalledWith('Assinatura cancelada e reembolso concluído.')
      expect(await screen.findByText('Reembolsada')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Pedir reembolso' })).not.toBeInTheDocument()
    })

    it('200 com reembolsoEmProcessamento: avisa e some a opção', async () => {
      const onSuccess = vi.fn()
      assinaturaService.status.mockResolvedValue(canceladaNaJanela)
      assinaturaService.cancelar.mockResolvedValue({
        ...canceladaNaJanela, reembolsoDisponivelAte: null, reembolsoEmProcessamento: true,
      })
      renderStatus(onSuccess)
      await abrirEConfirmar()

      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('Assinatura cancelada. Reembolso em processamento.'))
      expect(screen.getByText('Reembolso em processamento. O valor volta pelo mesmo meio de pagamento.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Pedir reembolso' })).not.toBeInTheDocument()
      expect(assinaturaService.status).toHaveBeenCalledTimes(1)
    })

    it('409 REEMBOLSO_INDISPONIVEL: avisa, trava a confirmação e relê o status', async () => {
      assinaturaService.status
        .mockResolvedValueOnce(canceladaNaJanela)
        .mockResolvedValueOnce({ ...canceladaNaJanela, reembolsoDisponivelAte: null })
      assinaturaService.cancelar.mockRejectedValue(erroHttp(409, { erro: 'REEMBOLSO_INDISPONIVEL', codigo: 'REEMBOLSO_INDISPONIVEL' }))
      renderStatus()
      await abrirEConfirmar()

      expect(await screen.findByRole('alert')).toHaveTextContent(/^O prazo de 7 dias para reembolso terminou\.$/)
      await waitFor(() => expect(assinaturaService.status).toHaveBeenCalledTimes(2))
      expect(screen.getByRole('button', { name: 'Confirmar reembolso' })).toBeDisabled()
      await userEvent.click(screen.getByRole('button', { name: 'Voltar' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.queryByRole('button', { name: 'Pedir reembolso' })).not.toBeInTheDocument()
      expect(screen.queryByText('Reembolso disponível até')).not.toBeInTheDocument()
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
    })

    it('404: avisa que não há reembolso disponível, fecha o diálogo e relê o status', async () => {
      const onSuccess = vi.fn()
      assinaturaService.status.mockResolvedValueOnce(canceladaNaJanela).mockResolvedValueOnce(null)
      assinaturaService.cancelar.mockRejectedValue(erroHttp(404, { erro: 'ASSINATURA_NAO_ENCONTRADA', codigo: 'ASSINATURA_NAO_ENCONTRADA' }))
      renderStatus(onSuccess)
      await abrirEConfirmar()

      await waitFor(() => expect(onSuccess).toHaveBeenCalledWith('Não há reembolso disponível para esta assinatura.'))
      expect(onSuccess).toHaveBeenCalledTimes(1)
      expect(await screen.findByRole('link', { name: 'Ver planos' })).toBeInTheDocument()
      expect(assinaturaService.status).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    describe('prazo pelo instante, não pelo dia', () => {
      const prazo = '2026-11-17T10:15:30-03:00'
      const limite = Date.parse(prazo)
      afterEach(() => vi.useRealTimers())

      // O hojeLocal mockado fica em 14/11 e o Date falso em 17/11 de propósito: o caminho com fuso
      // ignora hojeLocal, então a divergência prova que a decisão vem do instante e não do dia.
      it.each([
        ['1 ms antes', 1, limite - 1],
        ['no instante', 0, limite],
        ['1 ms depois', 0, limite + 1],
      ])('%s do prazo: %i botão de reembolso', async (_, botoes, agora) => {
        // Só o Date: setTimeout real mantém o userEvent e o findBy funcionando.
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(agora)
        assinaturaService.status.mockResolvedValue({ ...canceladaNaJanela, reembolsoDisponivelAte: prazo })
        renderStatus()
        expect(await screen.findByText('Cancelada — acesso até 10/12')).toBeInTheDocument()
        expect(screen.queryAllByRole('button', { name: 'Pedir reembolso' })).toHaveLength(botoes)
        expect(screen.queryAllByText('Reembolso disponível até')).toHaveLength(botoes)
      })
    })

    it('erro de rede: mantém o diálogo aberto com a mensagem do reembolso', async () => {
      assinaturaService.status.mockResolvedValue(canceladaNaJanela)
      assinaturaService.cancelar.mockRejectedValue(new Error('Network Error'))
      renderStatus()
      await abrirEConfirmar()

      expect(await screen.findByRole('alert')).toHaveTextContent(/^Não foi possível pedir o reembolso agora\. Tente novamente\.$/)
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Confirmar reembolso' })).toBeEnabled()
      expect(assinaturaService.status).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['reembolsoDisponivelAte nulo', { reembolsoDisponivelAte: null }, 'Cancelada — acesso até 10/12'],
      ['reembolso em processamento', { reembolsoEmProcessamento: true }, 'Cancelada — reembolso em andamento'],
      ['prazo vencido', { reembolsoDisponivelAte: '2026-11-13' }, 'Cancelada — acesso até 10/12'],
      // Desistência do checkout: o backend devolve o campo nulo; a UI segue o campo, não o status.
      ['PENDENTE cancelada', { acessoAte: null, reembolsoDisponivelAte: null }, 'Cancelada'],
    ])('%s: não oferece o reembolso', async (_, campos, rotulo) => {
      assinaturaService.status.mockResolvedValue({ ...canceladaNaJanela, ...campos })
      renderStatus()
      expect(await screen.findByText(rotulo)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Pedir reembolso' })).not.toBeInTheDocument()
      expect(screen.queryByText('Reembolso disponível até')).not.toBeInTheDocument()
    })
  })

  describe('contrato T-105 (fortunai#81): datas com offset', () => {
    it('Z perto da meia-noite mostra o dia de Brasília; -03:00 e sem offset seguem iguais', async () => {
      assinaturaService.status.mockResolvedValue({
        ...mensalAtiva,
        // 02:30 UTC de 10/12 = 23:30 de 09/12 em Brasília.
        proximaCobrancaEm: '2026-12-10T02:30:00Z',
        acessoAte: '2026-12-09T23:59:59-03:00',
      })
      renderStatus()
      expect(await screen.findByText('Premium mensal')).toBeInTheDocument()
      expect(screen.getAllByText('09 de dezembro de 2026')).toHaveLength(2)
      expect(screen.queryByText('10 de dezembro de 2026')).not.toBeInTheDocument()
    })

    it('LocalDateTime sem offset (backend atual) continua lido como dia de Brasília', async () => {
      assinaturaService.status.mockResolvedValue({ ...mensalAtiva, acessoAte: '2026-12-10T23:30:00', proximaCobrancaEm: null })
      renderStatus()
      expect(await screen.findByText('10 de dezembro de 2026')).toBeInTheDocument()
    })

    it.each([
      // 02:00 UTC de 14/11 = 23:00 de 13/11 em Brasília: prazo vencido (hoje é 14/11).
      ['2026-11-14T02:00:00Z', 0],
      ['2026-11-14T23:59:59-03:00', 1],
    ])('reembolsoDisponivelAte %s oferece %i caixa de reembolso', async (prazo, caixas) => {
      // Prazo com offset compara o instante: o relógio fica no mesmo 14/11 do hojeLocal mockado.
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(Date.parse('2026-11-14T12:00:00-03:00'))
      try {
        assinaturaService.status.mockResolvedValue({ ...mensalAtiva, reembolsoDisponivelAte: prazo })
        renderStatus()
        await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
        expect(screen.queryAllByRole('checkbox')).toHaveLength(caixas)
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('contrato T-105 (fortunai#81): desistir de assinatura PENDENTE', () => {
    const pendente = {
      status: 'PENDENTE',
      ciclo: 'MENSAL',
      acessoAte: null,
      proximaCobrancaEm: null,
      reembolsoDisponivelAte: null,
      cancelavel: false,
    }

    it('oferece desistir pelo status, sem texto de reembolso, envia false e relê o status', async () => {
      const onSuccess = vi.fn()
      // Carga inicial, releitura antes do POST e releitura depois dele.
      assinaturaService.status
        .mockResolvedValueOnce(pendente)
        .mockResolvedValueOnce(pendente)
        .mockResolvedValueOnce({ ...pendente, status: 'CANCELADA' })
      assinaturaService.cancelar.mockResolvedValue({ ...pendente, status: 'CANCELADA' })
      renderStatus(onSuccess)

      await userEvent.click(await screen.findByRole('button', { name: 'Desistir do pagamento pendente' }))
      expect(screen.queryByRole('button', { name: 'Cancelar assinatura' })).not.toBeInTheDocument()
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByText('Desistir do pagamento pendente?')).toBeInTheDocument()
      // T-138: texto novo, sem prometer checkout imediato.
      expect(within(dialog).getByText(
        'O link de pagamento deixa de valer. Pode levar alguns minutos até ser possível assinar de novo.',
      )).toBeInTheDocument()
      expect(within(dialog).queryByText(/reembolso/i)).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument()

      await userEvent.click(within(dialog).getByRole('button', { name: 'Confirmar desistência' }))
      await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledWith(false))
      expect(onSuccess).toHaveBeenCalledWith(
        'Pagamento pendente cancelado. Pode levar alguns minutos até ser possível assinar de novo.',
      )
      expect(await screen.findByText('Cancelada')).toBeInTheDocument()
      expect(assinaturaService.status).toHaveBeenCalledTimes(3)
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('pagamento aprovado antes de confirmar: a mensagem vem do DTO (cancelamento simples da ATIVA)', async () => {
      const onSuccess = vi.fn()
      const canceladaComAcesso = {
        ...pendente, status: 'CANCELADA', acessoAte: '2027-01-10T23:59:59-03:00',
      }
      assinaturaService.status
        .mockResolvedValueOnce(pendente)
        .mockResolvedValueOnce(pendente)
        .mockResolvedValueOnce(canceladaComAcesso)
      assinaturaService.cancelar.mockResolvedValue(canceladaComAcesso)
      renderStatus(onSuccess)

      await userEvent.click(await screen.findByRole('button', { name: 'Desistir do pagamento pendente' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar desistência' }))
      await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
      expect(onSuccess).toHaveBeenCalledWith('Assinatura cancelada.')
      expect(await screen.findByText('10 de janeiro de 2027')).toBeInTheDocument()
    })

    it('assinatura ATIVA não mostra a opção de desistir', async () => {
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      renderStatus()
      expect(await screen.findByRole('button', { name: 'Cancelar assinatura' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Desistir do pagamento pendente' })).not.toBeInTheDocument()
    })

    // A PENDENTE saiu daqui (revisão do PR #92): 409 sem `codigo` numa PENDENTE é estado incerto e
    // cai no bloco "regressão: 5xx na desistência deixava a tela velha aberta".
    it.each([
      ['ATIVA', mensalAtiva, 'Cancelar assinatura', 'Confirmar cancelamento'],
    ])('409 Conflito sem codigo (%s): relê o status e mostra a mensagem genérica', async (_, fixture, abrir, confirmar) => {
      assinaturaService.status.mockResolvedValue(fixture)
      assinaturaService.cancelar.mockRejectedValue(Object.assign(new Error('http'), {
        response: { status: 409, data: { erro: 'Conflito', mensagem: 'A conta foi atualizada por outra operação.' } },
      }))
      renderStatus()
      await userEvent.click(await screen.findByRole('button', { name: abrir }))
      await userEvent.click(screen.getByRole('button', { name: confirmar }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível cancelar agora. Tente novamente.')
      await waitFor(() => expect(assinaturaService.status).toHaveBeenCalledTimes(2))
    })
  })

  describe('contrato T-137 (fortunai#139): desistência negada', () => {
    const pendente = {
      status: 'PENDENTE', ciclo: 'MENSAL', acessoAte: null, proximaCobrancaEm: null,
      reembolsoDisponivelAte: null, cancelavel: false,
    }
    // Textos do backend (AssinaturaCancelamentoService, fortunai#139): a tela mostra como vêm.
    const MSG_EM_ANALISE = 'Já existe um pagamento em aberto para esta assinatura, então ainda não '
      + 'dá para desistir dela. Conclua esse pagamento ou aguarde a confirmação dele.'
    const MSG_APROVADO_E_ATIVA = 'O pagamento desta assinatura foi aprovado e o seu Premium já está '
      + 'ativo. A desistência não foi aplicada. Se quiser cancelar ou pedir reembolso, faça um novo pedido.'
    const negada = (mensagem) => Object.assign(new Error('http'), {
      response: {
        status: 409,
        data: { status: 409, erro: 'CHECKOUT_EM_ANDAMENTO', codigo: 'CHECKOUT_EM_ANDAMENTO', mensagem },
        headers: { 'retry-after': '3' },
      },
    })
    const desistir = async () => {
      await userEvent.click(await screen.findByRole('button', { name: 'Desistir do pagamento pendente' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar desistência' }))
    }

    /**
     * Confirma com o relógio real; a resposta do POST só chega depois, já com o relógio falso.
     * Assim uma repetição agendada pelo Retry-After cairia no relógio falso e seria avançada.
     */
    const desistenciaRecusada = async (erro) => {
      let rejeitar
      assinaturaService.cancelar.mockReturnValueOnce(new Promise((_resolve, reject) => { rejeitar = reject }))
      await desistir()
      await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1))
      vi.useFakeTimers()
      await act(async () => { rejeitar(erro) })
    }
    /** GET antes do POST devolve `antes`; depois dele, `depois`. Vale com ou sem a releitura antes do POST. */
    const statusAntesEDepois = (antes, depois) => assinaturaService.status.mockImplementation(
      async () => (assinaturaService.cancelar.mock.calls.length > 0 ? depois : antes))
    /** Quantas leituras do status vieram depois do POST. */
    const relidasDepoisDoPost = () => {
      const post = assinaturaService.cancelar.mock.invocationCallOrder[0]
      return assinaturaService.status.mock.invocationCallOrder.filter((ordem) => ordem > post).length
    }
    /** Um `act` por intervalo de 1 s: cada volta deixa o React agendar o timer seguinte. */
    const passar = async (segundos) => {
      for (let i = 0; i < segundos; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    }
    const semCodigo = (status, data) => Object.assign(new Error('http'), { response: { status, data } })
    const AVISO_INCERTO = 'Não foi possível confirmar a desistência.'

    afterEach(() => vi.useRealTimers())

    it('pagamento em análise: diz que não foi aceita e por quê, relê uma vez e continua pendente', async () => {
      const onSuccess = vi.fn()
      assinaturaService.status.mockResolvedValue(pendente)
      renderStatus(onSuccess)
      await desistenciaRecusada(negada(MSG_EM_ANALISE))
      await passar(60)

      // Não repete sozinho pelo Retry-After: 3.
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      expect(relidasDepoisDoPost()).toBe(1)
      expect(screen.getByText('A desistência não foi aceita.')).toBeInTheDocument()
      expect(screen.getByText(MSG_EM_ANALISE)).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('Aguardando pagamento')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Desistir do pagamento pendente' })).toBeEnabled()
      expect(onSuccess).not.toHaveBeenCalled()
    })

    it('pagamento aprovado: a releitura volta ATIVA e a tela sai do estado pendente', async () => {
      statusAntesEDepois(pendente, mensalAtiva)
      assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
      renderStatus()
      await desistir()

      expect(await screen.findByText('Ativa')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByText('A desistência não foi aceita.')).toBeInTheDocument()
      expect(screen.getByText(MSG_APROVADO_E_ATIVA)).toBeInTheDocument()
      expect(screen.queryByText('Aguardando pagamento')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Desistir do pagamento pendente' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Cancelar assinatura' })).toBeInTheDocument()
      expect(relidasDepoisDoPost()).toBe(1)
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
    })

    it('regressão: tela velha depois do 409 deixaria um segundo "desistir" cancelar a assinatura recém-paga', async () => {
      statusAntesEDepois(pendente, mensalAtiva)
      assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
      renderStatus()
      await desistir()
      await screen.findByText('Ativa')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      // Não há mais como confirmar uma "desistência": o único caminho é o cancelamento da ATIVA,
      // com o diálogo e o texto dela (um pedido novo, pelas regras do status relido).
      expect(screen.queryByRole('button', { name: 'Desistir do pagamento pendente' })).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Cancelar assinatura' }))
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByText('Cancelar assinatura?')).toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: 'Confirmar desistência' })).not.toBeInTheDocument()
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
    })

    it('desistência sem resposta (rede caiu ou pedido abortado): relê o status e não repete o POST', async () => {
      statusAntesEDepois(pendente, mensalAtiva)
      renderStatus()
      await desistenciaRecusada(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }))
      await passar(120)

      expect(screen.getByText(AVISO_INCERTO)).toBeInTheDocument()
      expect(screen.getByText('Confira abaixo a situação da assinatura.')).toBeInTheDocument()
      expect(screen.getByText('Ativa')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(relidasDepoisDoPost()).toBe(1)
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
    })

    describe('regressão: 5xx na desistência deixava a tela velha aberta', () => {
      // Um 5xx numa PENDENTE não diz se algo mudou (o pagamento pode ter sido aprovado). Um segundo
      // "Confirmar desistência" mandaria cancelar(false) e o backend, vendo a ATIVA, cancelaria a assinatura recém-paga.
      it.each([
        ['502 sem codigo', semCodigo(502)],
        ['524 sem codigo', semCodigo(524)],
        ['504 sem codigo', semCodigo(504, {})],
        ['409 sem codigo (conflito de versão)', semCodigo(409, { erro: 'Conflito', mensagem: 'A conta foi atualizada por outra operação.' })],
      ])('%s: fecha o diálogo, avisa, relê uma vez e não repete o POST', async (_nome, erro) => {
        statusAntesEDepois(pendente, mensalAtiva)
        renderStatus()
        await desistenciaRecusada(erro)
        await passar(60)

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByText(AVISO_INCERTO)).toBeInTheDocument()
        expect(screen.getByText('Confira abaixo a situação da assinatura.')).toBeInTheDocument()
        expect(screen.queryByText(/nada foi alterado/)).not.toBeInTheDocument()
        expect(screen.getByText('Ativa')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Desistir do pagamento pendente' })).not.toBeInTheDocument()
        expect(relidasDepoisDoPost()).toBe(1)
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })

      // 5xx do próprio backend numa PENDENTE (fortunai, confirmado no código): 503 com a flag
      // desligada, 500 em erro inesperado e 502 GATEWAY_INDISPONIVEL quando o servidor já tem a
      // MENSAL ATIVA. Nenhum diz o que houve: a tela não afirma que nada mudou e relê.
      it.each([
        ['500 erro inesperado', semCodigo(500, { status: 500, erro: 'Internal Server Error' })],
        ['503 PAGAMENTOS_DESABILITADOS', semCodigo(503, {
          status: 503, erro: 'PAGAMENTOS_DESABILITADOS', codigo: 'PAGAMENTOS_DESABILITADOS',
        })],
        ['502 GATEWAY_INDISPONIVEL', semCodigo(502, {
          status: 502, erro: 'GATEWAY_INDISPONIVEL', codigo: 'GATEWAY_INDISPONIVEL',
        })],
      ])('%s: fecha o diálogo, avisa sem dizer que nada mudou e relê uma vez', async (_nome, erro) => {
        statusAntesEDepois(pendente, mensalAtiva)
        renderStatus()
        await desistenciaRecusada(erro)
        await passar(60)

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByText(AVISO_INCERTO)).toBeInTheDocument()
        expect(screen.getByText('Confira abaixo a situação da assinatura.')).toBeInTheDocument()
        expect(screen.queryByText(/nada foi alterado/i)).not.toBeInTheDocument()
        expect(screen.queryByText(/indisponível no momento/i)).not.toBeInTheDocument()
        expect(screen.getByText('Ativa')).toBeInTheDocument()
        expect(relidasDepoisDoPost()).toBe(1)
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })

      it.each([
        ['429', Object.assign(new Error('http'), { response: { status: 429, headers: { 'retry-after': '30' } } }),
          'Muitas tentativas. Tente novamente em 30 segundos.'],
      ])('%s numa PENDENTE continua no diálogo com a mensagem dele', async (_nome, erro, texto) => {
        assinaturaService.status.mockResolvedValue(pendente)
        assinaturaService.cancelar.mockRejectedValue(erro)
        renderStatus()
        await desistir()
        expect(await screen.findByRole('alert')).toHaveTextContent(texto)
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(relidasDepoisDoPost()).toBe(0)
      })
    })

    describe('regressão: 409 com código que não é da desistência deixava o diálogo aberto numa PENDENTE', () => {
      // Só CHECKOUT_EM_ANDAMENTO e REEMBOLSO_INDISPONIVEL são respostas da desistência. Outro código
      // (ou o `Conflito` da escrita concorrente) não diz o que houve: mesmo caminho do estado incerto.
      it.each([
        ['ASSINATURA_VIGENTE', { status: 409, erro: 'ASSINATURA_VIGENTE', codigo: 'ASSINATURA_VIGENTE' }],
        ['TERMOS_PENDENTES', { status: 409, erro: 'TERMOS_PENDENTES', codigo: 'TERMOS_PENDENTES' }],
        ['Conflito em `codigo`', {
          status: 409, erro: 'Conflito', codigo: 'Conflito',
          mensagem: 'A conta foi atualizada por outra operação. Recarregue e tente novamente.',
        }],
      ])('409 %s: fecha o diálogo, avisa, relê uma vez e não repete o POST', async (_nome, data) => {
        statusAntesEDepois(pendente, mensalAtiva)
        renderStatus()
        await desistenciaRecusada(semCodigo(409, data))
        await passar(60)

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.getByText(AVISO_INCERTO)).toBeInTheDocument()
        expect(screen.queryByText('A conta foi atualizada por outra operação. Recarregue e tente novamente.'))
          .not.toBeInTheDocument()
        expect(screen.getByText('Ativa')).toBeInTheDocument()
        expect(relidasDepoisDoPost()).toBe(1)
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })
    })

    describe('regressão: tela velha em PENDENTE mandava a desistência para uma assinatura já ATIVA', () => {
      // Sem erro nenhum: com a ATIVA no servidor, o POST de "desistir" cancelaria a renovação (200).
      // Reler logo antes do POST reduz a janela; fechá-la de vez é decisão pendente do backend.
      it('relê antes do POST: voltou ATIVA, não envia, fecha o diálogo e mostra o status novo', async () => {
        const onSuccess = vi.fn()
        assinaturaService.status.mockResolvedValueOnce(pendente).mockResolvedValue(mensalAtiva)
        renderStatus(onSuccess)
        await desistir()

        expect(await screen.findByText('Ativa')).toBeInTheDocument()
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(screen.getByText('A assinatura mudou antes da desistência.')).toBeInTheDocument()
        expect(screen.getByText('Nada foi enviado. Confira abaixo a situação atual.')).toBeInTheDocument()
        expect(assinaturaService.cancelar).not.toHaveBeenCalled()
        expect(assinaturaService.status).toHaveBeenCalledTimes(2)
        expect(onSuccess).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: 'Cancelar assinatura' })).toBeEnabled()
      })

      it('releitura antes do POST falhando: não envia e fica no diálogo com o erro', async () => {
        assinaturaService.status.mockResolvedValueOnce(pendente).mockRejectedValueOnce(new Error('rede'))
        renderStatus()
        await desistir()

        const dialog = screen.getByRole('dialog')
        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Não foi possível cancelar agora. Tente novamente.')
        expect(within(dialog).getByRole('button', { name: 'Confirmar desistência' })).toBeEnabled()
        expect(assinaturaService.cancelar).not.toHaveBeenCalled()
        expect(assinaturaService.status).toHaveBeenCalledTimes(2)
      })
    })

    describe('regressão: desistência prometia assinar de novo na hora (T-138)', () => {
      // fortunai#141: depois do 200, o checkout novo só abre quando o Mercado Pago confirmar que o
      // link antigo fechou. O texto não pode prometer que dá para assinar já.
      const ESPERA = 'Pode levar alguns minutos até ser possível assinar de novo.'

      it('o diálogo não promete checkout imediato', async () => {
        assinaturaService.status.mockResolvedValue(pendente)
        renderStatus()
        await userEvent.click(await screen.findByRole('button', { name: 'Desistir do pagamento pendente' }))
        const dialog = screen.getByRole('dialog')
        expect(within(dialog).getByText(`O link de pagamento deixa de valer. ${ESPERA}`)).toBeInTheDocument()
        expect(within(dialog).queryByText(/quando quiser/)).not.toBeInTheDocument()
      })

      it('o aviso do 200 também não', async () => {
        const onSuccess = vi.fn()
        const canceladaSemAcesso = { ...pendente, status: 'CANCELADA' }
        statusAntesEDepois(pendente, canceladaSemAcesso)
        assinaturaService.cancelar.mockResolvedValue(canceladaSemAcesso)
        renderStatus(onSuccess)
        await desistir()

        await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
        expect(onSuccess).toHaveBeenCalledWith(`Pagamento pendente cancelado. ${ESPERA}`)
        expect(await screen.findByText('Cancelada')).toBeInTheDocument()
      })
    })

    describe('regressão: botão de fora clicável durante a releitura depois do 409', () => {
      it('"Desistir do pagamento pendente" fica desativado até a releitura voltar', async () => {
        let resolverReleitura
        assinaturaService.status
          .mockResolvedValueOnce(pendente)
          .mockResolvedValueOnce(pendente)
          .mockReturnValueOnce(new Promise((resolve) => { resolverReleitura = resolve }))
        assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
        renderStatus()
        await desistir()

        await screen.findByText('A desistência não foi aceita.')
        // Por texto: durante a saída do diálogo o resto da tela fica aria-hidden.
        expect(screen.getByText('Desistir do pagamento pendente').closest('button')).toBeDisabled()

        await act(async () => { resolverReleitura(mensalAtiva) })
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(screen.getByRole('button', { name: 'Cancelar assinatura' })).toBeEnabled()
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })

      it('diálogo aberto fecha se a releitura trouxer outro status, em vez de mudar de sentido', async () => {
        const canceladaNaJanela = { ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null }
        assinaturaService.status.mockResolvedValueOnce(mensalAtiva).mockResolvedValueOnce(canceladaNaJanela)
        assinaturaService.cancelar.mockRejectedValue(semCodigo(409, { erro: 'Conflito' }))
        renderStatus()
        await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
        await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))

        await waitFor(() => expect(assinaturaService.status).toHaveBeenCalledTimes(2))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(screen.queryByText('Pedir reembolso?')).not.toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Pedir reembolso' })).toBeEnabled()
      })

      it('o aviso continua na tela ao abrir o pedido novo', async () => {
        statusAntesEDepois(pendente, mensalAtiva)
        assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
        renderStatus()
        await desistir()
        await screen.findByText('Ativa')
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

        await userEvent.click(screen.getByRole('button', { name: 'Cancelar assinatura' }))
        expect(within(screen.getByRole('dialog')).getByText('Cancelar assinatura?')).toBeInTheDocument()
        expect(screen.getByText('A desistência não foi aceita.')).toBeInTheDocument()
        expect(screen.getByText(MSG_APROVADO_E_ATIVA)).toBeInTheDocument()
      })

      it('releitura sem await (409 Conflito na ATIVA): só ela segura o botão de fora', async () => {
        let resolverReleitura
        assinaturaService.status
          .mockResolvedValueOnce(mensalAtiva)
          .mockReturnValueOnce(new Promise((resolve) => { resolverReleitura = resolve }))
        assinaturaService.cancelar.mockRejectedValue(semCodigo(409, { erro: 'Conflito' }))
        renderStatus()
        await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
        await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))

        expect(await within(screen.getByRole('dialog')).findByRole('alert'))
          .toHaveTextContent('Não foi possível cancelar agora. Tente novamente.')
        // O POST já voltou (cancelando = false): o que desativa o botão de fora é a releitura em curso.
        expect(screen.getByRole('button', { name: 'Confirmar cancelamento' })).toBeEnabled()
        expect(screen.getByText('Cancelar assinatura').closest('button')).toBeDisabled()

        await act(async () => { resolverReleitura(mensalAtiva) })
        await waitFor(() => expect(screen.getByText('Cancelar assinatura').closest('button')).toBeEnabled())
        expect(assinaturaService.status).toHaveBeenCalledTimes(2)
      })
    })

    describe('regressão: foco ia para o body ao fechar o pedido novo com o aviso na tela', () => {
      it.each([
        ['"Manter assinatura"', () => userEvent.click(screen.getByRole('button', { name: 'Manter assinatura' }))],
        ['Esc', () => userEvent.keyboard('{Escape}')],
      ])('fechar com %s devolve o foco ao botão que abriu o diálogo', async (_nome, fechar) => {
        statusAntesEDepois(pendente, mensalAtiva)
        assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
        renderStatus()
        await desistir()
        await screen.findByText('Ativa')
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

        const botao = screen.getByRole('button', { name: 'Cancelar assinatura' })
        await userEvent.click(botao)
        expect(within(screen.getByRole('dialog')).getByText('Cancelar assinatura?')).toBeInTheDocument()
        await fechar()

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(document.activeElement).toBe(botao)
        expect(screen.getByText('A desistência não foi aceita.')).toBeInTheDocument()
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })
    })

    describe('regressão: releitura sem assinatura (PENDENTE expirada) e o aviso', () => {
      const GRATUITO = 'Você está no plano Gratuito. O Premium aumenta os limites de uso e libera exportação em PDF e alertas de preço.'

      it('releitura antes do POST volta sem assinatura: o aviso aparece junto do plano Gratuito', async () => {
        assinaturaService.status.mockResolvedValueOnce(pendente).mockResolvedValue(null)
        renderStatus()
        await desistir()

        expect(await screen.findByText(GRATUITO)).toBeInTheDocument()
        expect(screen.getByText('A assinatura mudou antes da desistência.')).toBeInTheDocument()
        expect(screen.getByText('Nada foi enviado. Confira abaixo a situação atual.')).toBeInTheDocument()
        expect(assinaturaService.cancelar).not.toHaveBeenCalled()
      })

      it('estado incerto e releitura sem assinatura: o aviso continua junto do plano Gratuito', async () => {
        statusAntesEDepois(pendente, null)
        assinaturaService.cancelar.mockRejectedValue(semCodigo(500, { status: 500, erro: 'Internal Server Error' }))
        renderStatus()
        await desistir()

        expect(await screen.findByText(GRATUITO)).toBeInTheDocument()
        expect(screen.getByText(AVISO_INCERTO)).toBeInTheDocument()
        expect(screen.getByText('Confira abaixo a situação da assinatura.')).toBeInTheDocument()
        expect(relidasDepoisDoPost()).toBe(1)
      })
    })

    describe('regressão: diálogo fechava sem aviso quando a releitura trazia outro status', () => {
      const canceladaNaJanela = { ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null }
      const cancelarAtiva = async () => {
        renderStatus()
        await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
        await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
      }

      it('409 Conflito na ATIVA e releitura CANCELADA: fecha e avisa fora do diálogo, com o foco no aviso', async () => {
        assinaturaService.status.mockResolvedValueOnce(mensalAtiva).mockResolvedValueOnce(canceladaNaJanela)
        assinaturaService.cancelar.mockRejectedValue(semCodigo(409, { erro: 'Conflito' }))
        await cancelarAtiva()

        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        expect(screen.getByText('A assinatura mudou.')).toBeInTheDocument()
        expect(screen.getByText('Confira abaixo a situação atual.')).toBeInTheDocument()
        expect(document.activeElement).toBe(screen.getByText('A assinatura mudou.').closest('.MuiAlert-root'))
        expect(screen.getByRole('button', { name: 'Pedir reembolso' })).toBeEnabled()
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })

      it('releitura com o mesmo status: o diálogo fica com o erro e não há aviso de fora', async () => {
        assinaturaService.status.mockResolvedValue(mensalAtiva)
        assinaturaService.cancelar.mockRejectedValue(semCodigo(409, { erro: 'Conflito' }))
        await cancelarAtiva()

        expect(await within(screen.getByRole('dialog')).findByRole('alert'))
          .toHaveTextContent('Não foi possível cancelar agora. Tente novamente.')
        await waitFor(() => expect(assinaturaService.status).toHaveBeenCalledTimes(2))
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        expect(screen.queryByText('A assinatura mudou.')).not.toBeInTheDocument()
      })
    })

    describe('regressão: aviso atrasado roubava o foco depois de o usuário fechar o diálogo', () => {
      it('diálogo fechado antes da releitura voltar CANCELADA: sem "A assinatura mudou." e o foco fica onde estava', async () => {
        const canceladaNaJanela = { ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null }
        let resolverReleitura
        assinaturaService.status
          .mockResolvedValueOnce(mensalAtiva)
          .mockReturnValueOnce(new Promise((resolve) => { resolverReleitura = resolve }))
        assinaturaService.cancelar.mockRejectedValue(semCodigo(409, { erro: 'Conflito' }))
        renderStatus()
        await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
        await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
        expect(await within(screen.getByRole('dialog')).findByRole('alert'))
          .toHaveTextContent('Não foi possível cancelar agora. Tente novamente.')

        await userEvent.click(screen.getByRole('button', { name: 'Manter assinatura' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
        const focoAntes = document.activeElement

        await act(async () => { resolverReleitura(canceladaNaJanela) })
        expect(await screen.findByRole('button', { name: 'Pedir reembolso' })).toBeInTheDocument()
        expect(screen.queryByText('A assinatura mudou.')).not.toBeInTheDocument()
        expect(document.activeElement).toBe(focoAntes)
        expect(assinaturaService.status).toHaveBeenCalledTimes(2)
        expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      })
    })

    describe('regressão: foco e leitura do aviso depois de fechar o diálogo', () => {
      const alertaDoAviso = () => screen.getByText('A desistência não foi aceita.').closest('.MuiAlert-root')

      it('o foco vai para o aviso, não para o botão que mudou de texto', async () => {
        statusAntesEDepois(pendente, mensalAtiva)
        assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
        renderStatus()
        await desistir()
        await screen.findByText('Ativa')
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

        expect(document.activeElement).toBe(alertaDoAviso())
      })

      it('releitura falhando: o aviso é o mesmo elemento (anunciado uma vez só)', async () => {
        let rejeitarReleitura
        assinaturaService.status
          .mockResolvedValueOnce(pendente)
          .mockResolvedValueOnce(pendente)
          .mockReturnValueOnce(new Promise((_resolve, reject) => { rejeitarReleitura = reject }))
        assinaturaService.cancelar.mockRejectedValue(negada(MSG_EM_ANALISE))
        renderStatus()
        await desistir()
        await screen.findByText('A desistência não foi aceita.')
        const antes = alertaDoAviso()

        await act(async () => { rejeitarReleitura(new Error('rede')) })
        expect(await screen.findByText('Não foi possível carregar sua assinatura.')).toBeInTheDocument()
        expect(screen.getAllByText('A desistência não foi aceita.')).toHaveLength(1)
        expect(alertaDoAviso()).toBe(antes)
      })
    })

    it('segundo clique em "Confirmar desistência" com o pedido em curso é ignorado', async () => {
      assinaturaService.status.mockResolvedValue(pendente)
      assinaturaService.cancelar.mockReturnValueOnce(new Promise(() => {}))
      renderStatus()
      await desistir()
      await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar desistência' }))
      expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1)
      expect(assinaturaService.status).toHaveBeenCalledTimes(2)
    })

    it('pagamento aprovado na mensal já cancelada: segue o status relido (CANCELADA com acesso), sem supor ATIVA', async () => {
      const canceladaComAcesso = { ...pendente, status: 'CANCELADA', acessoAte: '2027-02-10T23:59:59-03:00' }
      statusAntesEDepois(pendente, canceladaComAcesso)
      assinaturaService.cancelar.mockRejectedValue(negada(MSG_APROVADO_E_ATIVA))
      renderStatus()
      await desistir()

      expect(await screen.findByText('10 de fevereiro de 2027')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByText(MSG_APROVADO_E_ATIVA)).toBeInTheDocument()
      expect(screen.queryByText('Aguardando pagamento')).not.toBeInTheDocument()
      expect(screen.queryByText('Ativa')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Desistir do pagamento pendente' })).not.toBeInTheDocument()
    })

    it('releitura falhando depois do 409: o motivo continua na tela', async () => {
      assinaturaService.status
        .mockResolvedValueOnce(pendente)
        .mockResolvedValueOnce(pendente)
        .mockRejectedValueOnce(new Error('rede'))
      assinaturaService.cancelar.mockRejectedValue(negada(MSG_EM_ANALISE))
      renderStatus()
      await desistir()

      expect(await screen.findByText('Não foi possível carregar sua assinatura.')).toBeInTheDocument()
      expect(screen.getByText(MSG_EM_ANALISE)).toBeInTheDocument()
    })

    it('espera longa: com a desistência em curso, o botão fica desativado, aria-busy e com aviso', async () => {
      let resolver
      assinaturaService.status.mockResolvedValue(pendente)
      assinaturaService.cancelar.mockReturnValueOnce(new Promise((resolve) => { resolver = resolve }))
      renderStatus()
      await desistir()
      await waitFor(() => expect(assinaturaService.cancelar).toHaveBeenCalledTimes(1))

      const confirmar = screen.getByRole('button', { name: 'Confirmar desistência' })
      expect(confirmar).toBeDisabled()
      expect(confirmar).toHaveAttribute('aria-busy', 'true')
      expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Processando…')
      expect(screen.getByRole('button', { name: 'Voltar' })).toBeDisabled()

      await act(async () => { resolver({ ...pendente, status: 'CANCELADA' }) })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('espera longa: depois de um erro o botão volta a ficar ativo', async () => {
      let rejeitar
      assinaturaService.status.mockResolvedValue(mensalAtiva)
      assinaturaService.cancelar.mockReturnValueOnce(new Promise((_resolve, reject) => { rejeitar = reject }))
      renderStatus()
      await userEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }))
      const confirmar = screen.getByRole('button', { name: 'Confirmar cancelamento' })
      expect(confirmar).toHaveAttribute('aria-busy', 'true')

      await act(async () => { rejeitar(new Error('rede')) })
      expect(confirmar).toBeEnabled()
      expect(confirmar).not.toHaveAttribute('aria-busy', 'true')
      expect(within(screen.getByRole('dialog')).getByRole('status')).toBeEmptyDOMElement()
    })
  })

  // Os dois casos dependem da ordem (Vitest roda os testes de um arquivo em sequência).
  describe('regressão: fila de mockResolvedValueOnce vazava para o teste seguinte', () => {
    it('deixa um valor Once sem consumir', () => {
      assinaturaService.status.mockResolvedValueOnce(mensalAtiva)
      expect(assinaturaService.status).toHaveBeenCalledTimes(0)
    })

    it('o teste seguinte começa sem a fila do anterior', () => {
      expect(assinaturaService.status()).toBeUndefined()
    })
  })
})

describe('regressão: cor do status da assinatura', () => {
  it.each([
    ['ATIVA', {}, 'Ativa', 'Success'],
    ['PENDENTE', { acessoAte: null }, 'Aguardando pagamento', 'Warning'],
    ['EM_ATRASO', {}, 'Pagamento em atraso', 'Warning'],
    ['CANCELADA com acesso vigente (agendado)', { status: 'CANCELADA' }, 'Cancelada — acesso até 10/12', 'Warning'],
    ['CANCELADA no último dia de acesso', { status: 'CANCELADA', acessoAte: '2026-11-14' }, 'Cancelada — acesso até 14/11', 'Warning'],
    ['CANCELADA com instante futuro com offset', { status: 'CANCELADA', acessoAte: '2099-01-01T10:00:00-03:00' }, 'Cancelada — acesso até 01/01/2099', 'Warning'],
    ['CANCELADA com acesso vencido', { status: 'CANCELADA', acessoAte: '2026-11-01' }, 'Cancelada', 'Default'],
    ['CANCELADA com instante vencido', { status: 'CANCELADA', acessoAte: '2020-01-01T10:00:00-03:00' }, 'Cancelada', 'Default'],
    ['CANCELADA sem acesso (desistência)', { status: 'CANCELADA', acessoAte: null }, 'Cancelada', 'Default'],
    ['CANCELADA com reembolso em processamento', { status: 'CANCELADA', acessoAte: '2020-01-01T10:00:00-03:00', reembolsoEmProcessamento: true }, 'Cancelada — reembolso em andamento', 'Warning'],
    ['EXPIRADA', { acessoAte: null }, 'Expirada', 'Error'],
    ['REEMBOLSADA', {}, 'Reembolsada', 'Default'],
    ['DESCONHECIDO', {}, 'DESCONHECIDO', 'Default'],
  ])('%s', async (caso, extra, texto, cor) => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: caso, ...extra })
    renderStatus()
    const chip = (await screen.findByText(texto)).closest('.MuiChip-root')
    expect([...chip.classList].filter((c) => /^MuiChip-color/.test(c))).toEqual([`MuiChip-color${cor}`])
  })

  const fimDoAcesso = '2026-11-14T10:00:00-03:00'
  const instante = Date.parse(fimDoAcesso)

  it.each([
    ['1 ms antes', 'Warning', instante - 1, 'Cancelada — acesso até 14/11'],
    ['no instante', 'Default', instante, 'Cancelada'],
    ['1 ms depois', 'Default', instante + 1, 'Cancelada'],
  ])('CANCELADA %s de acessoAte: chip %s', async (_, cor, agora, texto) => {
    try {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(agora)
      assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'CANCELADA', acessoAte: fimDoAcesso })
      renderStatus()
      const chip = (await screen.findByText(texto)).closest('.MuiChip-root')
      expect([...chip.classList].filter((c) => /^MuiChip-color/.test(c))).toEqual([`MuiChip-color${cor}`])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('regressão: rótulos de cancelamento (F-116)', () => {
  const corDoChip = (chip) => [...chip.classList].filter((c) => /^MuiChip-color/.test(c))
  const vencido = '2026-11-01'

  it('EM_ATRASO continua amarelo: ainda há acesso e a cobrança está sendo refeita', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'EM_ATRASO' })
    renderStatus()
    const chip = (await screen.findByText('Pagamento em atraso')).closest('.MuiChip-root')
    expect(corDoChip(chip)).toEqual(['MuiChip-colorWarning'])
  })

  it.each([
    // hojeLocal mockado em 14/11; `mensalAtiva.acessoAte` é 10/12.
    ['acesso vigente', {}, 'Cancelada — acesso até 10/12', 'Warning'],
    ['último dia de acesso', { acessoAte: '2026-11-14' }, 'Cancelada — acesso até 14/11', 'Warning'],
    ['dia e mês com dois dígitos', { acessoAte: '2027-01-05' }, 'Cancelada — acesso até 05/01/2027', 'Warning'],
    // 02:30 UTC de 05/01 = 23:30 de 04/01 em Brasília.
    ['instante com offset mostra o dia de Brasília', { acessoAte: '2099-01-05T02:30:00Z' }, 'Cancelada — acesso até 04/01/2099', 'Warning'],
    ['reembolso em andamento sem acesso', { acessoAte: vencido, reembolsoEmProcessamento: true }, 'Cancelada — reembolso em andamento', 'Warning'],
    ['reembolso em andamento vence o acesso vigente', { reembolsoEmProcessamento: true }, 'Cancelada — reembolso em andamento', 'Warning'],
    ['reembolso em andamento vence a falta de pagamento', { acessoAte: vencido, reembolsoEmProcessamento: true, motivoCancelamento: 'FALTA_DE_PAGAMENTO' }, 'Cancelada — reembolso em andamento', 'Warning'],
    ['falta de pagamento sem acesso', { acessoAte: vencido, motivoCancelamento: 'FALTA_DE_PAGAMENTO' }, 'Cancelada por falta de pagamento', 'Error'],
    ['falta de pagamento com acesso vigente', { motivoCancelamento: 'FALTA_DE_PAGAMENTO' }, 'Cancelada por falta de pagamento — acesso até 10/12', 'Error'],
    ['pedido do usuário, sem acesso', { acessoAte: vencido, motivoCancelamento: 'PEDIDO_DO_USUARIO' }, 'Cancelada', 'Default'],
    ['pedido do usuário, acesso vigente', { motivoCancelamento: 'PEDIDO_DO_USUARIO' }, 'Cancelada — acesso até 10/12', 'Warning'],
    ['motivo ausente (backend atual), sem acesso', { acessoAte: vencido }, 'Cancelada', 'Default'],
    ['motivo nulo, sem acesso', { acessoAte: null, motivoCancelamento: null }, 'Cancelada', 'Default'],
  ])('CANCELADA, %s', async (_, extra, texto, cor) => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'CANCELADA', cancelavel: false, ...extra })
    renderStatus()
    const chip = (await screen.findByText(texto)).closest('.MuiChip-root')
    expect(corDoChip(chip)).toEqual([`MuiChip-color${cor}`])
  })

  it('o motivo só vale para a CANCELADA: EXPIRADA por falta de pagamento segue "Expirada"', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'EXPIRADA', acessoAte: null, motivoCancelamento: 'FALTA_DE_PAGAMENTO' })
    renderStatus()
    const chip = (await screen.findByText('Expirada')).closest('.MuiChip-root')
    expect(corDoChip(chip)).toEqual(['MuiChip-colorError'])
    expect(screen.queryByText('Cancelada por falta de pagamento')).not.toBeInTheDocument()
  })

  it('a linha "Acesso até" com a data por extenso continua junto do chip', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null })
    renderStatus()
    expect(await screen.findByText('Cancelada — acesso até 10/12')).toBeInTheDocument()
    expect(screen.getByText('Acesso até')).toBeInTheDocument()
    expect(screen.getAllByText('10 de dezembro de 2026')).toHaveLength(1)
  })
})

describe('regressão: ano no selo de cancelada', () => {
  // hojeLocal mockado em 14/11/2026.
  const cancelada = (acessoAte) => ({ ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null, acessoAte })

  it('acesso em ano posterior mostra o ano', async () => {
    assinaturaService.status.mockResolvedValue(cancelada('2027-03-15'))
    renderStatus()
    expect(await screen.findByText('Cancelada — acesso até 15/03/2027')).toBeInTheDocument()
  })

  it('acesso no ano corrente mostra só dia e mês', async () => {
    assinaturaService.status.mockResolvedValue(cancelada('2026-12-10'))
    renderStatus()
    const chip = await screen.findByText('Cancelada — acesso até 10/12')
    expect(chip.textContent).toBe('Cancelada — acesso até 10/12')
    expect(screen.queryByText(/acesso até 10[/]12[/]/)).not.toBeInTheDocument()
  })

  // "Hoje" num ano diferente do relógio real: pega quem tirar o ano de `new Date()`.
  it.each([
    ['2028-01-01', 'Cancelada — acesso até 01/01/2028'],
    ['2027-12-31', 'Cancelada — acesso até 31/12'],
  ])('o ano corrente vem de hojeLocal: acesso em %s', async (acessoAte, texto) => {
    hojeLocal.mockReturnValue('2027-12-31')
    assinaturaService.status.mockResolvedValue(cancelada(acessoAte))
    renderStatus()
    expect(await screen.findByText(texto)).toBeInTheDocument()
  })
})

// Relógio fixo em 14/11/2026 12:00 de Brasília (hojeLocal mockado no mesmo dia).
const usarRelogioFixo = () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(Date.parse('2026-11-14T12:00:00-03:00'))
  })
  afterEach(() => vi.useRealTimers())
}
const canceladaComMotivo = (extra) => ({
  ...mensalAtiva, status: 'CANCELADA', cancelavel: false, proximaCobrancaEm: null, reembolsoDisponivelAte: null, ...extra,
})
const corDoChip = (chip) => [...chip.classList].filter((c) => /^MuiChip-color/.test(c))

describe('regressão: selo de falta de pagamento comparava INADIMPLENCIA, o contrato envia FALTA_DE_PAGAMENTO (F-118)', () => {
  usarRelogioFixo()
  const vigente = '2026-12-10T23:59:59-03:00'
  const anoSeguinte = '2027-01-05T10:00:00-03:00'
  const vencido = '2026-11-13T10:00:00-03:00'

  it.each([
    ['FALTA_DE_PAGAMENTO, acesso vigente no mesmo ano', { motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: vigente }, 'Cancelada por falta de pagamento — acesso até 10/12', 'Error'],
    ['FALTA_DE_PAGAMENTO, acesso vigente no ano seguinte', { motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: anoSeguinte }, 'Cancelada por falta de pagamento — acesso até 05/01/2027', 'Error'],
    ['FALTA_DE_PAGAMENTO, acesso vencido', { motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: vencido }, 'Cancelada por falta de pagamento', 'Error'],
    ['FALTA_DE_PAGAMENTO, sem acessoAte', { motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: null }, 'Cancelada por falta de pagamento', 'Error'],
    ['FALTA_DE_PAGAMENTO com reembolso em andamento', { motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: vigente, reembolsoEmProcessamento: true }, 'Cancelada — reembolso em andamento', 'Warning'],
    ['PEDIDO_DO_USUARIO, acesso vigente', { motivoCancelamento: 'PEDIDO_DO_USUARIO', acessoAte: vigente }, 'Cancelada — acesso até 10/12', 'Warning'],
    ['PEDIDO_DO_USUARIO, acesso vencido', { motivoCancelamento: 'PEDIDO_DO_USUARIO', acessoAte: vencido }, 'Cancelada', 'Default'],
    ['REEMBOLSO, acesso vigente', { motivoCancelamento: 'REEMBOLSO', acessoAte: vigente }, 'Cancelada — acesso até 10/12', 'Warning'],
    ['REEMBOLSO em andamento', { motivoCancelamento: 'REEMBOLSO', acessoAte: vencido, reembolsoEmProcessamento: true }, 'Cancelada — reembolso em andamento', 'Warning'],
    ['null, acesso vigente', { motivoCancelamento: null, acessoAte: vigente }, 'Cancelada — acesso até 10/12', 'Warning'],
    ['null, acesso vencido', { motivoCancelamento: null, acessoAte: vencido }, 'Cancelada', 'Default'],
    ['valor desconhecido INADIMPLENCIA, acesso vigente', { motivoCancelamento: 'INADIMPLENCIA', acessoAte: vigente }, 'Cancelada — acesso até 10/12', 'Warning'],
    ['valor desconhecido INADIMPLENCIA, acesso vencido', { motivoCancelamento: 'INADIMPLENCIA', acessoAte: vencido }, 'Cancelada', 'Default'],
    ['valor desconhecido XYZ, acesso vencido', { motivoCancelamento: 'XYZ', acessoAte: vencido }, 'Cancelada', 'Default'],
  ])('%s', async (_, extra, texto, cor) => {
    assinaturaService.status.mockResolvedValue(canceladaComMotivo(extra))
    renderStatus()
    const chip = (await screen.findByText(texto)).closest('.MuiChip-root')
    expect(chip.textContent).toBe(texto)
    expect(corDoChip(chip)).toEqual([`MuiChip-color${cor}`])
  })

  it('REEMBOLSADA por falta de pagamento segue "Reembolsada"', async () => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status: 'REEMBOLSADA', motivoCancelamento: 'FALTA_DE_PAGAMENTO' })
    renderStatus()
    expect((await screen.findByText('Reembolsada')).closest('.MuiChip-root').textContent).toBe('Reembolsada')
    expect(screen.queryByText(/falta de pagamento/)).not.toBeInTheDocument()
  })

  // jsdom não tem layout: confere os estilos que dão 24px com uma linha (18 + 2 + 2 + borda 2)
  // e a raiz com height auto + minHeight 24, para o chip crescer com duas linhas em vez de vazar.
  it('o rótulo do chip permite quebra de linha (white-space normal) e confere as parcelas da altura', async () => {
    assinaturaService.status.mockResolvedValue(
      canceladaComMotivo({ motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: vigente }),
    )
    renderStatus()
    const rotulo = await screen.findByText('Cancelada por falta de pagamento — acesso até 10/12')
    expect(rotulo).toHaveClass('MuiChip-label')
    const estilo = getComputedStyle(rotulo)
    expect(estilo.whiteSpace).toBe('normal')
    expect(estilo.lineHeight).toBe('18px')
    expect(estilo.paddingTop).toBe('2px')
    expect(estilo.paddingBottom).toBe('2px')
    const raiz = getComputedStyle(rotulo.closest('.MuiChip-root'))
    expect(raiz.height).toBe('auto')
    expect(raiz.minHeight).toBe('24px')
  })

  // Os três casos são comparados entre si; o valor é ancorado no caso sem o campo (backend atual).
  it.each([
    ['vigente', vigente, 'Cancelada — acesso até 10/12', 'Warning'],
    ['vencido', vencido, 'Cancelada', 'Default'],
  ])('motivo ausente, nulo e desconhecido renderizam igual (acesso %s)', async (_, acessoAte, texto, cor) => {
    const html = async (extra) => {
      assinaturaService.status.mockResolvedValue(canceladaComMotivo({ acessoAte, ...extra }))
      const { container, unmount } = renderStatus()
      const chip = (await screen.findByText(texto)).closest('.MuiChip-root')
      const saida = { markup: container.innerHTML, chipTexto: chip.textContent, chipCor: corDoChip(chip) }
      unmount()
      return saida
    }
    const semCampo = await html({})
    expect(semCampo.markup).toContain(`>${texto}<`)
    expect(semCampo.chipTexto).toBe(texto)
    expect(semCampo.chipCor).toEqual([`MuiChip-color${cor}`])
    expect((await html({ motivoCancelamento: null })).markup).toBe(semCampo.markup)
    expect((await html({ motivoCancelamento: 'INADIMPLENCIA' })).markup).toBe(semCampo.markup)
  })
})

describe.each(['light', 'dark'])('regressão: texto do chip com contraste < 4,5:1 (F-118) — tema %s', (mode) => {
  usarRelogioFixo()
  const temaDoModo = createAppTheme(mode)
  const papel = temaDoModo.palette.background.paper

  it.each([
    ['PENDENTE', { status: 'PENDENTE', acessoAte: null }, 'Aguardando pagamento'],
    ['ATIVA', {}, 'Ativa'],
    ['EM_ATRASO', { status: 'EM_ATRASO' }, 'Pagamento em atraso'],
    ['CANCELADA com acesso vigente', canceladaComMotivo({ acessoAte: '2026-12-10T23:59:59-03:00' }), 'Cancelada — acesso até 10/12'],
    ['CANCELADA com reembolso em andamento', canceladaComMotivo({ reembolsoEmProcessamento: true }), 'Cancelada — reembolso em andamento'],
    ['CANCELADA por falta de pagamento com acesso', canceladaComMotivo({ motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: '2026-12-10T23:59:59-03:00' }), 'Cancelada por falta de pagamento — acesso até 10/12'],
    ['CANCELADA por falta de pagamento sem acesso', canceladaComMotivo({ motivoCancelamento: 'FALTA_DE_PAGAMENTO', acessoAte: null }), 'Cancelada por falta de pagamento'],
    ['CANCELADA sem acesso', canceladaComMotivo({ acessoAte: null }), 'Cancelada'],
    ['EXPIRADA', { status: 'EXPIRADA', acessoAte: null }, 'Expirada'],
    ['REEMBOLSADA', { status: 'REEMBOLSADA' }, 'Reembolsada'],
  ])('%s: texto >= 4,5:1 sobre o papel', async (_, extra, texto) => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, ...extra })
    render(
      <ThemeProvider theme={temaDoModo}>
        <MemoryRouter><AssinaturaStatus /></MemoryRouter>
      </ThemeProvider>,
    )
    const chip = (await screen.findByText(texto)).closest('.MuiChip-root')
    // O tema usa CSS variables: a cor computada é `var(--fa-palette-<caminho>)`, resolvida aqui
    // contra a paleta do modo em teste.
    const variavel = /^var\(--fa-palette-([^)]+)\)$/.exec(getComputedStyle(chip).color)
    expect(variavel).not.toBeNull()
    const cor = variavel[1].split('-').reduce((no, chave) => no?.[chave], temaDoModo.palette)
    expect(cor).toMatch(/^#[0-9A-F]{6}$/i)
    // A variável referenciada pelo chip precisa ser emitida no documento com o valor do token.
    const emitido = getComputedStyle(document.documentElement).getPropertyValue(`--fa-palette-${variavel[1]}`)
    expect(emitido.trim()).toBe(cor)
    expect(ratio(cor, papel)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('regressão: parágrafo de arrependimento fora do prazo', () => {
  // hojeLocal mockado em 14/11/2026: 17/11 está no prazo, 13/11 já venceu.
  const NO_PRAZO = '2026-11-17'
  const VENCIDO = '2026-11-13'
  const TEXTO = 'Direito de arrependimento: em até 7 dias da contratação você pode cancelar e receber o valor de volta (Código de Defesa do Consumidor, art. 49). Nesse caso o acesso Premium termina na hora.'

  const abrir = async (status, reembolsoDisponivelAte) => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status, reembolsoDisponivelAte })
    renderStatus()
    expect(await screen.findByText('Premium mensal')).toBeInTheDocument()
  }

  it.each([
    ['PENDENTE', null],
    ['ATIVA', NO_PRAZO],
    ['ATIVA', '2026-11-14'], // no próprio dia do prazo
    ['EM_ATRASO', NO_PRAZO],
    ['CANCELADA', NO_PRAZO],
  ])('%s com prazo %s: mostra', async (status, prazo) => {
    await abrir(status, prazo)
    expect(screen.getByText(/Direito de arrependimento/)).toBeInTheDocument()
  })

  it.each([
    ['ATIVA', VENCIDO],
    ['ATIVA', null],
    ['EXPIRADA', NO_PRAZO],
    ['REEMBOLSADA', NO_PRAZO],
  ])('%s com prazo %s: não mostra', async (status, prazo) => {
    await abrir(status, prazo)
    expect(screen.queryByText(/Direito de arrependimento/)).toBeNull()
  })

  describe('prazo com fuso: decide pelo instante, não pelo dia', () => {
    const prazo = '2026-11-17T10:15:30-03:00'
    const limite = Date.parse(prazo)
    afterEach(() => vi.useRealTimers())

    it.each([
      ['1 ms antes', 1, limite - 1],
      ['no instante', 0, limite],
      ['1 ms depois', 0, limite + 1],
    ])('%s do prazo: %i parágrafo', async (_, paragrafos, agora) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(agora)
      await abrir('ATIVA', prazo)
      expect(screen.queryAllByText(/Direito de arrependimento/)).toHaveLength(paragrafos)
    })
  })

  it('o texto legal não muda', async () => {
    await abrir('ATIVA', NO_PRAZO)
    expect(screen.getByText(/Direito de arrependimento/).textContent).toBe(TEXTO)
  })
})

describe.each(['light', 'dark'])('regressão: botão de cancelamento com contraste < 4,5:1 (F-119) — tema %s', (mode) => {
  const temaDoModo = createAppTheme(mode)

  // A cor computada é `var(--...)` (variante do MUI ou token do tema): segue até o valor final.
  const corDe = (el, propriedade) => {
    let valor = getComputedStyle(el)[propriedade]
    let variavel
    while ((variavel = /^var\((--[\w-]+)\)$/.exec(valor))) {
      valor = (getComputedStyle(el).getPropertyValue(variavel[1])
        || getComputedStyle(document.documentElement).getPropertyValue(variavel[1])).trim()
    }
    return valor
  }

  const renderNoModo = async (status, rotulo) => {
    assinaturaService.status.mockResolvedValue({ ...mensalAtiva, status })
    render(
      <ThemeProvider theme={temaDoModo}>
        <MemoryRouter><AssinaturaStatus onSuccess={vi.fn()} /></MemoryRouter>
      </ThemeProvider>,
    )
    return screen.findByRole('button', { name: rotulo })
  }

  it.each([
    ['ATIVA', 'Cancelar assinatura'],
    ['PENDENTE', 'Desistir do pagamento pendente'],
    ['CANCELADA', 'Pedir reembolso'],
  ])('%s: "%s"', async (status, rotulo) => {
    const botao = await renderNoModo(status, rotulo)
    // Fundo real: o SecaoCard "Assinatura" em Configuracoes.jsx:452.
    // O card (SecaoCard) pinta surfaces.surface, o mesmo valor de background.paper.
    const fundo = temaDoModo.palette.surfaces.surface
    expect(fundo).toBe(temaDoModo.palette.background.paper)
    const texto = corDe(botao, 'color')
    expect(ratio(texto, fundo)).toBeGreaterThanOrEqual(4.5)
    expect(corDe(botao, 'borderTopColor')).toBe(texto)
  })
})
