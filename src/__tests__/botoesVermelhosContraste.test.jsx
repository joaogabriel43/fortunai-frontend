import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Button } from '@mui/material'
import { ThemeProvider } from '@mui/material/styles'
import { createAppTheme } from '../theme'
import { ratio } from './contraste'

afterEach(cleanup)

// Segue `var(--...)` até o valor final (variantes do MUI e variáveis do tema).
const resolver = (el, valor) => {
  let v = valor.trim()
  let m
  while ((m = /^var\((--[\w-]+)(?:,.*)?\)$/.exec(v))) {
    v = (getComputedStyle(el).getPropertyValue(m[1])
      || getComputedStyle(document.documentElement).getPropertyValue(m[1])).trim()
  }
  return v
}

// jsdom não simula :hover: aplica, na ordem da folha, as regras `...:hover` que casam com o elemento.
const variavelNoHover = (el, nome) => {
  let valor = getComputedStyle(el).getPropertyValue(nome)
  const visitar = (regras) => {
    for (const regra of regras) {
      if (regra.cssRules && !regra.selectorText) visitar(regra.cssRules)
      else if (regra.selectorText?.endsWith(':hover') && el.matches(regra.selectorText.slice(0, -6))) {
        valor = regra.style.getPropertyValue(nome) || valor
      }
    }
  }
  for (const folha of document.styleSheets) visitar(folha.cssRules)
  return resolver(el, valor)
}

// Composição de `frente` com opacidade `a` sobre `fundo` (hex).
const mistura = (frente, fundo, a) =>
  '#' + [1, 3, 5].map((i) => Math.round(a * parseInt(frente.slice(i, i + 2), 16) + (1 - a) * parseInt(fundo.slice(i, i + 2), 16)).toString(16).padStart(2, '0')).join('')

describe.each(['light', 'dark'])('regressão: contraste dos botões vermelhos — tema %s', (mode) => {
  const tema = createAppTheme(mode)
  const { paper, default: canvas } = tema.palette.background
  const erro = tema.palette.error.main
  // Terceiro fundo real: o card "zona de perigo" de Configuracoes.jsx (error.main a 6% sobre o canvas da página).
  const fundos = [paper, canvas, mistura(erro, canvas, 0.06)]

  const botao = (variant) => {
    render(
      <ThemeProvider theme={tema}>
        <Button variant={variant} color="error">Excluir</Button>
      </ThemeProvider>,
    )
    return screen.getByRole('button', { name: 'Excluir' })
  }
  const cor = (el, propriedade) => resolver(el, getComputedStyle(el)[propriedade])

  it('contained: texto sobre o fundo >= 4,5:1, em repouso e no hover', () => {
    const el = botao('contained')
    const texto = cor(el, 'color')
    expect(ratio(texto, cor(el, 'backgroundColor'))).toBeGreaterThanOrEqual(4.5)
    const hover = variavelNoHover(el, '--variant-containedBg')
    expect(hover).not.toBe(cor(el, 'backgroundColor'))
    expect(ratio(texto, hover)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['outlined', 'text'])('%s: texto >= 4,5:1 sobre papel, canvas e zona de perigo, em repouso e no hover', (variant) => {
    const el = botao(variant)
    const texto = cor(el, 'color')
    for (const fundo of fundos) {
      expect(ratio(texto, fundo)).toBeGreaterThanOrEqual(4.5)
      // hover: o MUI pinta error.main a `hoverOpacity` sobre o fundo.
      expect(ratio(texto, mistura(erro, fundo, tema.palette.action.hoverOpacity))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('outlined: a borda acompanha o texto, em repouso e no hover', () => {
    const el = botao('outlined')
    const texto = cor(el, 'color')
    expect(cor(el, 'borderTopColor')).toBe(texto)
    expect(variavelNoHover(el, '--variant-outlinedBorder')).toBe(texto)
  })

  it('os outros usos de error não mudam: error.main segue o tom original', () => {
    expect(erro).toBe('#C76562')
  })
})
