import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../api', () => ({
  default: { post: vi.fn() },
}))

import api from '../api'
import { redefinirSenha } from '../authService'

// O backend revoga todas as sessões ao redefinir a senha: o que sobrar no
// localStorage deste navegador é sessão morta.
describe('regressão: redefinirSenha encerra a sessão local no 204', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    localStorage.setItem('authToken', 'token-antigo')
    localStorage.setItem('refreshToken', 'refresh-antigo')
    localStorage.setItem('outraChave', 'fica')
  })

  it('204 → remove authToken e refreshToken e mantém o resto', async () => {
    api.post.mockResolvedValue({ status: 204 })

    await redefinirSenha('tok', 'novaSenha1')

    expect(api.post).toHaveBeenCalledWith('/auth/senha/redefinir', { token: 'tok', novaSenha: 'novaSenha1' })
    expect(localStorage.getItem('authToken')).toBe(null)
    expect(localStorage.getItem('refreshToken')).toBe(null)
    expect(localStorage.getItem('outraChave')).toBe('fica')
  })

  it('falha → a sessão local fica como estava (nada foi revogado)', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 400, data: { codigo: 'TOKEN_INVALIDO' } } }))

    await expect(redefinirSenha('tok', 'novaSenha1')).rejects.toThrow('x')

    expect(localStorage.getItem('authToken')).toBe('token-antigo')
    expect(localStorage.getItem('refreshToken')).toBe('refresh-antigo')
  })
})
