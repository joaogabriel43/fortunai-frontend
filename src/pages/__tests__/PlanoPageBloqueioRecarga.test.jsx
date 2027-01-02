import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'
import PlanoPage from '../PlanoPage'
import usePagamentosHabilitados from '../../hooks/usePagamentosHabilitados'
import { assinaturaService } from '../../services/assinaturaService'
import api from '../../services/api'

// Diferente de PlanoPagePagamentos.test.jsx: aqui o `usePlano` é o real, lendo `/plano/status`
// pela api simulada. É o que mostra a tela perdendo os botões quando a releitura falha.
vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../../hooks/usePagamentosHabilitados', () => ({ default: vi.fn() }))
vi.mock('../../services/assinaturaService', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, assinaturaService: { iniciar: vi.fn(), status: vi.fn(), cancelar: vi.fn(), ofertas: vi.fn() } }
})

const OFERTAS = {
  pagamentosHabilitados: true,
  ofertas: [{ ciclo: 'MENSAL', valor: 19.9 }, { ciclo: 'ANUAL', valor: 199 }],
}
const ANUAL = /^Assinar anual R\$\s199,00 \(Pix ou cartão\)$/
// Texto do backend (AssinaturaCheckoutService, fortunai#137), com o acréscimo do Pix da anual.
const MSG_EM_ANALISE = 'Já existe um pagamento em aberto para esta assinatura. '
  + 'Conclua esse pagamento ou aguarde a confirmação dele antes de tentar de novo. '
  + 'Se for um Pix, ele vence em até 24 horas depois que o pagamento foi iniciado.'
const emAnalise = () => Object.assign(new Error('http'), {
  response: {
    status: 409,
    data: { status: 409, erro: 'CHECKOUT_EM_ANDAMENTO', codigo: 'CHECKOUT_EM_ANDAMENTO', mensagem: MSG_EM_ANALISE },
    headers: { 'retry-after': '3' },
  },
})

beforeEach(() => {
  vi.resetAllMocks()
  usePagamentosHabilitados.mockReturnValue(true)
  assinaturaService.ofertas.mockResolvedValue(OFERTAS)
})

const chamadasDoStatus = () => api.get.mock.calls.filter(([url]) => url === '/plano/status').length

describe('regressão: releitura do plano falhando apagava a mensagem do 409 do checkout', () => {
  it('a mensagem do backend continua na tela junto do aviso de plano não confirmado', async () => {
    api.get
      .mockResolvedValueOnce({ data: { plano: 'FREE', isPremium: false, usos: {} } })
      .mockRejectedValueOnce(Object.assign(new Error('http'), { response: { status: 503 } }))
    assinaturaService.iniciar.mockRejectedValue(emAnalise())
    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={['/plano']}><PlanoPage /></MemoryRouter>
      </ThemeProvider>,
    )
    const botao = await screen.findByRole('button', { name: ANUAL })
    await waitFor(() => expect(botao).toBeEnabled())
    await userEvent.click(botao)

    expect(await screen.findByText('Não foi possível confirmar seu plano agora.')).toBeInTheDocument()
    expect(screen.getByText(MSG_EM_ANALISE)).toBeInTheDocument()
    // Sem saber o plano, a tela não oferece o checkout (gate do `erroPlano`).
    expect(screen.queryByRole('button', { name: ANUAL })).not.toBeInTheDocument()
    expect(chamadasDoStatus()).toBe(2)
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
  })
})
