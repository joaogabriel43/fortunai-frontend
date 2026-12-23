import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, it, expect } from 'vitest'

describe('regressão: e-mail de contato da marca antiga', () => {
  const fonte = readFileSync(resolve(cwd(), 'src/pages/PlanoPage.jsx'), 'utf8')

  it('PlanoPage não anuncia contratação por e-mail', () => {
    expect(fonte).not.toContain('fortunai.app')
    expect(fonte).not.toContain('mailto:')
  })
})
