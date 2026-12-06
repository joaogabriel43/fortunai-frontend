import React from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ThemeProvider } from '@mui/material/styles'
import theme from '../../theme'
import PlanoPage from '../PlanoPage'
import usePlano from '../../hooks/usePlano'
import usePagamentosHabilitados from '../../hooks/usePagamentosHabilitados'
import { assinaturaService } from '../../services/assinaturaService'
import api from '../../services/api'

// Modal stubado: o teste guarda as props para disparar um onAceitar "velho" (de um
// POST que terminou depois de o usuário fechar), coisa que o modal real já não deixa.
const stub = vi.hoisted(() => ({ props: null }))
vi.mock('../../components/ConsentimentoModal', () => ({
  default: (props) => {
    if (!props.open) return null
    stub.props = props
    return <div data-testid="modal-stub" />
  },
}))
vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../../hooks/usePlano', () => ({ default: vi.fn() }))
vi.mock('../../hooks/usePagamentosHabilitados', () => ({ default: vi.fn() }))
vi.mock('../../services/assinaturaService', async (importOriginal) => {
  const real = await importOriginal()
  return { ...real, assinaturaService: { iniciar: vi.fn(), status: vi.fn(), cancelar: vi.fn(), ofertas: vi.fn() } }
})

const URL_MP = 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc'
const ANUAL = /^Assinar anual R\$\s199,00 \(Pix ou cartão\)$/

let locationOriginal
let assign

beforeEach(() => {
  // reset, não clear: drena a fila dos `...Once` (o 409 abaixo) e as implementações; os padrões
  // são todos refeitos aqui.
  vi.resetAllMocks()
  stub.props = null
  usePlano.mockReturnValue({ plano: 'FREE', isPremium: false, isLimitado: vi.fn(() => false), getUso: vi.fn(), loading: false })
  usePagamentosHabilitados.mockReturnValue(true)
  assinaturaService.ofertas.mockResolvedValue({
    pagamentosHabilitados: true,
    ofertas: [{ ciclo: 'MENSAL', valor: 19.9 }, { ciclo: 'ANUAL', valor: 199 }],
  })
  assinaturaService.iniciar
    .mockRejectedValueOnce(Object.assign(new Error('http'), { response: { status: 409, data: { erro: 'TERMOS_PENDENTES' } } }))
    .mockResolvedValue({ assinaturaId: 1, checkoutUrl: URL_MP })
  api.get.mockResolvedValue({ data: { consentido: false, versaoTermos: '2.0', versaoPrivacidade: '2.1' } })
  assign = vi.fn()
  locationOriginal = window.location
  Object.defineProperty(window, 'location', { configurable: true, value: { ...locationOriginal, assign } })
})

afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
})

const abrirModal = async () => {
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter initialEntries={['/plano']}><PlanoPage /></MemoryRouter>
    </ThemeProvider>,
  )
  const botao = await screen.findByRole('button', { name: ANUAL })
  await waitFor(() => expect(botao).toBeEnabled())
  await userEvent.click(botao)
  await screen.findByTestId('modal-stub')
  return stub.props
}

describe('regressão: aceite que chega depois de o modal ser fechado seguia para o Mercado Pago', () => {
  it('onAceitar disparado depois do onFechar não refaz o checkout', async () => {
    const { onAceitar, onFechar } = await abrirModal()
    expect(stub.props.versaoTermos).toBe('2.0')

    act(() => onFechar())
    await waitFor(() => expect(screen.queryByTestId('modal-stub')).not.toBeInTheDocument())
    await act(async () => { onAceitar() })

    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(1)
    expect(assign).toHaveBeenCalledTimes(0)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: ANUAL })).toBeEnabled()
  })

  it('onVersaoInvalida disparado depois do onFechar não relê a versão nem reabre o modal', async () => {
    const { onVersaoInvalida, onFechar } = await abrirModal()

    act(() => onFechar())
    await waitFor(() => expect(screen.queryByTestId('modal-stub')).not.toBeInTheDocument())
    await act(async () => { await onVersaoInvalida?.() })

    expect(api.get).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('modal-stub')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sem fechar, o onAceitar refaz o checkout uma vez', async () => {
    const { onAceitar } = await abrirModal()

    await act(async () => { onAceitar() })

    await waitFor(() => expect(assign).toHaveBeenCalledWith(URL_MP))
    expect(assinaturaService.iniciar).toHaveBeenCalledTimes(2)
    expect(assinaturaService.iniciar).toHaveBeenNthCalledWith(2, 'ANUAL')
  })
})
