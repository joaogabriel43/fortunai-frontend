import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../api', () => ({
  default: {
    put: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: null }),
  },
}))

import api from '../api'
import { configuracaoService } from '../configuracaoService'

describe('regressão: senha atual ao trocar e-mail e excluir conta', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('atualizarPerfil sem senha envia só nome e email', async () => {
    await configuracaoService.atualizarPerfil('Joao', 'joao@example.com')

    expect(api.put).toHaveBeenCalledWith('/usuario/perfil', {
      nome: 'Joao',
      email: 'joao@example.com',
    })
  })

  it('atualizarPerfil com senha envia senhaAtual no corpo', async () => {
    await configuracaoService.atualizarPerfil('Joao', 'novo@example.com', 'x')

    expect(api.put).toHaveBeenCalledWith('/usuario/perfil', {
      nome: 'Joao',
      email: 'novo@example.com',
      senhaAtual: 'x',
    })
  })

  it('desativarConta envia senhaAtual no corpo do DELETE /usuario/conta', async () => {
    await configuracaoService.desativarConta('x')

    expect(api.delete).toHaveBeenCalledWith('/usuario/conta', { data: { senhaAtual: 'x' } })
  })
})
