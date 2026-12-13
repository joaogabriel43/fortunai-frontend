import { renderHook, waitFor } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import usePlano from '../usePlano'
import api from '../../services/api'

vi.mock('../../services/api', () => ({ default: { get: vi.fn() } }))

beforeEach(() => vi.resetAllMocks())

describe('regressão: falha de /plano/status era indistinguível do plano Gratuito', () => {
  it('falha: erro true, sem afirmar Premium', async () => {
    api.get.mockRejectedValue(new Error('rede'))
    const { result } = renderHook(() => usePlano())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.erro).toBe(true)
    expect(result.current.isPremium).toBe(false)
  })

  it('sucesso: erro false', async () => {
    api.get.mockResolvedValue({ data: { plano: 'PREMIUM', isPremium: true } })
    const { result } = renderHook(() => usePlano())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.erro).toBe(false)
    expect(result.current.isPremium).toBe(true)
    expect(api.get).toHaveBeenCalledWith('/plano/status')
  })
})
