import React, { Suspense } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../../components/ErrorBoundary'
import {
  CHAVE_RELOAD_CHUNK,
  ehErroDeChunk,
  importComRetry,
  lazyComRetry,
} from '../lazyComRetry'

// Mensagens reais de cada navegador quando o chunk do deploy anterior some
// (F-108: a Vercel devolvia index.html com 200 no lugar do .js).
const ERRO_CHROME = new TypeError(
  'Failed to fetch dynamically imported module: https://www.pondero.com.br/assets/Questionario-abc123.js',
)
const ERRO_SAFARI = new TypeError('Importing a module script failed.')
const ERRO_FIREFOX = new TypeError(
  'error loading dynamically imported module: https://www.pondero.com.br/assets/Questionario-abc123.js',
)
const ERRO_PRELOAD_CSS = new Error('Unable to preload CSS for /assets/Questionario-abc123.css')
// Safari quando o servidor devolve o index.html no lugar do .js.
const ERRO_SAFARI_MIME = new TypeError("'text/html' is not a valid JavaScript MIME type.")

const AGORA = Date.UTC(2026, 11, 13, 12, 0, 0)

const PENDENTE = Symbol('pendente')
const aindaPendente = (promessa) =>
  Promise.race([promessa, new Promise((r) => setTimeout(() => r(PENDENTE), 20))])

describe('regressão: chunk antigo após deploy', () => {
  const locationOriginal = window.location
  let reload

  beforeEach(() => {
    sessionStorage.clear()
    reload = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...locationOriginal, reload },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
    sessionStorage.clear()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('(a) a primeira falha de chunk recarrega a página uma vez e grava o horário do reload', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AGORA)
    const resultado = importComRetry(() => Promise.reject(ERRO_CHROME))

    // Fica pendente (Suspense segue no loader) enquanto o reload acontece.
    expect(await aindaPendente(resultado)).toBe(PENDENTE)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBe(String(AGORA))
  })

  it('(b) com um reload há menos de 60 s, a nova falha não recarrega e chega ao ErrorBoundary', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AGORA)
    sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(AGORA - 3_000))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const Pagina = lazyComRetry(() => Promise.reject(ERRO_CHROME))

    render(
      <ErrorBoundary>
        <Suspense fallback={<div>carregando</div>}>
          <Pagina />
        </Suspense>
      </ErrorBoundary>,
    )

    expect(await screen.findByTestId('error-boundary')).toBeInTheDocument()
    expect(screen.getByText('Algo deu errado')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(0)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBe(String(AGORA - 3_000))
  })

  it('(c) um erro que não é de chunk não recarrega e é propagado sem gravar a guarda', async () => {
    const erro = new ReferenceError('x is not defined')

    await expect(importComRetry(() => Promise.reject(erro))).rejects.toBe(erro)
    expect(reload).toHaveBeenCalledTimes(0)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBeNull()
  })

  it('(d) uma carga bem-sucedida não apaga o horário do último reload', async () => {
    sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(AGORA))
    const modulo = { default: () => null }

    await expect(importComRetry(() => Promise.resolve(modulo))).resolves.toBe(modulo)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBe(String(AGORA))
    expect(reload).toHaveBeenCalledTimes(0)
  })

  it('(e) duas falhas em menos de 60 s → 1 reload; passados 60 s → 2 reloads', async () => {
    // A janela conta a partir do reload; 60 s cobre carga lenta sem virar loop.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AGORA)
    await aindaPendente(importComRetry(() => Promise.reject(ERRO_CHROME)))
    // O reload carregou a página e uma rota funcionou: não pode zerar a janela.
    await importComRetry(() => Promise.resolve({ default: () => null }))

    vi.setSystemTime(AGORA + 59_999)
    await expect(importComRetry(() => Promise.reject(ERRO_CHROME))).rejects.toBe(ERRO_CHROME)
    expect(reload).toHaveBeenCalledTimes(1)

    vi.setSystemTime(AGORA + 60_001)
    await aindaPendente(importComRetry(() => Promise.reject(ERRO_CHROME)))
    expect(reload).toHaveBeenCalledTimes(2)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBe(String(AGORA + 60_001))
  })

  it.each([
    ['no futuro (relógio voltou)', String(AGORA + 5_000)],
    ['ilegível', 'abc'],
  ])('(f) guarda %s: recarrega uma vez e regrava o horário atual', async (_, guarda) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(AGORA)
    sessionStorage.setItem(CHAVE_RELOAD_CHUNK, guarda)

    expect(await aindaPendente(importComRetry(() => Promise.reject(ERRO_CHROME)))).toBe(PENDENTE)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBe(String(AGORA))
  })

  it('duas falhas simultâneas recarregam exatamente uma vez', async () => {
    const primeira = importComRetry(() => Promise.reject(ERRO_CHROME))
    const segunda = importComRetry(() => Promise.reject(ERRO_FIREFOX))

    await Promise.all([aindaPendente(primeira), aindaPendente(segunda).catch(() => {})])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('offline não recarrega: o erro vai direto ao ErrorBoundary', async () => {
    vi.spyOn(Navigator.prototype, 'onLine', 'get').mockReturnValue(false)

    await expect(importComRetry(() => Promise.reject(ERRO_CHROME))).rejects.toBe(ERRO_CHROME)
    expect(reload).toHaveBeenCalledTimes(0)
    expect(sessionStorage.getItem(CHAVE_RELOAD_CHUNK)).toBeNull()
  })

  it('se gravar a guarda falhar, não recarrega e devolve o erro ao ErrorBoundary', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    await expect(importComRetry(() => Promise.reject(ERRO_CHROME))).rejects.toBe(ERRO_CHROME)
    expect(reload).toHaveBeenCalledTimes(0)
  })

  it.each([
    ['Chrome/Edge', ERRO_CHROME],
    ['Safari', ERRO_SAFARI],
    ['Safari (MIME text/html)', ERRO_SAFARI_MIME],
    ['Firefox', ERRO_FIREFOX],
    ['preload de CSS do Vite', ERRO_PRELOAD_CSS],
  ])('reconhece a falha de chunk do %s', (_nome, erro) => {
    expect(ehErroDeChunk(erro)).toBe(true)
  })

  it.each([
    ['erro comum', new Error('Network Error')],
    ['undefined', undefined],
    ['string', 'Failed'],
  ])('não confunde %s com falha de chunk', (_nome, erro) => {
    expect(ehErroDeChunk(erro)).toBe(false)
  })

  it('sem sessionStorage disponível, não recarrega (melhor ErrorBoundary que loop)', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })

    await expect(importComRetry(() => Promise.reject(ERRO_CHROME))).rejects.toBe(ERRO_CHROME)
    expect(reload).toHaveBeenCalledTimes(0)
  })

  it('todas as páginas do App.jsx passam pelo lazyComRetry (nenhum lazy() cru)', () => {
    const app = readFileSync(resolve(cwd(), 'src/App.jsx'), 'utf8')

    const imports = app.match(/\bimport\(/g) ?? []
    const envolvidos = app.match(/lazyComRetry\(\(\) => import\(/g) ?? []

    expect(app.match(/\blazy\(/g)).toBeNull()
    expect(imports.length).toBeGreaterThan(0)
    expect(envolvidos.length).toBe(imports.length)
  })
})
