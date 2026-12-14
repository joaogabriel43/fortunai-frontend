import { lazy } from 'react'

// F-108: depois de um deploy, a aba aberta ainda referencia chunks com o hash antigo,
// que já não existem no servidor. O import dinâmico falha e cairia no ErrorBoundary.
// Recarregar a página uma vez busca o index.html novo, que aponta para os chunks novos.
// A guarda guarda o horário do último reload: nova falha dentro da janela sobe ao
// ErrorBoundary (sem loop). Não é limpa no sucesso — senão uma rota que funciona
// entre duas que falham reabriria o loop. Um deploy futuro, passada a janela, ganha
// o seu reload.
export const CHAVE_RELOAD_CHUNK = 'pondero:reload-chunk'
// 60 s: a janela conta a partir do reload, então tem de cobrir uma carga lenta;
// com 10 s, carga de mais de 10 s e falha persistente virariam loop de reload.
export const JANELA_RELOAD_MS = 60_000

// Mensagens de falha de carregamento de módulo por navegador (e do preload do Vite).
const PADROES_ERRO_CHUNK = [
  /Failed to fetch dynamically imported module/i, // Chrome / Edge
  /Importing a module script failed/i, // Safari
  /is not a valid JavaScript MIME type/i, // Safari, quando vem HTML no lugar do .js
  /error loading dynamically imported module/i, // Firefox
  /Unable to preload CSS/i, // __vitePreload (CSS do chunk)
]

export function ehErroDeChunk(erro) {
  const mensagem = erro?.message
  return typeof mensagem === 'string' && PADROES_ERRO_CHUNK.some((padrao) => padrao.test(mensagem))
}

export async function importComRetry(importar) {
  try {
    return await importar()
  } catch (erro) {
    if (!ehErroDeChunk(erro)) throw erro
    // Offline, recarregar só troca o erro pela página do navegador sem rede.
    if (navigator.onLine === false) throw erro

    try {
      const desde = Date.now() - Number(sessionStorage.getItem(CHAVE_RELOAD_CHUNK))
      if (desde >= 0 && desde <= JANELA_RELOAD_MS) throw erro
      sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(Date.now()))
    } catch {
      // Dentro da janela, ou sem storage para garantir um reload só:
      // melhor o ErrorBoundary que um loop.
      throw erro
    }

    window.location.reload()
    // Mantém o Suspense no fallback enquanto a página recarrega.
    return new Promise(() => {})
  }
}

export function lazyComRetry(importar) {
  return lazy(() => importComRetry(importar))
}
