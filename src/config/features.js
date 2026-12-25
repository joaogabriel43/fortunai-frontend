// Flags de funcionalidade. Mudar o valor aqui é a única edição para liberar/esconder.
//
// COMPARTILHAMENTO_HABILITADO: "Orçamento a dois". Escondido até o fluxo de convite funcionar.
// Para reverter: trocar para `true` E recolocar em public/llms.txt (seção de funcionalidades) a linha:
//   - Orçamento a dois: compartilhamento das finanças entre pessoas, com visão unificada e contas separadas.
// (llms.txt é estático e não lê esta flag.)
export const COMPARTILHAMENTO_HABILITADO = false

// IR_APURACAO_HABILITADA: apuração de IR e DARF, em revisão. Com `false`, o item some do menu,
// /ir mostra só o aviso (sem chamar a API) e a landing não exibe o card.
// Para reverter: trocar para `true` E repor o texto de IR nos arquivos estáticos, que não leem a flag:
//   - public/llms.txt: resumo, lista de áreas e a linha "IR da bolsa" das funcionalidades;
//   - index.html (title, description, og, twitter, JSON-LD), src/seo/paginas.js e vite.config.js (manifest);
//   - src/pages/LandingPage.jsx: hero, stats, FAQ e rodapé;
//   - scripts/generate-og-image.js (rodar `node scripts/generate-og-image.js`);
//   - testes: irOculto.test.jsx e os que fixam esses textos; e2e/sprints-a-e.spec.ts (E-4 e E-5).
export const IR_APURACAO_HABILITADA = false

// PAGAMENTOS_HABILITADOS: cobrança Premium pelo Mercado Pago (ADR-073, Fase C).
// Quem decide é o backend: a tela de planos com checkout, a rota /plano/retorno e a
// assinatura em Configurações só aparecem se `GET /api/features` trouxer
// `pagamentos: true` para o usuário (flag global + allowlist). Com a consulta falhando, nada aparece.
// Esta constante é o kill switch do frontend: `false` esconde tudo sem nem consultar o backend
// (/plano volta ao upgrade por e-mail). Ver src/hooks/usePagamentosHabilitados.js.
export const PAGAMENTOS_HABILITADOS = true
