import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'

const lerTexto = (path) => readFileSync(resolve(cwd(), path), 'utf8')
const vercel = () => JSON.parse(lerTexto('vercel.json'))

// As fontes usadas aqui são regex válidas também em JS; ancoradas como a Vercel faz.
const casa = (source, caminho) => new RegExp(`^${source}$`).test(caminho)

const reescreveParaIndex = (caminho) => vercel().rewrites
  .some(({ source, destination }) => destination === '/index.html' && casa(source, caminho))

const cacheControl = (caminho) => vercel().headers
  .filter(({ source }) => casa(source, caminho))
  .flatMap(({ headers }) => headers)
  .filter(({ key }) => key.toLowerCase() === 'cache-control')
  .map(({ value }) => value)

describe('regressão: chunk antigo após deploy', () => {
  describe('rewrite do SPA na Vercel', () => {
    it('não devolve index.html para chunk inexistente em /assets/ (deve dar 404)', () => {
      expect(reescreveParaIndex('/assets/Questionario-abc123.js')).toBe(false)
      expect(reescreveParaIndex('/assets/naoexiste.js')).toBe(false)
    })

    it.each(['/', '/questionario', '/dashboard', '/privacidade', '/plano/retorno'])(
      'continua servindo o SPA em %s',
      (rota) => {
        expect(reescreveParaIndex(rota)).toBe(true)
      },
    )
  })

  describe('Cache-Control', () => {
    it('assets com hash são imutáveis', () => {
      expect(cacheControl('/assets/Questionario-abc123.js')).toEqual([
        'public, max-age=31536000, immutable',
      ])
    })

    it.each(['/', '/index.html', '/sw.js', '/questionario', '/registerSW.js', '/manifest.webmanifest'])(
      '%s sempre revalida (nunca fica preso no cache do navegador)',
      (caminho) => {
        expect(cacheControl(caminho)).toEqual(['public, max-age=0, must-revalidate'])
      },
    )
  })

  describe('service worker (vite.config.js)', () => {
    it('navegação para /assets/ não cai no navigateFallback', () => {
      expect(lerTexto('vite.config.js')).toContain('/^\\/assets\\//')
    })

    it('limpa precache de versões antigas e assume o controle na hora', () => {
      const config = lerTexto('vite.config.js')
      expect(config).toContain("registerType: 'autoUpdate'")
      expect(config).toContain('cleanupOutdatedCaches: true')
      expect(config).toContain('skipWaiting: true')
      expect(config).toContain('clientsClaim: true')
    })
  })
})
