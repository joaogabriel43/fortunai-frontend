import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import useRefreshSemSkeleton from '../useRefreshSemSkeleton'

describe('useRefreshSemSkeleton', () => {
  it('primeiraCarga=true na primeira carga (carregando=true no mount)', () => {
    const { result } = renderHook(({ carregando }) => useRefreshSemSkeleton(carregando), {
      initialProps: { carregando: true },
    })
    expect(result.current.primeiraCarga).toBe(true)
    expect(result.current.atualizandoEmSegundoPlano).toBe(false)
  })

  it('nenhum indicador quando já monta com carregando=false', () => {
    const { result } = renderHook(({ carregando }) => useRefreshSemSkeleton(carregando), {
      initialProps: { carregando: false },
    })
    expect(result.current.primeiraCarga).toBe(false)
    expect(result.current.atualizandoEmSegundoPlano).toBe(false)
  })

  it('atualizandoEmSegundoPlano=true em um refetch após a primeira carga terminar', () => {
    const { result, rerender } = renderHook(({ carregando }) => useRefreshSemSkeleton(carregando), {
      initialProps: { carregando: true },
    })
    expect(result.current.primeiraCarga).toBe(true)

    rerender({ carregando: false })
    expect(result.current.primeiraCarga).toBe(false)
    expect(result.current.atualizandoEmSegundoPlano).toBe(false)

    rerender({ carregando: true })
    expect(result.current.primeiraCarga).toBe(false)
    expect(result.current.atualizandoEmSegundoPlano).toBe(true)

    rerender({ carregando: false })
    expect(result.current.primeiraCarga).toBe(false)
    expect(result.current.atualizandoEmSegundoPlano).toBe(false)
  })
})
