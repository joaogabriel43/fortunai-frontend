import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { describe, expect, it } from 'vitest'

const projectFile = (path) => resolve(cwd(), path)
const readProjectFile = (path) => readFileSync(projectFile(path), 'utf8')

const cspValue = () => {
  const config = JSON.parse(readProjectFile('vercel.json'))
  return config.headers
    .flatMap(({ headers }) => headers)
    .find(({ key }) => key === 'Content-Security-Policy')
    .value
}

const vercelConfig = () => JSON.parse(readProjectFile('vercel.json'))

const vercelHeader = (name) => vercelConfig().headers
  .flatMap(({ headers }) => headers)
  .find(({ key }) => key.toLowerCase() === name.toLowerCase())

const cspDirective = (name) => cspValue()
  .split(';')
  .map((directive) => directive.trim())
  .find((directive) => directive.startsWith(`${name} `))

describe('Content Security Policy de produção', () => {
  it('permite carregar as folhas e os arquivos das fontes do Google', () => {
    expect(cspDirective('style-src')).toContain('https://fonts.googleapis.com')
    expect(cspDirective('font-src')).toContain('https://fonts.gstatic.com')
  })

  it('permite HTTPS e WebSocket seguro para o backend real', () => {
    expect(cspDirective('connect-src')).toContain('https://api.pondero.com.br')
    expect(cspDirective('connect-src')).toContain('wss://api.pondero.com.br')
    expect(cspDirective('connect-src')).not.toMatch(/<URL>|placeholder/i)
  })

  // F-127: o Render está desativado desde 10/09/2026; o host antigo não pode voltar ao CSP.
  it('lista no connect-src só o próprio site e o backend atual', () => {
    expect(cspDirective('connect-src')).toBe(
      "connect-src 'self' https://api.pondero.com.br wss://api.pondero.com.br",
    )
    expect(cspValue()).not.toContain('onrender.com')
  })

  // F-127: sem preload — entrar na lista de preload é decisão separada do dono.
  it('envia HSTS e Permissions-Policy em todas as rotas, inclusive 404', () => {
    const todas = vercelConfig().headers.find(({ source }) => source === '/(.*)').headers
    const valor = (nome) => todas.find(({ key }) => key === nome)?.value

    expect(valor('Strict-Transport-Security')).toBe('max-age=63072000; includeSubDomains')
    expect(valor('Permissions-Policy')).toBe(
      'accelerometer=(), bluetooth=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), '
      + 'hid=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=()',
    )
  })

  it('gera o bundle com a URL completa da API, incluindo o prefixo /api', () => {
    expect(vercelConfig().env.VITE_API_URL).toBe('https://api.pondero.com.br/api')
  })

  it('carrega o bootstrap de tema como script externo sem liberar scripts inline', () => {
    const indexHtml = readProjectFile('index.html')
    // JSON-LD (type="application/ld+json") é bloco de dados: o navegador não o executa e o
    // script-src não se aplica. Crawlers exigem que ele esteja inline no HTML estático.
    const inlineScripts = [...indexHtml.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type=["']application\/ld\+json["'])[^>]*>[\s\S]*?<\/script>/gi)]

    expect(cspDirective('script-src')).not.toContain("'unsafe-inline'")
    expect(inlineScripts).toHaveLength(0)
    expect(indexHtml).toContain('<script src="/theme-init.js"></script>')
    expect(existsSync(projectFile('public/theme-init.js'))).toBe(true)
  })

  // M-5/M-6 (auditoria 2026-09-12): frame-ancestors 'none' é a defesa moderna contra clickjacking,
  // mas navegadores antigos e alguns proxies/in-app browsers ignoram CSP nível 2. X-Frame-Options
  // DENY é o fallback legado com a mesma semântica — os dois precisam coexistir.
  it('mantém frame-ancestors none e envia X-Frame-Options DENY como fallback anti-clickjacking', () => {
    expect(cspDirective('frame-ancestors')).toBe("frame-ancestors 'none'")
    expect(vercelHeader('X-Frame-Options')?.value).toBe('DENY')
  })
})
