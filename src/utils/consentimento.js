// Versões vigentes lidas do GET /conta/consentimento/status.
// Só devolve as duas juntas e não vazias; qualquer outra forma é null (fail-closed:
// sem versão do servidor não há aceite, nunca cair nas constantes do bundle).
const naoVazia = (v) => typeof v === 'string' && v.trim() !== ''

export const versoesDoStatus = (data) =>
    naoVazia(data?.versaoTermos) && naoVazia(data?.versaoPrivacidade)
        ? { versaoTermos: data.versaoTermos, versaoPrivacidade: data.versaoPrivacidade }
        : null
