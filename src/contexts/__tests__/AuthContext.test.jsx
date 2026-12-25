import React from 'react'
import { render, screen, waitFor, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const navegar = vi.hoisted(() => vi.fn())

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigate: () => navegar,
}))

vi.mock('../../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(() => Promise.resolve({})),
    defaults: { headers: { common: {} } },
  },
}))

// `logout` é o real (espiado): a regressão F-110 confere que o authToken sai do storage
// de verdade, não que um mock foi chamado.
vi.mock('../../services/authService', async (importOriginal) => {
  const real = await importOriginal()
  return {
    login: vi.fn(),
    logout: vi.fn(real.logout),
    getToken: () => localStorage.getItem('authToken'),
  }
})

import api from '../../services/api'
import { logout as authLogout } from '../../services/authService'
import { AuthProvider, useAuth } from '../AuthContext'

/**
 * L-5 (auditoria 2026-09-12): `isAuthenticated` era `!!token` — bastava existir QUALQUER string em
 * `localStorage.authToken` (inclusive um JWT vencido há dias, sem refresh token para renová-lo)
 * para as rotas protegidas renderizarem como sessão ativa.
 */
const base64Url = (obj) =>
  btoa(JSON.stringify(obj)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')

const jwtComExp = (expSegundos) =>
  `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub: 'l5@test.com', exp: expSegundos })}.assinatura`

const agoraSegundos = () => Math.floor(Date.now() / 1000)

const Consumidor = () => {
  const { isAuthenticated, loading } = useAuth()
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="autenticado">{String(isAuthenticated)}</span>
    </div>
  )
}

const renderizar = () =>
  render(
    <MemoryRouter>
      <AuthProvider>
        <Consumidor />
      </AuthProvider>
    </MemoryRouter>,
  )

const aguardarCarregamento = () =>
  waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'))

describe('AuthContext — isAuthenticated considera a expiração do JWT (L-5)', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    api.get.mockResolvedValue({ data: { email: 'l5@test.com', questionarioRespondido: true } })
  })

  it('L-5 (RED): token expirado SEM refresh token → não autenticado, token removido e /auth/me não é chamado', async () => {
    localStorage.setItem('authToken', jwtComExp(agoraSegundos() - 3600))

    renderizar()
    await aguardarCarregamento()

    expect(screen.getByTestId('autenticado').textContent).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
    expect(api.get).not.toHaveBeenCalled()
  })

  it('L-5 (RED): token malformado (payload não decodificável) SEM refresh token → não autenticado', async () => {
    localStorage.setItem('authToken', 'nao-e-um-jwt')

    renderizar()
    await aguardarCarregamento()

    expect(screen.getByTestId('autenticado').textContent).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
  })

  it('regressão: token expirado COM refresh token → continua autenticado (o interceptor do api.js renova no 401)', async () => {
    localStorage.setItem('authToken', jwtComExp(agoraSegundos() - 3600))
    localStorage.setItem('refreshToken', 'refresh-valido')

    renderizar()
    await aguardarCarregamento()

    expect(screen.getByTestId('autenticado').textContent).toBe('true')
    expect(api.get).toHaveBeenCalledWith('/auth/me')
  })

  it('regressão: token dentro da validade → autenticado', async () => {
    localStorage.setItem('authToken', jwtComExp(agoraSegundos() + 1800))

    renderizar()
    await aguardarCarregamento()

    expect(screen.getByTestId('autenticado').textContent).toBe('true')
    expect(api.get).toHaveBeenCalledWith('/auth/me')
  })

  it('regressão: sem token → não autenticado, sem chamada ao backend', async () => {
    renderizar()
    await aguardarCarregamento()

    expect(screen.getByTestId('autenticado').textContent).toBe('false')
    expect(api.get).not.toHaveBeenCalled()
  })
})

/**
 * F-110 (L-5): `isAuthenticated` só era reavaliado em render. Um access token que vencia com a
 * tela parada (sem refresh token) mantinha a sessão "ativa" até alguém causar um re-render.
 */
describe('regressão: sessão que expira com a tela parada não desloga', () => {
  const T0 = Date.parse('2026-12-22T12:00:00.000Z')
  const T0_SEGUNDOS = T0 / 1000
  const avancar = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
  const autenticado = () => screen.getByTestId('autenticado').textContent

  const renderizarComToken = async (jwt) => {
    localStorage.setItem('authToken', jwt)
    const resultado = renderizar()
    await avancar(0) // resolve o /auth/me do carregamento
    expect(screen.getByTestId('loading').textContent).toBe('false')
    return resultado
  }

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    api.get.mockResolvedValue({ data: { email: 'l5@test.com', questionarioRespondido: true } })
  })

  afterEach(() => {
    vi.useRealTimers()
    delete document.visibilityState
  })

  it('sem refresh token: autenticado aos 59 s; ao passar do exp (60 s) desloga, remove o authToken e navega para /login', async () => {
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + 60))

    await avancar(59_000)
    expect(autenticado()).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)

    await avancar(2_000)
    expect(autenticado()).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
    expect(authLogout).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('com refresh token: passa do exp e continua autenticado, sem logout nem navegação (o interceptor renova no próximo request)', async () => {
    localStorage.setItem('refreshToken', 'refresh-valido')
    const jwt = jwtComExp(T0_SEGUNDOS + 60)
    await renderizarComToken(jwt)

    await avancar(120_000)

    expect(autenticado()).toBe('true')
    expect(localStorage.getItem('authToken')).toBe(jwt)
    expect(authLogout).toHaveBeenCalledTimes(0)
    expect(navegar).toHaveBeenCalledTimes(0)
  })

  it('token rotacionado no storage antes do exp: não desloga no exp antigo e desloga no exp novo', async () => {
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + 60))

    await avancar(30_000)
    // o interceptor do api.js gravou um par novo (aqui, sem refresh token para sobrar)
    localStorage.setItem('authToken', jwtComExp(T0_SEGUNDOS + 150))

    await avancar(31_000) // t = 61 s: passou do exp antigo
    expect(autenticado()).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)

    await avancar(88_000) // t = 149 s
    expect(autenticado()).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)

    await avancar(2_000) // t = 151 s: passou do exp novo
    expect(autenticado()).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('unmount antes do exp: nenhuma ação depois (sem disparo fantasma)', async () => {
    const jwt = jwtComExp(T0_SEGUNDOS + 60)
    const { unmount } = await renderizarComToken(jwt)

    await avancar(30_000)
    unmount()
    await avancar(120_000)

    expect(authLogout).toHaveBeenCalledTimes(0)
    expect(navegar).toHaveBeenCalledTimes(0)
    expect(localStorage.getItem('authToken')).toBe(jwt)
  })

  it('exp a 30 dias (acima de 2^31−1 ms): não dispara na hora e desloga no exp', async () => {
    const TRINTA_DIAS_MS = 30 * 24 * 60 * 60 * 1000
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + TRINTA_DIAS_MS / 1000))

    await avancar(1_000)
    expect(autenticado()).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)

    await avancar(TRINTA_DIAS_MS - 2_000) // 1 s antes do exp
    expect(autenticado()).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)

    await avancar(2_000)
    expect(autenticado()).toBe('false')
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('visibilitychange para visible depois do exp (timer atrasado pelo sono do PC) reavalia e desloga uma vez só', async () => {
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + 60))

    // O PC dormiu: o relógio andou, mas o timer ainda não disparou.
    vi.setSystemTime(T0 + 120_000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(autenticado()).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')

    await avancar(120_000) // o timer antigo não pode deslogar de novo
    expect(authLogout).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledTimes(1)
  })

  it('relógio volta 5 s depois do agendamento (NTP): o timer dispara antes do exp de parede, reagenda e desloga no exp', async () => {
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + 60))

    // Mexe só no Date.now: o timer (monotônico) continua marcado para 60 s depois do render.
    vi.setSystemTime(T0 - 5_000)

    await avancar(61_000) // timer disparou com Date.now = T0 + 55 s: token ainda válido
    expect(autenticado()).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)

    await avancar(10_000) // Date.now = T0 + 66 s: passou do exp
    expect(autenticado()).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('focus na janela depois do exp (PC acordou com a aba visível, sem visibilitychange) reavalia e desloga', async () => {
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + 60))

    vi.setSystemTime(T0 + 120_000)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })

    expect(autenticado()).toBe('false')
    expect(localStorage.getItem('authToken')).toBeNull()
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('visibilitychange e focus juntos ao acordar, antes do re-render: logout uma vez só', async () => {
    await renderizarComToken(jwtComExp(T0_SEGUNDOS + 60))

    vi.setSystemTime(T0 + 120_000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })

    expect(autenticado()).toBe('false')
    expect(authLogout).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledTimes(1)
  })
})

/**
 * F-115: a releitura do storage (evento `storage` de outra aba, `visibilitychange`, `focus`)
 * adotava em silêncio um token de OUTRO usuário (outro `sub`). A tela seguia com os dados do
 * usuário A em memória enquanto as requisições saíam como B. `sub` diferente = recarregar a página.
 */
describe('regressão: token de outro usuário adotado em silêncio', () => {
  const locationOriginal = window.location
  let reload

  const jwtDe = (sub, exp = agoraSegundos() + 3600) =>
    `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub, exp })}.assinatura`

  const ConsumidorUsuario = () => {
    const { user, token, isAuthenticated, loading } = useAuth()
    return (
      <div>
        <span data-testid="loading">{String(loading)}</span>
        <span data-testid="autenticado">{String(isAuthenticated)}</span>
        <span data-testid="usuario">{user?.email ?? 'nenhum'}</span>
        <span data-testid="token">{token ?? 'nenhum'}</span>
      </div>
    )
  }

  const renderizarComUsuarioA = async () => {
    localStorage.setItem('authToken', jwtDe('a@test.com'))
    render(
      <MemoryRouter>
        <AuthProvider>
          <ConsumidorUsuario />
        </AuthProvider>
      </MemoryRouter>,
    )
    await aguardarCarregamento()
    expect(screen.getByTestId('usuario').textContent).toBe('a@test.com')
  }

  // Outra aba grava o token e o navegador avisa esta com um evento `storage`.
  const outraAbaGrava = (valor) =>
    act(async () => {
      if (valor === null) localStorage.removeItem('authToken')
      else localStorage.setItem('authToken', valor)
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'authToken', newValue: valor, storageArea: localStorage }),
      )
    })

  const focar = () =>
    act(async () => {
      window.dispatchEvent(new Event('focus'))
    })

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    reload = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...locationOriginal, reload },
    })
    api.get.mockResolvedValue({ data: { email: 'a@test.com', questionarioRespondido: true } })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
  })

  it('evento storage com token de outro sub: recarrega uma vez e não troca o usuário em memória', async () => {
    await renderizarComUsuarioA()

    await outraAbaGrava(jwtDe('b@test.com'))

    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('usuario').textContent).toBe('a@test.com')
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledTimes(0)
  })

  it('focus com token de outro sub no storage: recarrega uma vez e não troca o usuário em memória', async () => {
    await renderizarComUsuarioA()

    localStorage.setItem('authToken', jwtDe('b@test.com'))
    await focar()

    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('usuario').textContent).toBe('a@test.com')
    expect(api.get).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledTimes(0)
  })

  it('storage e focus juntos com token de outro sub: recarrega uma vez só', async () => {
    await renderizarComUsuarioA()

    await outraAbaGrava(jwtDe('b@test.com'))
    await focar()

    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('/auth/me do carregamento volta depois de outra aba gravar token de outro sub: recarrega e não adota o usuário', async () => {
    let responderMe
    api.get.mockReturnValueOnce(new Promise((resolve) => { responderMe = resolve }))
    localStorage.setItem('authToken', jwtDe('a@test.com'))
    render(
      <MemoryRouter>
        <AuthProvider>
          <ConsumidorUsuario />
        </AuthProvider>
      </MemoryRouter>,
    )

    // A outra aba grava o token de B e o evento storage chega ANTES da volta do /auth/me.
    await outraAbaGrava(jwtDe('b@test.com'))
    await act(async () => {
      responderMe({ data: { email: 'a@test.com', questionarioRespondido: true } })
    })

    // reload() não descarrega a página na hora: os dois caminhos não podem recarregar cada um.
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('usuario').textContent).toBe('nenhum')
    // Recarregando, o loading fica de pé: o ProtectedRoute não monta o Layout com user nulo.
    expect(screen.getByTestId('loading').textContent).toBe('true')
  })

  it('/auth/me volta com outro sub no storage e o evento storage só chega depois: o /auth/me detecta, recarrega uma vez e segura o loading', async () => {
    let responderMe
    api.get.mockReturnValueOnce(new Promise((resolve) => { responderMe = resolve }))
    localStorage.setItem('authToken', jwtDe('a@test.com'))
    render(
      <MemoryRouter>
        <AuthProvider>
          <ConsumidorUsuario />
        </AuthProvider>
      </MemoryRouter>,
    )

    // Grava direto, sem evento: o listener de storage ainda não vê nada.
    const tokenDeB = jwtDe('b@test.com')
    localStorage.setItem('authToken', tokenDeB)
    await act(async () => {
      responderMe({ data: { email: 'a@test.com', questionarioRespondido: true } })
    })

    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('loading').textContent).toBe('true')

    // O evento storage chega atrasado: não recarrega de novo.
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'authToken', newValue: tokenDeB, storageArea: localStorage }),
      )
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('/auth/me falha depois de recarregar: não apaga o token que a outra aba acabou de gravar', async () => {
    let falharMe
    api.get.mockReturnValueOnce(new Promise((_, reject) => { falharMe = reject }))
    localStorage.setItem('authToken', jwtDe('a@test.com'))
    render(
      <MemoryRouter>
        <AuthProvider>
          <ConsumidorUsuario />
        </AuthProvider>
      </MemoryRouter>,
    )

    const tokenDeB = jwtDe('b@test.com')
    await outraAbaGrava(tokenDeB)
    expect(reload).toHaveBeenCalledTimes(1)
    await act(async () => {
      falharMe(new Error('rede'))
    })

    expect(localStorage.getItem('authToken')).toBe(tokenDeB)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('loading').textContent).toBe('true')
  })

  it('/auth/me falha ANTES do evento storage com outro sub: não apaga o token de B e recarrega uma vez', async () => {
    let falharMe
    api.get.mockReturnValueOnce(new Promise((_, reject) => { falharMe = reject }))
    localStorage.setItem('authToken', jwtDe('a@test.com'))
    render(
      <MemoryRouter>
        <AuthProvider>
          <ConsumidorUsuario />
        </AuthProvider>
      </MemoryRouter>,
    )

    // A outra aba grava B, mas o evento storage só chega depois da falha do /auth/me.
    const tokenDeB = jwtDe('b@test.com')
    localStorage.setItem('authToken', tokenDeB)
    await act(async () => {
      falharMe(new Error('rede'))
    })
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'authToken', newValue: tokenDeB, storageArea: localStorage }),
      )
    })

    expect(localStorage.getItem('authToken')).toBe(tokenDeB)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('loading').textContent).toBe('true')
  })

  it('/auth/me falha por rede com o token desta aba ainda no storage: apaga o token, não recarrega e desloga', async () => {
    let falharMe
    api.get.mockReturnValueOnce(new Promise((_, reject) => { falharMe = reject }))
    localStorage.setItem('authToken', jwtDe('a@test.com'))
    render(
      <MemoryRouter>
        <AuthProvider>
          <ConsumidorUsuario />
        </AuthProvider>
      </MemoryRouter>,
    )

    await act(async () => {
      falharMe(new Error('rede'))
    })

    expect(localStorage.getItem('authToken')).toBe(null)
    expect(reload).toHaveBeenCalledTimes(0)
    expect(screen.getByTestId('loading').textContent).toBe('false')
    expect(screen.getByTestId('autenticado').textContent).toBe('false')
  })

  it('evento storage com token do mesmo sub (refresh em outra aba): não recarrega e segue autenticado', async () => {
    await renderizarComUsuarioA()

    const novoToken = jwtDe('a@test.com') + 'x'
    await outraAbaGrava(novoToken)

    expect(reload).toHaveBeenCalledTimes(0)
    expect(screen.getByTestId('token').textContent).toBe(novoToken)
    expect(screen.getByTestId('usuario').textContent).toBe('a@test.com')
    expect(screen.getByTestId('autenticado').textContent).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)
  })

  it('focus com token do mesmo sub: não recarrega e segue autenticado', async () => {
    await renderizarComUsuarioA()

    const novoToken = jwtDe('a@test.com') + 'x'
    localStorage.setItem('authToken', novoToken)
    await focar()

    expect(reload).toHaveBeenCalledTimes(0)
    expect(screen.getByTestId('token').textContent).toBe(novoToken)
    expect(screen.getByTestId('usuario').textContent).toBe('a@test.com')
    expect(screen.getByTestId('autenticado').textContent).toBe('true')
    expect(navegar).toHaveBeenCalledTimes(0)
  })

  it('evento storage com token do mesmo sub e exp maior: adota o token e reagenda o timer no exp novo', async () => {
    vi.useFakeTimers()
    try {
      const T0 = Date.parse('2026-12-22T12:00:00.000Z')
      vi.setSystemTime(T0)
      const avancar = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
      localStorage.setItem('authToken', jwtDe('a@test.com', T0 / 1000 + 60))
      render(
        <MemoryRouter>
          <AuthProvider>
            <ConsumidorUsuario />
          </AuthProvider>
        </MemoryRouter>,
      )
      await avancar(0) // resolve o /auth/me do carregamento
      expect(screen.getByTestId('usuario').textContent).toBe('a@test.com')

      await avancar(30_000)
      const novoToken = jwtDe('a@test.com', T0 / 1000 + 150)
      await outraAbaGrava(novoToken)
      expect(screen.getByTestId('token').textContent).toBe(novoToken)

      await avancar(31_000) // t = 61 s: passou do exp antigo
      expect(screen.getByTestId('autenticado').textContent).toBe('true')
      expect(navegar).toHaveBeenCalledTimes(0)

      await avancar(90_000) // t = 151 s: passou do exp novo
      expect(screen.getByTestId('autenticado').textContent).toBe('false')
      expect(navegar).toHaveBeenCalledTimes(1)
      expect(navegar).toHaveBeenCalledWith('/login')
      expect(reload).toHaveBeenCalledTimes(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('sessionStorage.clear() em outra aba (key null, storageArea sessionStorage): não mexe na sessão', async () => {
    await renderizarComUsuarioA()
    // O authToken some do localStorage sem evento próprio; só o clear do sessionStorage avisa.
    localStorage.removeItem('authToken')

    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: sessionStorage }))
    })

    expect(reload).toHaveBeenCalledTimes(0)
    expect(navegar).toHaveBeenCalledTimes(0)
    expect(screen.getByTestId('autenticado').textContent).toBe('true')
  })

  it('focus com token removido (logout em outra aba): desloga como hoje, sem recarregar', async () => {
    await renderizarComUsuarioA()

    localStorage.removeItem('authToken')
    await focar()

    expect(reload).toHaveBeenCalledTimes(0)
    expect(screen.getByTestId('autenticado').textContent).toBe('false')
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('evento storage com token removido (logout em outra aba): desloga sem recarregar', async () => {
    await renderizarComUsuarioA()

    await outraAbaGrava(null)

    expect(reload).toHaveBeenCalledTimes(0)
    expect(screen.getByTestId('autenticado').textContent).toBe('false')
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })

  it('focus com token ilegível e sem refresh token: desloga (fail-closed), sem recarregar', async () => {
    await renderizarComUsuarioA()

    localStorage.setItem('authToken', 'nao-e-um-jwt')
    await focar()

    // Hoje o token ilegível é adotado e o timer (exp NaN) reavalia na hora e desloga.
    await waitFor(() => expect(screen.getByTestId('autenticado').textContent).toBe('false'))
    expect(reload).toHaveBeenCalledTimes(0)
    expect(navegar).toHaveBeenCalledTimes(1)
    expect(navegar).toHaveBeenCalledWith('/login')
  })
})

describe('regressão: navegação dupla depois da troca de e-mail', () => {
  const Sair = ({ opcoes }) => {
    const { logout } = useAuth()
    return <button onClick={() => logout(opcoes)}>sair</button>
  }
  const sair = async (opcoes) => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <Sair opcoes={opcoes} />
        </AuthProvider>
      </MemoryRouter>,
    )
    await act(async () => { screen.getByText('sair').click() })
    await waitFor(() => expect(navegar).toHaveBeenCalledTimes(1))
  }

  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('logout com state: uma navegação só, com replace e o state exato', async () => {
    await sair({ state: { emailAlterado: true } })

    expect(navegar).toHaveBeenCalledWith('/login', { replace: true, state: { emailAlterado: true } })
  })

  it('logout sem argumento: navega como antes', async () => {
    await sair(undefined)

    expect(navegar).toHaveBeenCalledWith('/login')
  })
})
