import React, { Suspense, useEffect, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../ErrorBoundary'
import { CHAVE_RELOAD_CHUNK, lazyComRetry } from '../../utils/lazyComRetry'

const ERRO_CHUNK = new TypeError('Failed to fetch dynamically imported module: /assets/X-abc.js')

const tentarNovamente = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

describe('regressão: Tentar novamente não recarrega a tela', () => {
  const locationOriginal = window.location
  let reload

  beforeEach(() => {
    sessionStorage.clear()
    reload = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...locationOriginal, reload },
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: locationOriginal })
    sessionStorage.clear()
    vi.restoreAllMocks()
  })

  it('erro comum: o filho é montado de novo, sem recarregar a página', () => {
    let montagens = 0
    function Filho() {
      const [quebrado, setQuebrado] = useState(false)
      useEffect(() => {
        montagens += 1
      }, [])
      if (quebrado) throw new Error('falhou')
      return <button onClick={() => setQuebrado(true)}>conteúdo do filho</button>
    }

    render(
      <ErrorBoundary>
        <Filho />
      </ErrorBoundary>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'conteúdo do filho' }))
    expect(screen.getByText('Algo deu errado')).toBeInTheDocument()

    tentarNovamente()

    expect(screen.getByRole('button')).toHaveTextContent('conteúdo do filho')
    expect(montagens).toBe(2)
    expect(reload).toHaveBeenCalledTimes(0)
  })

  it('erro de chunk: o clique recarrega a página, mesmo com a guarda automática recente', async () => {
    sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(Date.now()))
    const Pagina = lazyComRetry(() => Promise.reject(ERRO_CHUNK))

    render(
      <ErrorBoundary>
        <Suspense fallback={<div>carregando</div>}>
          <Pagina />
        </Suspense>
      </ErrorBoundary>,
    )
    await screen.findByTestId('error-boundary')
    expect(reload).toHaveBeenCalledTimes(0)

    tentarNovamente()

    expect(reload).toHaveBeenCalledTimes(1)
  })
})
