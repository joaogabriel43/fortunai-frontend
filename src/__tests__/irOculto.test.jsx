import React from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import { vi, describe, it, expect, beforeEach } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }))

vi.mock('../services/api', () => ({ default: api }))
vi.mock('../contexts/AuthContext', () => ({
  AuthProvider: ({ children }) => children,
  useAuth: () => ({ user: { id: 'user-123' }, isAuthenticated: true, loading: false, logout: vi.fn() }),
}))
vi.mock('../components/layout/UserMenu', () => ({ default: () => null }))
vi.mock('../components/layout/ThemeToggle', () => ({ default: () => null }))
vi.mock('../components/plano/PlanoBadge', () => ({ default: () => null }))
vi.mock('../components/notificacoes/NotificacoesBadge', () => ({ default: () => null }))
vi.mock('../components/onboarding/TutorialOnboarding', () => ({ default: () => null }))
vi.mock('../components/consent/CookieConsentBanner', () => ({ default: () => null }))
vi.mock('../components/pwa/PWAInstallBanner', () => ({ default: () => null }))
vi.mock('../components/pwa/OfflinePage', () => ({ default: () => null }))

const AVISO = 'A apuração de IR está em revisão'
const TEXTO_DE_IR = [/\bIR\b/, /imposto de renda/i, /\bDARF\b/i]

const ler = (arquivo) => readFileSync(resolve(cwd(), arquivo), 'utf8')
const urls = () => Object.values(api).flatMap((fn) => fn.mock.calls.map(([url]) => url))

// As flags são lidas na carga do módulo, então cada cenário reimporta com o valor desejado.
async function renderCom(habilitada, caminho, rota = '/') {
  vi.resetModules()
  if (habilitada) {
    vi.doMock('../config/features', async (importOriginal) => ({
      ...(await importOriginal()),
      IR_APURACAO_HABILITADA: true,
    }))
  }
  const { default: Tela } = await import(/* @vite-ignore */ caminho)
  const { default: tema } = await import('../theme')
  return render(
    <ThemeProvider theme={tema}>
      <MemoryRouter initialEntries={[rota]}>
        <Tela />
      </MemoryRouter>
    </ThemeProvider>,
  )
}

// Um espaço entre os nós de texto, para o \b não se perder na concatenação do textContent.
function textoVisivel(raiz) {
  const nos = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT)
  const partes = []
  while (nos.nextNode()) partes.push(nos.currentNode.textContent)
  return partes.join(' ')
}

describe('apuração de IR oculta (IR_APURACAO_HABILITADA = false)', () => {
  beforeEach(() => {
    vi.doUnmock('../config/features')
    Object.values(api).forEach((fn) => fn.mockReset())
    api.get.mockImplementation((url) =>
      Promise.resolve({ data: url === '/plano/status' ? { plano: 'PREMIUM', isPremium: true } : [] }),
    )
  })

  it('a flag real está desligada', async () => {
    vi.resetModules()
    const { IR_APURACAO_HABILITADA } = await import('../config/features')
    expect(IR_APURACAO_HABILITADA).toBe(false)
  })

  it('o menu não tem o item de IR', async () => {
    await renderCom(false, '../components/Sidebar.jsx')
    const menu = within(screen.getByTestId('sidebar'))
    expect(menu.getByRole('link', { name: 'Metas' })).toBeTruthy()
    expect(menu.queryByText(/IR Investimentos/)).toBeNull()
    expect(screen.getByTestId('sidebar').querySelector('a[href="/ir"]')).toBeNull()
  })

  it('a página mostra o aviso e não faz nenhuma chamada de API', async () => {
    await renderCom(false, '../pages/IrPage.jsx')
    expect(screen.getByText(AVISO)).toBeTruthy()
    await new Promise((r) => setTimeout(r, 0))
    expect(urls()).toEqual([])
  })

  it('acessando /ir direto pelo App, aparece o aviso e nenhuma API de IR é chamada', async () => {
    window.history.pushState({}, '', '/ir')
    vi.resetModules()
    const { default: App } = await import('../App')
    const { ColorModeProvider } = await import('../contexts/ColorModeContext')
    render(
      <ColorModeProvider>
        <App />
      </ColorModeProvider>,
    )
    expect(await screen.findByText(AVISO, {}, { timeout: 15000 })).toBeTruthy()
    expect(urls().filter((url) => url.startsWith('/ir'))).toEqual([])
  }, 30000)

  it('a landing não cita IR nem DARF', async () => {
    const { container } = await renderCom(false, '../pages/LandingPage.jsx')
    const texto = textoVisivel(container)
    expect(texto).toContain('orçamento e investimentos em uma visão integrada')
    TEXTO_DE_IR.forEach((padrao) => expect(texto).not.toMatch(padrao))
  })

  it.each(['index.html', 'public/llms.txt', 'src/seo/paginas.js', 'vite.config.js', 'scripts/generate-og-image.js'])(
    '%s não cita IR nem DARF',
    (arquivo) => {
      const conteudo = ler(arquivo)
      TEXTO_DE_IR.forEach((padrao) => expect(conteudo).not.toMatch(padrao))
    },
  )

  describe('reversível: com a flag ligada', () => {
    it('o item de menu volta', async () => {
      await renderCom(true, '../components/Sidebar.jsx')
      expect(screen.getByTestId('sidebar').querySelector('a[href="/ir"]')).not.toBeNull()
    })

    it('a página monta e chama a apuração', async () => {
      await renderCom(true, '../pages/IrPage.jsx')
      await vi.waitFor(() =>
        expect(urls().some((url) => url.startsWith('/ir/apuracao'))).toBe(true),
      )
      expect(screen.queryByText(AVISO)).toBeNull()
    })

    it('o card volta à landing', async () => {
      await renderCom(true, '../pages/LandingPage.jsx')
      expect(screen.getByText('IR da bolsa sem susto')).toBeTruthy()
    })
  })
})
