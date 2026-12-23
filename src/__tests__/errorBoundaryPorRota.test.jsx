import React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { ColorModeProvider } from '../contexts/ColorModeContext'
import { CHAVE_RELOAD_CHUNK } from '../utils/lazyComRetry'

vi.mock('../contexts/AuthContext', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => ({ user: null, isAuthenticated: true, loading: false, logout: vi.fn() }),
}))
vi.mock('../hooks/usePlano', () => ({ default: () => ({ isPremium: false }) }))
vi.mock('../components/plano/PlanoBadge', () => ({ default: () => null }))
vi.mock('../components/notificacoes/NotificacoesBadge', () => ({ default: () => null }))
vi.mock('../components/onboarding/TutorialOnboarding', () => ({ default: () => null }))
vi.mock('../components/consent/CookieConsentBanner', () => ({ default: () => null }))
vi.mock('../components/pwa/PWAInstallBanner', () => ({ default: () => null }))
vi.mock('../components/pwa/OfflinePage', () => ({ default: () => null }))

vi.mock('../pages/Dashboard', () => ({
  default: () => {
    throw new Error('falha de render')
  },
}))
vi.mock('../pages/Metas', () => ({ default: () => <h1>Tela de Metas</h1> }))
// Chunk que sumiu no deploy (F-108): o import dinâmico da tela falha.
vi.mock('../pages/Chat', () => ({
  get default() {
    throw new TypeError('Failed to fetch dynamically imported module: /assets/Chat-abc.js')
  },
}))

const abrir = (rota) => {
  window.history.pushState({}, '', rota)
  return render(
    <ColorModeProvider>
      <App />
    </ColorModeProvider>,
  )
}

// A sidebar permanente (desktop) é a única montada com o drawer mobile fechado.
const menu = () => within(screen.getAllByTestId('sidebar').at(-1))

describe('regressão: erro numa tela derruba o menu (F-113)', () => {
  const locationOriginal = window.location

  beforeEach(() => {
    sessionStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('o fallback aparece na área de conteúdo e o menu continua na tela', async () => {
    abrir('/dashboard')

    const conteudo = within(await screen.findByRole('main'))
    expect(conteudo.getByText('Algo deu errado')).toBeInTheDocument()
    expect(conteudo.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    expect(menu().getByText('Metas').closest('a')).toHaveAttribute('href', '/metas')
  })

  it('navegar pelo menu para outra rota limpa o erro', async () => {
    abrir('/dashboard')
    await screen.findByText('Algo deu errado')

    fireEvent.click(menu().getByText('Metas').closest('a'))

    expect(await screen.findByRole('heading', { name: 'Tela de Metas' })).toBeInTheDocument()
    expect(screen.queryByText('Algo deu errado')).not.toBeInTheDocument()
  })

  it('falha de chunk já recarregada há pouco: fallback no conteúdo e o botão recarrega', async () => {
    sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(Date.now()))
    abrir('/chat')
    const conteudo = within(await screen.findByRole('main'))
    const botao = await conteudo.findByRole('button', { name: 'Tentar novamente' })
    expect(menu().getByText('Metas').closest('a')).toHaveAttribute('href', '/metas')

    const reload = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/chat', reload },
    })
    fireEvent.click(botao)

    expect(reload).toHaveBeenCalledTimes(1)
  })
})
