# FortunAI — Contexto do Projeto

## Stack
- Backend: Java 17 + Spring Boot 3 + PostgreSQL
- Frontend: React + MUI v7 + Vite
- Auth: Spring Security + JWT
- IA: Google Gemini (NLU apenas), Alpha Vantage (dados mercado)
- MUI v7: sempre usar size={{xs, md}} — NUNCA prop "item"

## URLs de Produção
- Frontend: https://www.pondero.com.br
- Backend: https://api.pondero.com.br
- Health: https://api.pondero.com.br/actuator/health

## Estado Atual
- 1278 testes unitários + 33 de integração no backend e 703 testes Vitest (95 arquivos) no frontend — GREEN (`./mvnw verify -Pintegration-tests` e `npx vitest run`, 2026-09-13, fechamento da auditoria Antigravity)
- CI/CD: GitHub Actions roda só testes e build; o deploy é feito pela integração Git da Vercel
- Deploy: Vercel (frontend); backend e PostgreSQL no servidor próprio, publicados via Cloudflare Tunnel

## Features Implementadas
- Auth (JWT), Dashboard (Hero + Score Saúde + Gráficos)
- Chat NLU + detecção anomalias integrada
- Orçamento (CRUD + Comparativo Mensal + Import CSV/OFX)
- Investimentos (portfólio + rebalanceamento + benchmarks CDI/IBOV)
- FIRE Calculator, Fluxo de Caixa 30/60/90 dias
- Dividendos/Proventos, Metas Financeiras
- Score de Saúde Financeira, Relatório PDF
- Extração comprovantes via Gemini Vision
- Status Page SRE, Observabilidade (Actuator + Micrometer + logs JSON)
- ADRs documentados em /docs/adr/

## Regra de Ouro
Gemini: interpreta e formata texto APENAS
Alpha Vantage: dados financeiros factuais
Java: todos os cálculos financeiros
NUNCA inverta esse contrato

## Agentes disponíveis
@agents-orchestrator, @engineering-backend-architect,
@engineering-frontend-developer, @engineering-software-architect,
@engineering-senior-developer, @engineering-code-reviewer,
@engineering-database-optimizer, @engineering-sre,
@testing-api-tester, @testing-test-results-analyzer,
@design-ui-designer, @engineering-security-engineer,
@engineering-devops-automator, @engineering-technical-writer

## Próximos passos pendentes
- Chunk size warning Vercel (bundle splitting)
- Tela de perfil do usuário
- Notificações in-app
- Onboarding para novos usuários
- **Paginação ou filtro de backend em `/orcamento/transacoes/{id}`** — o endpoint
  devolve a base inteira do usuário e não aceita `mes`/`ano`; o recorte mensal do
  `ListaTransacoes` e do `GastosPorCategoriaChart` é client-side. Funciona bem
  enquanto o payload é pequeno, e evita um round-trip a cada troca de mês. Quando
  o volume de transações crescer o suficiente para o payload incomodar, o caminho
  é paginação (ou `mes`/`ano` como query param) no backend. Decisão consciente de
  não otimizar antes disso.
- **Dívida de "skeleton total" no `GastosPorCategoriaChart`** — o componente já
  mergeado chama `setLoading(true)` em todo refetch, então trocar de mês apaga o
  gráfico e mostra o skeleton inteiro em vez de manter o dado anterior esmaecido
  durante a busca. `ListaTransacoes` e `CalendarioGastosCard` já seguem o padrão
  correto (dados anteriores permanecem na tela, `aria-busy` + opacidade reduzida);
  falta alinhar o gráfico. Registrado fora do escopo da rodada que fez os outros dois.
- **Seletor próprio de mês/ano na seção "Exportar Relatórios" do Orçamento** — o
  `pages/Orcamento.jsx` mantém `mesExportacao`/`anoExportacao` em `useState` local,
  independentes do `MesOrcamentoContext`. No teste manual da propagação do mês, com
  o contexto em Julho/2026 os selects de exportação continuavam em Setembro/2026:
  dois seletores na mesma tela divergindo, e o PDF/CSV sai do mês que o usuário não
  está vendo. Os endpoints `/api/exportacao/*` já aceitam `mes`/`ano` — é só
  consumir o contexto (ou inicializar a partir dele), sem mudança de contrato.
  Registrado fora do escopo da rodada que corrigiu `ListaTransacoes` e
  `CalendarioGastosCard`.
- **`ComparativoCard` / `useComparativoMensal` fixo no mês corrente** — o hook
  calcula `mesAtual`/`mesAnterior` a partir de `new Date()` com dependência `[]`, então
  o card mostra sempre "mês corrente vs. anterior" (ex.: `2026-08 vs 2026-09`
  enquanto o contexto está em Julho). Mesmo problema de fonte de mês divergente;
  `/comparativo-mensal` já recebe `mesAtual`/`mesAnterior` por query param, então o
  fix também dispensa mudança de contrato. De quebra, o hook usa `new Date()` em vez
  de `hojeLocal()` (fuso America/Sao_Paulo). Registrado fora do escopo da mesma rodada.

- **Estratégia de testes — Faixa 1 (auditoria de 2026-10-15; fazer primeiro, custo baixo)**:
  - **Lint no CI do frontend**: a baseline do lint é vermelha, então não entra como gate global. Começar só nos arquivos alterados do PR (`git diff --name-only <base>` → `eslint`) **ou** com a regra que proíbe `new Date()` (usar `hojeLocal()`, fuso America/Sao_Paulo) como `warn`; endurecer para `error` quando a baseline zerar.
  - **Dependabot** (`.github/dependabot.yml`): `open-pull-requests-limit` explícito (default 5) e `groups` por ecossistema (`patterns` / `update-types`), para não gerar uma enxurrada de PRs.
  - **gitleaks** (`gitleaks/gitleaks-action@v3`): o histórico tem achados antigos, então rodar com baseline para barrar só segredo novo. Ver a nota em "Configurações do Ambiente" — o suporte a baseline na *action* não está documentado.
  - **Smoke tests**: URLs sempre explícitas por env, sem default silencioso apontando para produção.
  - **Cobertura sem gate**: `@vitest/coverage-v8` só gerando relatório (backend: relatório JaCoCo). Medir antes de impor número.
  - **Backend (repo `finassistant`)**: corrigir os 3 `YearMonth.parse` apontados na auditoria e impor piso de 1s no `Retry-After`.
  - **Protocolo de Correção de Bug**: registrado em "Padrões do Projeto".
- **Estratégia de testes — Faixa 2 (depois da Faixa 1; custo médio)**:
  - Mutation testing (PIT no backend), ArchUnit (fronteiras de camada), property-based (jqwik no backend; `fast-check` + `@fast-check/vitest` no frontend), gates de cobertura (só depois de medir na Faixa 1), SpotBugs + FindSecBugs com baseline, e E2E (Playwright) no CI do frontend.
  - **Fuzz de API com Schemathesis** (backend): o `springdoc-openapi` 2.8.6 está no `pom.xml`, então há schema para alimentá-lo. Rodar só contra dev/test/e2e do CI — `application-prod.properties` desliga `springdoc.api-docs` e `swagger-ui`, e fuzzar produção está fora de cogitação. Versão mínima de Python e da action **não confirmadas**.

## Padrões do Projeto

### [2026-09-01] Viabilidade de merge de branch órfã: contam os commits que tocaram os ARQUIVOS-ALVO, não o total no `main`
**Contexto**: a branch `claude/orcamento-mes-seletor` (seletor de mês persistente do Orçamento + Cartão) ficou parada, sem push, durante todo o redesign Pondero (D4 "Bento Refinado"). Quando o redesign entrou no `main`, o instinto era descartá-la e reimplementar o conceito por cima dos componentes novos — o `main` tinha **88 commits** à frente do ponto de fork.
**O que a métrica certa mostrou**: `git log --oneline <fork>..main -- <arquivos-alvo>` devolveu **4 commits distintos** tocando os 3 arquivos que a branch alterava, e todos cosméticos ou pontuais (substituição de cor literal por token, razão de grid 6/6 → 7/5, `labelId` de a11y, fix de fuso, texto de mensagem de sucesso). Relação sinal/ruído de **22:1** entre o total do `main` e o que de fato conflitava. O merge real produziu **1 arquivo conflitado** com 2 conflitos triviais de adjacência.
**Como aplicar**: antes de decidir "merge vs. reimplementar", medir com `git log --oneline <base>..main -- <caminhos>` e `git diff <tip-da-branch> main -- <caminhos>`. O total de commits no `main` mede o tempo decorrido, não o custo do merge. Só o histórico filtrado pelos arquivos-alvo — e a natureza (estrutural vs. cosmética) das mudanças neles — responde a pergunta.
**Corolário**: a decisão é barata de verificar e cara de errar. Reimplementar joga fora testes já escritos e o design de estado já validado; um `git log` filtrado custa segundos.

### Disciplina de tokens é o que preserva trabalho paralelo através de um redesign
**O que aconteceu**: o `SeletorMesOrcamento`, escrito ANTES do Pondero existir, herdou a paleta nova sem uma linha de alteração — porque nasceu lendo `theme.palette.divider`, `theme.palette.warning.main` e `theme.palette.text.secondary`, com **zero hex/rgba hardcoded**. Verificação visual confirmou: dark, light e mobile 375px, todos corretos, sem retoque.
**Por que funciona**: um componente que só lê tokens não tem opinião sobre cor — ele delega ao tema. Trocar o tema inteiro (que é o que um redesign é) reescreve a aparência dele de graça. Um componente com `#1e1e1e` cravado teria que ser reescrito à mão, e é exatamente esse custo que faz branches paralelas "expirarem".
**Como aplicar**: a regra 1 do Design System (cores sempre via `theme.palette.*` / `tokens.colors.*`, nunca hardcoded) não é só estética — é o que dá **prazo de validade longo** a trabalho não mergeado. Vale ainda mais para branch de feature que vai ficar parada.
**Limite conhecido**: tokens preservam a *coerência*, não garantem *contraste* em modos que não existiam quando o componente nasceu. O chip "Mês atual" ficou legível porém de contraste baixo no light mode (que o `ColorModeContext` só introduziu depois do fork) — registrado como observação, não corrigido no merge.

### Padrão: propagação do mês de referência para consumidores do painel de Orçamento
Todo componente sob `pages/Orcamento.jsx` que exibe dado mensal consome `useMesOrcamento()` com guarda (`Number.isInteger(mesOrcamento?.mes)`) e degrada para o mês corrente via `hojeLocal()` quando não há provider acima. Recorte client-side por prefixo `YYYY-MM` quando o endpoint não aceita `mes`/`ano`; refetch com `params: { mes, ano }` quando aceita. Nenhum consumidor mantém seletor de mês próprio — dois seletores na mesma tela divergem e o usuário não sabe qual vale.

### [2026-09-13] Padrão: `isAuthenticated` considera a expiração do JWT (L-5)
**O que é**: o `AuthContext` lê o `exp` do payload do access token (base64url → base64 → `atob`) para decidir se a sessão local ainda faz sentido. Token ilegível ou sem `exp` numérico conta como expirado (fail-closed). Access token vencido **com** refresh token no `localStorage` continua sendo sessão válida — o interceptor do `api.js` renova no primeiro 401 (ADR-029). Vencido **e** sem refresh: o token é descartado no carregamento, sem gastar uma ida ao `/auth/me`.
**Expiração com a tela parada (F-110, PR #48)**: um timer agendado para o `exp` do access token (em fatias de até 2^31−1 ms, o teto do `setTimeout`) desloga sem depender de nova renderização, e o storage é relido em `visibilitychange` e `focus`. Com refresh token no `localStorage` o timer não desloga nem renova antes da hora: a renovação continua no primeiro 401 (ADR-029).
**Limite**: essa leitura não verifica assinatura (papel do backend).
**Onde**: [AuthContext.jsx](src/contexts/AuthContext.jsx) (`272f8c1`).

### [2026-09-13] Padrão: `X-Frame-Options: DENY` como fallback de `frame-ancestors` (M-5, M-6)
**O que é**: o `vercel.json` envia a CSP com `frame-ancestors 'none'` **e** `X-Frame-Options: DENY`. O primeiro é o controle moderno; o segundo cobre navegador que não honra `frame-ancestors`. Os dois headers dizem a mesma coisa, então não há conflito.
**Onde**: [vercel.json](vercel.json), pinado por [cspConfig.test.js](src/__tests__/cspConfig.test.js) (`8b446aa`) — mudar um header sem mudar o teste falha a suíte.

### [2026-10-15] Protocolo de Correção de Bug
**Contexto**: código escrito por IA tende a repetir o mesmo defeito em vários pontos, e um fix feito só no sintoma deixa os irmãos quebrados. Vale para todo fix de bug, nos dois repos.
1. **Teste vermelho primeiro**: reproduzir o bug num teste que falha *antes* do fix e rodá-lo para ver falhar pelo motivo certo. Fix sem teste vermelho prévio não conta.
2. **Varredura da classe inteira**: `grep` por todo outro ponto com o mesmo padrão (ex.: `new Date()`, `YearMonth.parse`); corrigir todos ou registrar os que ficaram de fora. Bug quase nunca é único.
3. **Asserção de valor exato**: asserir o valor esperado literal (`toBe('2026-07')`), nunca só "não lançou" / `toBeTruthy` / `toBeDefined`.
4. **Nome e tag**: backend `@Tag("regression")` + método `regressao_<id>_<sintoma>`; frontend `describe('regressão: <sintoma>')`. Permite rodar e contar as regressões.
5. **Property test quando couber**: se o bug é de domínio amplo (datas, dinheiro, parsing), acrescentar propriedade (jqwik / fast-check) em vez de só o exemplo que quebrou.
6. **Mutation quando couber**: no backend, rodar PIT sobre a classe corrigida e confirmar que o teste novo mata o mutante da linha do fix.
7. **Conteúdo do PR**: sintoma, causa raiz, o teste vermelho, o resultado da varredura (passo 2) e o que ficou fora.
8. **Proibido**: apagar ou afrouxar asserção, `skip`/`xit` para passar; "consertar" o teste em vez do código sem justificar; mascarar com `pointerEvents`/timeout/retry (ver o erro de 2026-08-31); corrigir só o chamador quando a causa está num helper compartilhado.

### [2026-10-09] Padrão: cherry-pick de copy de branch antiga — a main manda no texto de conformidade
**Contexto**: o commit 4b564f6 (branch `claude/landing-page-copy-829ac6`, nunca mergeada) conflitou com a main no stat de conformidade da `LandingPage.jsx`: a main já tinha "Dados protegidos" / "Dados tratados em conformidade com a LGPD." (sem "100%"), a branch antiga ainda afirmava "100% em conformidade".
**Regra**: em conflito de copy jurídica/de conformidade, vence a main — ela já passou pela revisão de compliance; a branch parada só contribui com o que é novo e independente (siglas por extenso, copy de feature).
**Sigla por extenso**: expandir apenas na primeira menção que sobrar na ordem de renderização da página, sem repetir. Aqui, o stat manteve "LGPD" e a expansão foi para a seção de segurança; o FAQ ficou com a sigla.
**Como travar**: teste que conta ocorrências (`getAllByText(/Lei Geral de Proteção de Dados \(LGPD\)/)` com `toHaveLength(1)`) e `queryByText(/100% em conformidade/i)` ausente. Cuidado: asserção `/100%/` solta casa com "100% virtuais" da seção de segurança.
**Onde**: [LandingPage.jsx](src/pages/LandingPage.jsx), PR #4.

### [2026-11-06] Padrão: ícones provisórios do Pondero são gerados por código
**O que é**: favicon (`public/favicon.svg`), ícones do PWA e `apple-touch-icon` são o "P" do Pondero gerado por [generate-icons.js](scripts/generate-icons.js) (path SVG com as cores do tema escuro, rasterizado com `sharp`; o "P" é path, não `<text>`, para não depender de fonte instalada).
**Regra**: para mudar o ícone, editar o script e rodar `node scripts/generate-icons.js` — nunca trocar os PNGs à mão. O ícone de 512 é `maskable`: o "P" tem de ficar dentro da zona segura. Quando houver logo oficial, é o script (ou os arquivos) que sai.
**Travado por**: `identidadeVisual.test.js`.

### [2026-11-06] Padrão: feature flag em `src/config/features.js`
**O que é**: funcionalidade escondida até ficar pronta tem uma constante em [features.js](src/config/features.js) (hoje `COMPARTILHAMENTO_HABILITADO = false`), com o passo de reversão em comentário no próprio arquivo.
**Como testar**: a landing monta a lista de cards no carregamento do módulo, então o teste do estado oposto usa `vi.resetModules()` + `vi.doMock('../config/features', ...)` + `import()` dinâmico do componente. Trocar a flag não reexecuta o módulo já importado.
**Travado por**: `compartilhamentoOculto.test.jsx`.

### [2026-10-29] Padrão: SEO por rota em SPA sem prerender (`data-seo-default`)
**O que é**: o `<Seo>` ([Seo.jsx](src/components/Seo.jsx)) emite `<title>`, description, og/twitter e canonical por rota com as tags nativas do React 19. As tags padrão do `index.html` levam `data-seo-default`; o `<Seo>` as remove do `<head>` enquanto há algum montado (contador de módulo) e as devolve quando o último desmonta. Rotas sem `<Seo>` (área logada) mantêm o título/description padrão.
**Regra**: canonical e `og:url` NÃO vão no `index.html`. A Vercel serve o mesmo HTML para toda rota, então um canonical "/" no HTML bruto contradiz o de `/privacidade` etc. Páginas `noindex` omitem canonical e `og:url`.
**Limite**: sem prerender, crawlers sem JS veem só os metadados da home em qualquer rota. Só o prerender resolve.
**Travado por**: `seoPorRota.test.jsx` e `seoEstatico.test.js`.
**Logo no JSON-LD**: `Organization` fica sem `logo` enquanto não houver logo oficial da Pondero (`/icons/pwa-512x512.png` é o ícone provisório "P" do Pondero, gerado por `scripts/generate-icons.js` — não é logo oficial).

### [2026-11-14] Padrão: prints de PR via Playwright + harness local, publicados em branch órfã
**O que é**: telas que dependem de backend (checkout, retorno do pagamento, assinatura) são fotografadas com um script Playwright contra um harness local (`preview-*.html` + `src/preview*.jsx`) que mocka a API por cenário (`?cenario=...&ir=...`), em 390/1366/1920 px.
**Regra**: o harness **nunca** é commitado — é recriado quando precisa e apagado depois. Os PNGs vão para uma branch órfã `pr-assets/<tema>` (fora do histórico do `main`) e o corpo do PR os referencia por `raw.githubusercontent.com/<owner>/<repo>/pr-assets/<tema>/<arquivo>.png`. Reenviar prints = commit novo na mesma branch órfã; as URLs não mudam.

### [2026-11-14] Padrão: funcionalidade com chave dupla (constante do frontend + flag do backend)
**O que é**: os pagamentos (ADR-073) só aparecem com `PAGAMENTOS_HABILITADOS === true` em [features.js](src/config/features.js) **e** `GET /api/features` → `pagamentos === true` (flag global + allowlist por usuário). [usePagamentosHabilitados.js](src/hooks/usePagamentosHabilitados.js) devolve `null` enquanto consulta, e falha na consulta conta como `false`. A constante é o kill switch: `false` esconde tudo sem nem chamar o backend.
**Regra**: tela, rota e seção usam o mesmo hook. Rota protegida por gate fica **dentro** da `ProtectedRoute` (o `/features` exige sessão) e mostra loader enquanto `null`. Preço só vem do backend (`/plano/assinatura/ofertas`): não há valor fixo no frontend. Com as ofertas falhando, carregando ou no modo e-mail, os planos aparecem sem preço e sem botão ativo.
**Cancelamento (fortunai#67)**: `POST /plano/assinatura/cancelar {solicitarReembolso}` devolve 200 com o mesmo DTO do GET (usar a resposta, sem reler). 404 fecha o diálogo e relê; 409 `REEMBOLSO_INDISPONIVEL` tira o reembolso e deixa só o cancelamento simples; 502 mantém o diálogo ("nada foi alterado"); `CANCELADA` + `reembolsoEmProcessamento` = "reembolso em processamento".
**Travado por**: `usePagamentosHabilitados.test.js`, `PlanoPagePagamentos.test.jsx`, `ConfiguracoesPage.test.jsx`, `AssinaturaStatus.test.jsx`.
## Erros Conhecidos e Como Evitá-los

### [2026-07-19] Erro: heading aninhado em DialogTitle (React 19)
**O que aconteceu**: `Typography variant="h6"` usado dentro de `DialogTitle` do MUI gera `<h6>` dentro do `<h2>` que o `DialogTitle` já renderiza. React 19 loga isso como erro de hidratação no console ("In HTML, <h6> cannot be a child of <h2>").
**Por que**: o `variant` do `Typography` define a tag HTML por padrão (h6 → `<h6>`), e o `DialogTitle` já é semanticamente um `<h2>`.
**Como prevenir**: sempre que usar `Typography` dentro de `DialogTitle`, definir `component="span"` (ou `div`) explicitamente, mantendo o `variant` apenas para o estilo visual.
**Exemplo**: `<Typography variant="h6" component="span">Título</Typography>` — corrigido em [ConsentimentoModal.jsx](src/components/ConsentimentoModal.jsx) e [ExclusaoContaModal.jsx](src/components/ExclusaoContaModal.jsx).
**Varredura feita**: `grep -rn -B3 'Typography variant="h6"' src --include="*.jsx" | grep -i dialogtitle` — esses eram os dois únicos casos no projeto.

### [2026-08-31] Erro: z-index ignorado em `position: static` — mascarado com `pointerEvents: 'none'`
**O que aconteceu**: o tooltip do `TutorialOnboarding` ficava atrás do overlay e inclicável. O fix anterior (`09fd706`) adicionou `pointerEvents: 'none'` nos painéis do scrim só para destravar um E2E — mascarou a causa raiz e destruiu a modalidade: com o scrim transparente a cliques, o app inteiro seguia operável por trás do tutorial.
**Por que**: `useState({})` para o estilo do tooltip + um `useEffect` com `if (!targetRect) return` faziam `position` nunca ser definido. Em elemento `position: static` o `z-index` **é ignorado** — o tooltip afundava para trás do overlay (`fixed`, z-index 10000).
**Como prevenir**: (1) todo estilo posicional guardado em estado deve **nascer** com `position` definido no valor inicial, nunca `{}`; um early return não pode ser o único caminho que decide se o elemento é posicionado. (2) **Sinal de alerta**: se o fix de um E2E é "desligar a interatividade de um elemento", ele quase certamente está mascarando um bug de stacking/layout — investigar antes de aceitar.
**Padrão adotado**: overlay modal só é modal se o scrim **capturar** clique. A saída (foco, teclado) é responsabilidade do diálogo — `role="dialog"`, `aria-modal`, focus trap, `Escape` — nunca de um scrim furado. Exceção legítima: elementos puramente decorativos sobre o alvo (o anel de destaque) mantêm `pointerEvents: 'none'`, senão engolem o clique no próprio alvo.
**Bônus**: geometria calculada por instância vai em `style`, não em `sx` — evita gerar classe nova do emotion a cada reposicionamento, e em jsdom o `getComputedStyle` passa a devolver `fixed` de forma determinística. Corrigido em [TutorialOnboarding.jsx](src/components/onboarding/TutorialOnboarding.jsx) (`9e2aa4e`).

### [2026-09-10] Erro: `spacing: 4` do tema como armadilha silenciosa de layout
**O que aconteceu**: na aba Configurações, a foto de perfil encostava no nome. `<Stack direction="row" spacing={2}>` entre o avatar de 72px e o bloco de texto rendia **8px**, não os 16px que o autor esperava — e o botão de câmera (24px, `bottom: 0; right: 0`, sem offset nem anel de recorte) invadia esse vão. O mesmo halving comprimia a página inteira (`pt: 3` = 12px, `p: { xs: 2, md: 3 }` = 8/12px).
**Por que**: `src/theme.js` define `spacing: 4` (base de 4px), não os 8px padrão do MUI. Componente escrito antes dessa definição — ou por quem assume o default do MUI — fica com **todos** os espaçamentos silenciosamente pela metade. Não gera erro nem warning; o sintoma é só um layout apertado que parece descuido de CSS.
**Como prevenir**: em layout estrutural (cards, blocos de identidade, gaps entre regiões da página), declarar espaço em **px explícito** (`gap: '24px'`), nunca em múltiplos de `spacing`. Reservar a escala de `spacing` para ajuste fino dentro de um componente já calibrado. Ao tocar um arquivo antigo, conferir se ele nasceu antes do redesign Pondero.
**Exemplo**: `<Stack direction="row" spacing={2}>` (8px neste tema) → `<Box sx={{ display: 'flex', gap: { xs: '18px', sm: '24px' } }}>`. Corrigido em [Configuracoes.jsx](src/pages/Configuracoes.jsx) (`e9467c8`), com comentário no topo do arquivo explicando a armadilha.
**Relação com o padrão de tokens (acima)**: complementa o "Limite conhecido" da disciplina de tokens — um componente token-only herda **cor** de graça através de um redesign, mas **não herda calibração de espaçamento**: a escala de `spacing` também é token, e mudar a base dela reescala tudo sem que ninguém perceba.

### [2026-09-11] Erro: `useAuth()` devolve `null` em teste de componente que lê o usuário
**O que aconteceu**: um componente novo do Orçamento passou a ler `const { user } = useAuth()` para buscar as categorias já usadas (`/orcamento/categorias/{userId}`). Os testes renderizam o componente sob `ThemeProvider` + contextos de domínio, mas **sem** o `AuthProvider` — fora do provider o contexto devolve o valor default (`null`) e a desestruturação quebra o render inteiro, com erro que não menciona autenticação.
**Como prevenir**: todo teste de componente que lê o usuário — direto ou através de um filho — precisa de `vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-123' } }) }))`. Envolver com o `AuthProvider` real é pior: puxa a chamada de sessão e acopla o teste ao fluxo de auth.
**Detalhe que custa tempo**: o id mockado precisa casar com as URLs roteadas no mock do `api` (`/orcamento/categorias/user-123`) — senão o mock cai no `reject` de "url inesperada" e o sintoma aparece como falha de rede, não como contexto ausente.

### [2026-09-12] Payload curl com acento retorna 400 no Git Bash do Windows
**O que aconteceu**: 4 de 7 seeds de transação falharam com HTTP 400; todas as falhas tinham categoria acentuada (`Alimentação`, `Salário`, `Saúde`), todas as ASCII passaram.
**Por que**: encoding do payload no Git Bash sobre Windows, não defeito da aplicação.
**Como prevenir**: usar ASCII em payload de seed via curl nesse ambiente, ou enviar o corpo por arquivo com `--data-binary @arquivo` gravado em UTF-8.

### [2026-09-13] Erro: filtrar a saída colorida do Vitest dá falso vazio
**O que aconteceu**: um filtro de texto sobre a saída do `npx vitest run` não encontrava a linha de resumo, e a suíte parecia não ter terminado.
**Por que**: o Vitest colore a saída com códigos ANSI, que ficam entre as palavras da linha de resumo — o texto visível não é o texto que o filtro recebe.
**Como prevenir**: remover as cores antes de filtrar, com `sed 's/\x1b\[[0-9;]*m//g'`, e só depois procurar a linha `Test Files` / `Tests`.

### [2026-09-13, revisto em 2026-12-22] Terminador de linha: o repositório guarda LF, a cópia local pode estar em CRLF
**O que é**: no repositório o `AuthContext.jsx` (e os demais arquivos de texto) é LF; a cópia de trabalho no Windows aparece em CRLF por causa do `* text=auto` com `core.autocrlf`. A nota antiga ("`AuthContext.jsx` usa CRLF") olhava só a cópia local.
**Como prevenir**: conferir o terminador no índice com `git ls-files --eol <arquivo>` (deve mostrar `i/lf`), não no arquivo da pasta. Não usar `git cat-file -p … | grep -c $'\r'`: no Git Bash essa checagem deu falso positivo no próprio CLAUDE.md (contou as 299 linhas de um blob sem nenhum CR). Depois de editar por script, validar com `git diff --stat` que só as linhas pretendidas mudaram.
**Armadilha**: o `sed -i` do Git Bash regrava um arquivo CRLF como LF. Para edição por script, usar um `.py` que lê e grava com `newline=''`, ou a ferramenta Edit.

### [2026-09-18] Erro: guard de "sem script inline" reprova o JSON-LD
**O que aconteceu**: o `cspConfig.test.js` reprova qualquer `<script>` sem `src`, e o JSON-LD exigido para SEO é justamente um script inline.
**Como prevenir**: o guard ignora só `type="application/ld+json"`, que é dado e não executa. Qualquer outro script inline continua barrado, e o CSP não ganha `unsafe-inline`. Regra geral: ao adicionar tag nova em `index.html`, rodar `cspConfig.test.js` antes de commitar.

### [2026-11-06] Erro: arquivo estático em `public/` não lê a feature flag
**O que aconteceu**: ao esconder o "Orçamento a dois", a flag tirou o card da landing, mas `public/llms.txt` — estático — continuaria anunciando a função a crawlers e a assistentes de IA.
**Como prevenir**: esconder funcionalidade = editar a flag **e** varrer `public/` (`llms.txt`, sitemap, textos legais) atrás da menção. O comentário de [features.js](src/config/features.js) lista a linha a recolocar na reversão; `compartilhamentoOculto.test.jsx` lê o `llms.txt` com `?raw` e falha se a menção voltar.

### [2026-11-06] Erro: política de privacidade descrevendo infraestrutura que já não existe
**O que aconteceu**: o rascunho listava Render e Neon como operadores e prometia "logs por até 90 dias". Render/Neon estão desativados desde 10/09/2026; o 90 dias nunca foi definido.
**Infraestrutura real**: backend e PostgreSQL em servidor próprio do controlador, no Brasil; tráfego pela Cloudflare (proxy/túnel); site na Vercel. Retenção de logs técnicos **sem prazo prometido** até o responsável definir.
**Como prevenir**: ao tocar `public/politica-de-privacidade.md`, conferir cada operador citado contra a infraestrutura de "Estado Atual" e não prometer prazo/garantia que o código não implementa (criptografia em repouso, retenção). Travado por `politicaPrivacidadeConteudo.test.js`. Pendente de revisão jurídica: transferência internacional (LGPD art. 33) por Cloudflare/Vercel/Google e nova versão/consentimento.

### [2026-11-14] Erro: teste de polling com fake timers avança só um intervalo
**O que aconteceu**: o `CheckoutRetorno` relê o status da assinatura em intervalos até sair de `PENDENTE`. O teste com `vi.useFakeTimers()` avançava o relógio de várias tentativas de uma vez e a tela só via a primeira; e o efeito, sem `tentativas` nas dependências, não reagendava a próxima leitura.
**Por que**: cada leitura resolve uma promise e dispara um novo render, que é quem agenda o próximo `setTimeout`. Avançar N intervalos num único passo não dá ao React a chance de agendar os timers seguintes.
**Como prevenir**: no teste, um `await act(() => vi.advanceTimersByTimeAsync(INTERVALO))` **por intervalo**. No componente, o efeito de polling depende do contador (`tentativas`) para reagendar a cada rodada, e o limite de tentativas é asserido com valor exato.

### [2026-12-13] Erro: tela quebra para quem tinha a versão anterior aberta depois de um deploy (F-108)
**O que aconteceu**: depois do deploy do #25, quem estava com a versão anterior caiu no "Algo deu errado" em `/questionario` ("Failed to fetch dynamically imported module" + "Expected a JavaScript module script but the server responded with text/html").
**Por que**: o rewrite do SPA no `vercel.json` servia `index.html` com status 200 para qualquer `/assets/*` que não existisse mais, e o código antigo pedia arquivos de tela com hash que o deploy novo já tinha trocado.
**Como prevenir**: (1) o rewrite do SPA exclui `/assets/` (`/((?!assets/).*)`), e `/^\/assets\//` fica no `navigateFallbackDenylist` do service worker; (2) os headers do `vercel.json` também valem para o 404, então nunca pôr `immutable` num caminho que pode dar 404; (3) todo `lazy` passa por `lazyComRetry` ([lazyComRetry.js](src/utils/lazyComRetry.js)), que recarrega a página uma vez; a guarda contra loop é um horário no `sessionStorage` com janela contada a partir do recarregamento (60 s, para cobrir carga lenta), nunca um flag apagado no sucesso.
**Travado por**: `lazyComRetry.test.jsx` (conta os `import(` do `App.jsx` contra os `lazyComRetry(() => import(`), `deployCache.test.js` e `navigateFallbackDenylist.test.js`.

### [2026-12-23] Erro: token de outro usuário no storage (F-115, PR #54)
**O que aconteceu**: com duas abas abertas, o login de outra conta numa delas gravava o token de B no `localStorage`; a outra aba seguia com o usuário A em memória e, se o `/auth/me` falhasse, o `.catch` apagava o token que a outra aba acabara de gravar.
**Como prevenir**: (1) token com outro `sub` = recarregar a página, nunca adotar; todos os caminhos (evento `storage`, `focus`, volta tardia do `/auth/me`) passam por uma guarda única num `useRef` (`reload()` não descarrega na hora, e dois caminhos recarregariam duas vezes). (2) O `.catch` relê o storage antes de apagar: se o token é de outro `sub`, recarrega e sai sem apagar. (3) Testar também o caminho **normal** do `.catch` (falha de rede com o token desta aba): apaga o token e não recarrega. Sem esse teste, um mutante que recarrega em toda falha põe o app em loop offline.
**Onde**: [AuthContext.jsx](src/contexts/AuthContext.jsx), travado por `AuthContext.test.jsx`.

### [2026-12-23] Erro: mock de chunk com getter não exercita o `lazyComRetry` (F-113, PR #55)
**O que aconteceu**: o primeiro teste do ErrorBoundary por rota simulava o chunk que falta com um getter que lançava. O `import()` não rejeitava, o `lazyComRetry` nunca rodava e o teste passava sem provar nada.
**Como prevenir**: simular a falha de chunk com um `import()` que **rejeita**, com a guarda do `sessionStorage` gravada pelo teste; conferir que apagar a linha da guarda faz o teste falhar. O `Layout` renderiza dois menus laterais (mobile e desktop), então a busca pelo item do menu usa `getAllBy...().at(0)`.

### [2026-12-23] Erro: limpeza de worktrees que só olhou `.claude/worktrees`
**O que aconteceu**: o script de limpeza do disco listou só `.claude/worktrees` e deixou 17 worktrees de fora (em `finassistant-frontend-worktrees` e em outras pastas). Um worktree antigo removido deixou para trás uma pasta com só a junção `node_modules`, e o `git worktree remove` acusou "Directory not empty".
**Como prevenir**: o inventário começa por `git worktree list --porcelain`, nunca por uma pasta. Antes de remover, arquivar o que não foi mergeado numa branch `wip/<nome>` com push conferido (`ls-remote` igual ao `HEAD`). Sobra de junção sai com `[System.IO.Directory]::Delete(caminho)` (não recursivo), nunca `rm -rf` em junção.

## Configurações do Ambiente

### [2026-11-14] Suíte completa: `--maxWorkers=1 --pool=forks`, sem mexer em nada durante a execução
Com 16 GB, a suíte cheia em paralelo arrisca falta de memória e falso vermelho. Rodar pelo Bash em background com `npx vitest run --maxWorkers=1 --pool=forks --exclude 'finassistant-frontend/**' --exclude '.claude/**'` (~19 min). Se `compartilhamentoOculto.test.jsx` estourar o tempo sob carga, rodá-lo sozinho (usa `vi.resetModules` + import dinâmico, sensível a lentidão).
**Regra**: nunca alterar flag (`features.js`) ou arquivo de código enquanto a suíte roda — os arquivos que ainda não executaram pegam o estado novo e o resultado mistura duas versões do código.

### Vitest no Windows: timeout de forks com suíte completa
`npx vitest run` rodando a suíte inteira pode falhar em ~11 arquivos com "[vitest-pool]: Failed to start forks worker" / "Timeout waiting for worker to respond", por pressão de recursos ao subir muitos workers em paralelo. Os testes em si não têm relação com o erro — reexecutar os arquivos afetados com `--maxWorkers=1` resolve. Considerar fixar `test.maxWorkers` (ou `poolOptions.forks.maxForks`) no `vitest.config` se o problema persistir.
**Atenção ao contar testes**: uma execução com forks falhando reporta um total PARCIAL (ex.: 273) sem falhar visivelmente. Sempre conferir o número de arquivos (`Test Files X passed (X)`) — se o total de arquivos for menor que o esperado, a contagem de testes está incompleta.
**Complemento — rodar pelo Bash não funciona neste ambiente**: `npx vitest run` disparado pela ferramenta Bash (Git Bash) estoura o tempo limite sem devolver saída, mesmo quando a suíte de fato roda. Pelo PowerShell a mesma suíte completa termina normalmente. Rodar sempre pelo PowerShell e no MESMO comando do `Set-Location` da worktree (`Set-Location <worktree>; npx vitest run`) — o cwd do PowerShell é redefinido a cada chamada.
**[2026-09-13] Atualização**: pelo Bash **em background** (`run_in_background`) a suíte completa terminou normalmente — 95 arquivos, 703 testes. O que estoura é a execução em primeiro plano. Duas condições: passar `--exclude 'finassistant-frontend/**'` (há um gitlink `finassistant-frontend` dentro do repo que o Vitest tentaria varrer) e, em worktree ou clone novo, rodar `npm ci` antes — com `node_modules` vazio a suíte falha por import, não por teste.

### E2E de auth/tutorial vs. rate limiter local do backend
O `RateLimitingFilter` do backend limita `POST /api/auth/registrar` a **5 por hora por IP** (`REGISTRAR_MAX`) e `POST /api/auth/login` a 10/min, com buckets Bucket4j **em memória** (Caffeine). Uma rodada de `e2e/tutorial.spec.ts` consome 4 registros (1 do `globalSetup` + 3 cenários), então **duas rodadas seguidas na mesma hora falham por design**, não por regressão.
**Como se manifesta**: a falha nem sempre é um 429 legível. O 429 vem no `registrar`, mas se o estouro pegar o `login`, o `token` chega vazio e o erro que aparece é um **403 no `/api/conta/consentimento`** — sintoma a três saltos da causa.
**O que fazer**: reiniciar o backend zera os buckets (são em memória) — é o caminho rápido, não esperar a janela de 1h.
**Pré-requisitos de uma rodada E2E local**: Docker + `finassistant-db` na porta **5439**, backend dev na 3333, Vite na 5173 (o `webServer` do Playwright reusa um Vite já de pé fora do CI). Sempre fixar `PLAYWRIGHT_API_URL=http://localhost:3333` e `PLAYWRIGHT_BASE_URL=http://localhost:5173` explicitamente — há default silencioso apontando para produção em `smoke.spec.ts`, o mesmo formato de falha do incidente do smoke test.
**Falso alarme conhecido**: `/actuator/health` responde **503** em dev por causa do health indicator de mail (não há SMTP local). Não indica backend quebrado — validar com `POST /api/auth/registrar` (201) ou `login` (200/401).

### Commit com mensagem multi-linha no PowerShell 5.1: sempre `git commit -F <arquivo>`
**O que acontece**: uma here-string de aspas duplas (`@"..."@`) passada para `git commit -m` no PowerShell 5.1 é quebrada em vários argumentos — o commit sai com a mensagem deformada e sem as linhas seguintes, inclusive o `Co-Authored-By`.
**Como prevenir**: escrever a mensagem num arquivo (no diretório de scratchpad, nunca no repo) e commitar com `git commit -F <arquivo>`. Mesma regra para `gh pr create --body-file`.
**Se já commitou errado**: `git reset --soft HEAD~1; git reset` e recommitar com `-F` — nada do working tree se perde.
**Quirk irmão, mesmo shell**: `npx eslint $(git diff --name-only <base>)` vira UM argumento só e falha com "No files matching the pattern". A forma correta é splatting: `$f = git diff --name-only <base>; npx eslint @f`.

### [2026-10-29] Vitest no Windows: `--pool=forks` contra "Failed to start ... worker"
O pool padrão às vezes falha ao subir workers com a suíte cheia. Rodar com `--maxWorkers=2 --pool=forks` (ou `--maxWorkers=1` nos arquivos afetados) resolve. Suíte completa: `--exclude 'finassistant-frontend/**' --exclude '.claude/**'`. Durou ~9 min em worktree.

### [2026-10-29] Mensagem de commit sem BOM no PowerShell 5.1
`Set-Content -Encoding utf8` e a ferramenta Write podem gravar BOM no arquivo da mensagem; o `git commit -F` então começa o assunto com `U+FEFF`. Gravar com `[System.IO.File]::WriteAllText($f, $txt, (New-Object System.Text.UTF8Encoding $false))` ou limpar com `sed -i '1s/^\xEF\xBB\xBF//'`. Complementa a regra de `git commit -F`.
### SW e arquivos estáticos de SEO
O `navigateFallback` do Workbox serviria `index.html` para `/robots.txt`, `/sitemap.xml` e `/llms.txt`. O denylist em `vite.config.js` (`navigateFallbackDenylist`) impede isso; todo novo arquivo estático na raiz de `public/` precisa entrar nele.

### [2026-10-15] gitleaks-action@v3: baseline não documentada para a action
A `gitleaks/gitleaks-action@v3` aceita `GITLEAKS_CONFIG` e `GITLEAKS_ENABLE_*` por env; a documentação da *action* **não** descreve baseline. O CLI tem `--baseline-path`, e o `.gitleaksignore` (fingerprint `commit:arquivo:regra:linha`, recurso experimental) cobre achados antigos.
**Não confirmado**: se a action repassa `--baseline-path`. Validar numa branch descartável antes de contar com baseline no CI.

### [2026-10-15] `@fast-check/vitest`: conferir o peer antes de subir o Vitest
`@fast-check/vitest` suporta Vitest `^4`. O Vitest 5 saiu em set/2026 — antes de atualizar o Vitest, conferir se o peer do `@fast-check/vitest` já cobre a 5; senão o `npm ci` quebra por ERESOLVE.

### [2026-10-09] Domínio canônico é `www.pondero.com.br`
O apex `pondero.com.br` responde 308 para `www`. Canonical, `og:*`, JSON-LD, sitemap, robots e llms.txt devem usar `https://www.pondero.com.br`. E-mails `@pondero.com.br` e a API (`api.pondero.com.br`) não mudam. Ao criar URL pública nova, conferir com `grep -rE "https?://pondero\.com\.br" src public index.html`.

## Regras de Negócio

### Uso do limite por categoria só existe para o mês corrente
`GET /orcamento/limites/progresso` devolve o progresso dos limites **do mês corrente** — não aceita parâmetro de mês/ano. Por isso o painel do cartão só mostra o consumo do limite quando o mês selecionado é o mês atual: em qualquer outro mês o número seria do mês errado, e exibi-lo é pior que omiti-lo. O bloco sumir ao navegar para outro mês é comportamento esperado, não bug.

## 📝 Changelog do CLAUDE.md
- 2026-07-19: adicionadas seções "Erros Conhecidos" e "Configurações do Ambiente" (heading aninhado em DialogTitle; timeout de forks do Vitest); corrigida a contagem de testes em "Estado Atual" para os números reais medidos em clone limpo (958 backend / 441 frontend).
- 2026-08-31: registrado o erro de `z-index` em `position: static` mascarado por `pointerEvents: 'none'` (tutorial de onboarding) e os pré-requisitos/rate limiter do E2E local de auth e tutorial.
- 2026-09-01: adicionada a seção "Padrões do Projeto" com a métrica de viabilidade de merge de branch órfã (contam os commits que tocaram os arquivos-alvo, não o total do `main`) e a disciplina de tokens como prazo de validade de trabalho paralelo — lições do merge do seletor de mês do Orçamento sobre o redesign Pondero.
- 2026-09-10: registrado em "Erros Conhecidos" o `spacing: 4` do tema como armadilha silenciosa de layout (foto de perfil colada no nome em Configurações) — espaçamento estrutural em px explícito, não em múltiplos de `spacing`.
- 2026-09-12: registrados em "Próximos passos pendentes" os dois itens de backlog abertos pela propagação do mês de referência para `ListaTransacoes` e `CalendarioGastosCard` — paginação/filtro de backend em `/orcamento/transacoes/{id}` (o recorte mensal é client-side por decisão consciente) e a dívida de "skeleton total" no `GastosPorCategoriaChart` já mergeado.
- 2026-09-12: registrados em "Próximos passos pendentes" os achados fora de escopo do teste manual da propagação do mês — seletor próprio de mês/ano da seção "Exportar Relatórios" e `useComparativoMensal` fixo no mês corrente, ambos divergindo do `MesOrcamentoContext`.
- 2026-09-12: registrados em "Padrões do Projeto" a propagação do mês de referência para os consumidores do painel de Orçamento (contexto com guarda + fallback `hojeLocal()`, nenhum seletor de mês próprio) e em "Erros Conhecidos" o 400 de payload curl com acento no Git Bash do Windows.
- 2026-09-11: registrados o mock obrigatório de `AuthContext` em teste de componente que lê o usuário, o `git commit -F` como única forma segura de mensagem multi-linha no PowerShell 5.1 (+ splatting do eslint), o complemento de que a suíte Vitest só termina pelo PowerShell neste ambiente Windows, e a nova seção "Regras de Negócio" com a limitação de mês corrente do `/orcamento/limites/progresso` — lições da branch `feat/painel-cartao-novo-gasto`.
- 2026-09-13: remediação da auditoria Antigravity — contagem de testes em "Estado Atual" atualizada (1278+33 backend / 703 frontend); padrões do L-5 (expiração do JWT no `AuthContext`) e do M-5/M-6 (`X-Frame-Options` como fallback de `frame-ancestors`); erros de filtro sobre saída ANSI do Vitest e de CRLF no `AuthContext.jsx`; suíte Vitest pelo Bash em background com `--exclude` do gitlink.
- 2026-09-18: registrados em "Erros Conhecidos" o guard de script inline vs. JSON-LD e em "Configurações do Ambiente" o denylist do Workbox para arquivos estáticos de SEO — lições da branch `claude/pondero-seo-compliance` (itens a-f; GA/Clarity ainda pendentes).
- 2026-10-09: CI sem job de deploy (Vercel Git integration cuida do deploy) e domínio canônico alinhado para `www.pondero.com.br` — PR #3.
- 2026-10-09: registrado em "Padrões do Projeto" o cherry-pick de copy de branch antiga (a main manda no texto de conformidade; sigla por extenso só na primeira menção restante, travada por teste) — lição do PR #4.
- 2026-10-15: auditoria da estratégia de testes — registrados o "Protocolo de Correção de Bug" em "Padrões do Projeto", as Faixas 1 e 2 em "Próximos passos pendentes" (lint em arquivos alterados, Dependabot com limite e grupos, gitleaks com baseline, Schemathesis na Faixa 2 por causa do springdoc) e, em "Configurações do Ambiente", as notas do `gitleaks-action@v3` e do peer do `@fast-check/vitest`.
- 2026-10-29: PR #14 (SEO por rota) — registrados o padrão data-seo-default com canonical/og:url fora do index.html, --pool=forks no Vitest e o cuidado com BOM em mensagem de commit.
- 2026-11-06: identidade visual provisória — favicon, ícones do PWA e apple-touch-icon agora são o "P" do Pondero gerado por `scripts/generate-icons.js` (tokens de `theme.js`); `vite.svg` removido; travado por `identidadeVisual.test.js`.
- 2026-11-06: rodada branding/privacidade (PRs #18–#21) — registrados em "Padrões do Projeto" os ícones gerados por `scripts/generate-icons.js` e a feature flag de `features.js` (como testar com `vi.resetModules` + `vi.doMock`), e em "Erros Conhecidos" o arquivo estático que não lê a flag (`llms.txt`) e a política de privacidade com infraestrutura desatualizada.
- 2026-11-14: cobrança Premium (ADR-073 Fase C, PR #25, contrato do fortunai#66) — registrados em "Padrões do Projeto" os prints de PR via harness local + branch órfã `pr-assets/<tema>` e a chave dupla (constante + `/api/features`) dos pagamentos; em "Erros Conhecidos" o polling com fake timers (um `act` por intervalo, `tentativas` nas dependências); em "Configurações do Ambiente" a suíte completa com `--maxWorkers=1 --pool=forks` sem mexer em código durante a execução.
- 2026-12-13: F-108 (PR #42) — registrado em "Erros Conhecidos" o arquivo de tela que falta depois de um deploy (rewrite do SPA sem `/assets/`, sem `immutable` em caminho que pode dar 404, guarda de recarregamento por horário com janela).
- 2026-12-23: registrados em "Erros Conhecidos" o token de outro usuário no storage (F-115: guarda única de reload, `.catch` que não apaga o token da outra aba, teste do caminho normal), o mock de chunk com getter que não exercita o `lazyComRetry` (F-113) e a limpeza de worktrees que tem de partir de `git worktree list --porcelain`.
- 2026-12-22: nota L-5 atualizada com o timer de expiração do F-110 (PR #48); nota do CRLF corrigida (o repositório guarda LF, só a cópia local fica em CRLF) e aviso do `sed -i` do Git Bash.
