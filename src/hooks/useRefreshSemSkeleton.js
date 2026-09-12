import { useEffect, useRef } from 'react';

/**
 * Deriva, a partir do flag de loading que o próprio componente já mantém,
 * se a UI deve mostrar o skeleton/spinner completo (primeira carga) ou
 * apenas um indicador discreto (recarregamentos seguintes, ex: refreshKey
 * mudou após excluir/editar um ativo).
 *
 * Não gerencia fetch, dados nem erro — o componente continua com seu
 * próprio useState/useEffect de loading; o hook só observa esse flag ao
 * longo do tempo para distinguir "nunca carregou" de "já carregou antes".
 * Assim funciona com qualquer nome de variável (`loading`/`carregando`),
 * qualquer formato de fetch (Promise.all, IIFE async, useCallback) e
 * qualquer array de dependências do efeito de busca.
 *
 * @param {boolean} carregando - flag de loading do componente (true durante qualquer fetch, inclusive refetch)
 * @returns {{ primeiraCarga: boolean, atualizandoEmSegundoPlano: boolean }}
 */
const useRefreshSemSkeleton = (carregando) => {
    const jaCarregouUmaVez = useRef(false);

    useEffect(() => {
        if (!carregando) {
            jaCarregouUmaVez.current = true;
        }
    }, [carregando]);

    const primeiraCarga = carregando && !jaCarregouUmaVez.current;
    const atualizandoEmSegundoPlano = carregando && jaCarregouUmaVez.current;

    return { primeiraCarga, atualizandoEmSegundoPlano };
};

export default useRefreshSemSkeleton;
