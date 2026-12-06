// Versões vigentes dos Termos de Uso e da Política de Privacidade.
// Referência do bundle (textos de /termos e /privacidade), NÃO é o que vai no aceite:
// Registro e ConsentimentoModal enviam no POST /conta/consentimento a versão lida do
// GET /conta/consentimento/status (fail-closed, ver utils/consentimento.js).
// Devem bater com ConsentimentoService.VERSAO_TERMOS / VERSAO_PRIVACIDADE no backend,
// senão o texto exibido diverge da versão que o usuário está aceitando.
export const VERSAO_TERMOS = '2.0'
export const VERSAO_PRIVACIDADE = '2.0'
