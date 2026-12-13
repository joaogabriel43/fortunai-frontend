import { lazy } from 'react'

// F-108: depois de um deploy, a aba aberta ainda referencia chunks com o hash antigo,
// que já não existem no servidor. O import dinâmico falha e cairia no ErrorBoundary.
// Recarregar a página uma vez busca o index.html novo, que aponta para os chunks novos.
// A guarda no sessionStorage impede loop: se falhar de novo após o reload, o erro sobe.
export const CHAVE_RELOAD_CHUNK = 'pondero:reload-chunk'

// Mensagens de falha de carregamento de módulo por navegador (e do preload do Vite).
const PADROES_ERRO_CHUNK = [
  /Failed to fetch dynamically imported module/i, // Chrome / Edge
  /Importing a module script failed/i, // Safari
  /error loading dynamically imported module/i, // Firefox
  /Unable to preload CSS/i, // __vitePreload (CSS do chunk)
]

export function ehErroDeChunk(erro) {
  const mensagem = erro?.message
  return typeof mensagem === 'string' && PADROES_ERRO_CHUNK.some((padrao) => padrao.test(mensagem))
}

export async function importComRetry(importar) {
  try {
    const modulo = await importar()
    try {
      sessionStorage.removeItem(CHAVE_RELOAD_CHUNK)
    } catch {
      // sessionStorage indisponível: nada a limpar.
    }
    return modulo
  } catch (erro) {
    if (!ehErroDeChunk(erro)) throw erro

    let jaRecarregou
    try {
      jaRecarregou = sessionStorage.getItem(CHAVE_RELOAD_CHUNK) !== null
      if (!jaRecarregou) sessionStorage.setItem(CHAVE_RELOAD_CHUNK, '1')
    } catch {
      // Sem storage não há como garantir um reload só: melhor o ErrorBoundary que um loop.
      throw erro
    }
    if (jaRecarregou) throw erro

    window.location.reload()
    // Mantém o Suspense no fallback enquanto a página recarrega.
    return new Promise(() => {})
  }
}

export function lazyComRetry(importar) {
  return lazy(() => importComRetry(importar))
}
