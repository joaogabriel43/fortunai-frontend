# QUADRO — Gerência do Frontend (Pondero)

Atualizado em 2026-12-13. Mantido pelo gerente do frontend; só este arquivo é mergeado sem pedir.

## Portões (param e esperam o João)

- Merge de PR com código: só com "pode mergear o #N"; depois conferir o deploy da Vercel.
- Flags que liberam função, textos legais, preços e dado pessoal do João: nunca sem pedido explícito.
- Decisão de produto não coberta: opção mais conservadora como provisória, registrada aqui.

## Regra de modelos (João, 2026-11-29)

- Gerente: opus.
- Implementador: fable só para autenticação, dinheiro ou redesenho visual grande; opus para o resto; sonnet para tarefa mecânica.
- Revisor: sempre opus, em contexto limpo.

## PRs abertos

| PR | Tema | Branch | CI | Prints | Situação |
|----|------|--------|----|--------|----------|
| #25 | Cobrança Premium com Mercado Pago atrás de flag (ADR-073 Fase C) | `claude/trusting-chaum-e8f2d0` @ `c581937` | verde até `4f438fc` (run 49014205379); F-106 validado localmente (CI travado) | `pr-assets/fase-c-assinatura` (390/1366/1920; falta 2560) | Revisor opus (rodada 3, 06/12): aprovar com ressalvas. Rodada 4 enviada em 12/12 (`55eb3e7`: 5 itens, vermelho/verde do teste de desmontagem com 409; commit assinado Fable em vez de Opus, sem reescrever). Revisor opus da rodada 4 (12/12): aprovar com ressalvas (botões presos em iniciando ao voltar do MP pelo bfcache; botões de assinar visíveis ao Premium enquanto carrega; todo 409 vira vigente; 429 sem Retry-After e sem mensagem no cancelamento; retorno consulta só 25 s; texto do diálogo contradiz o reembolso). Rodada 5 em `19a471d` (CI verde: bfcache, botões só após `/plano/status` com fail-closed + "Tentar de novo", só `ASSINATURA_VIGENTE` vira conflito, 429 com `Retry-After`, 12 consultas, diálogo com reembolso). Revisor da rodada 5: rodada 6 em `cef04a0` (chips só com status conhecido, `pageshow` com `persisted` recarrega, estado `tentando`). Revisor opus da rodada 6: aprovar com ressalvas (teste de consulta não pegava intervalo menor que 5 s e perdeu as asserções literais; `tentarDeNovo` sem `finally`; comentário impreciso). Rodada 7 em `4f438fc` (teste de borda 4999/5000 ms com prova: intervalo em 1000 derruba 2 testes; `try/catch/finally` no `tentarDeNovo`, com vermelho; comentário corrigido). Conferida pelo gerente (diff de 41 linhas, só o que o revisor pediu): **#25 APROVADO**, aguarda "pode mergear o #25". Modal global ignora pendente e usa 1.0 fixo: fica para o #26. F-106 feito na mesma branch (`569b5c0` + `c581937`), re-revisão opus aprovada em 13/12: **#25 + F-106 APROVADOS**. **Mergeado em 13/12** ("pode mergear o #25"), merge `d7edeef`; deploy da Vercel em success. Produção conferida: `/api/features` responde 401 sem sessão e `/plano` sem sessão vai ao login, sem botão de assinar. Portão: dinheiro, flag e preço. Flag não muda. |
| #30 | Esqueci minha senha | `feat/esqueci-senha` @ `84949fc` | verde (run 49013658377) | `pr-assets/esqueci-senha` | Revisor opus: PEDIR MUDANÇAS (lê `erro`, o backend manda `codigo`). Contrato: ADR-076 do fortunai#79 (`docs/contratos/autenticacao.md` não existe): `/redefinir` 400 `{"codigo":"TOKEN_INVALIDO"}` ou `{"codigo":"SENHA_INVALIDA"}`; senha fraca não queima o token. Corrigido em 12/12 (`f748345`: lê `codigo`; 400 sem código, 429 e rede = genérica; 3 testes antigos no formato `erro` substituídos). Revisor opus (12/12): aprovar com ressalvas (429 e rede na tela de pedir o link caem na mensagem de enviado; 429 sem mensagem própria; ramo 422 morto; sessão local não limpa no 204; a11y). Rodada 1 do revisor despachada ao mesmo implementador. Rodada 1 em `47d8928` (CI verde; 429 só por IP conferido no backend, sem enumeração). Revisor opus da rodada 1: aprovar com ressalvas (sessão em memória segue logada 5 s após o 204; erro não some ao corrigir o e-mail). Rodadas 2 e 3 revisadas por opus (aprovar com ressalvas). Rodada 4 em `84949fc`: `/auth/me` do carregamento que volta depois de o storage ser limpo (204 do redefinir ou logout em outra aba) zera usuário e token, com teste vermelho primeiro; conferida pelo gerente e aceita. Pedido ao backend: `Retry-After` no `exposedHeaders` do CORS (SecurityConfig:52), senão o prazo do 429 nunca aparece em produção. 500 no esqueci segue com mensagem neutra (decisão conservadora). Merge só depois do fortunai#79 na `main` e no ar (12/12: o João avisou que o #79 vai ser mergeado; falta conferir o deploy em produção). Correção do campo `codigo` pedida pelo João em 12/12: já está no `84949fc` (`RedefinirSenha.jsx:116-119` lê `data.codigo`), nada a refazer. 13/12: merge só depois do PD-002 (leva o #79 para produção); o João avisa. 13/12: PD-002 no ar; a pedido do João, aviso de spam depois de pedir o link (`6debad5`), revisor opus aprova. **Mergeado em 13/12** (`9230454`); deploy da Vercel em success; `/esqueci-senha` 200 e o chunk de produção tem "Confira a caixa de spam". João avisado para testar o fluxo completo. |
| #26 | Termos e Política v2.0 para o plano pago | `claude/paid-plan-legal-docs-da85da` @ `ff46928` | a conferir | não se aplica | Contrato do B6 aplicado; revisor opus: PEDIR MUDANÇAS. Correção `368d8c8` ("versoes do status do servidor, fail-closed") enviada em 06/12 antes da parada; cobertura conferida em 12/12 (status com `pendente`, versões do servidor, `onVersaoInvalida` no App, `Registro.jsx` sem versão fixa); Revisor opus do `368d8c8` (12/12): **aprovar com ressalvas**; os 6 achados anteriores fechados, menos a corrida do 400 (a caixa segue marcada e a releitura não é aguardada), que o modal do #25 resolve no rebase. Ressalvas para a mesma rodada, depois do rebase: tirar o contorno do teste e asserir caixa desmarcada e botão desabilitado durante a releitura; `recarregarStatus` rejeita quando o status volta nulo e descarta resposta de outro usuário; corrigir no CLAUDE.md do PR a entrada de `documentosLegais.js` (hoje sem uso) e o bug do `findLatestByUsuarioId` (já resolvido no backend). Decisão: rodada única depois de o #25 entrar na `main`, porque os dois PRs mexem em `App.jsx`, `ConsentimentoModal.jsx` e `CLAUDE.md`. Texto do modal único (primeiro aceite vs. pendente) fica fora: é texto, não muda sem pedido. Portão extra: o backend em produção ainda exige a versão 1.0 (`application.properties:140-141`). O João confirmou (12/12): o #26 só vai ao ar junto com a troca para 2.0 no servidor, decisão dele no lançamento; segurar até o #25 entrar. Ordem: #25 → #26 rebaseado, depois de o servidor trocar a versão para 2.0. Placeholders vazios. **Sem merge até o João mandar.** 13/12: #25 na `main`; rodada pós-#25 (rebase + as 4 ressalvas) despachada a implementador opus, revisor opus depois. Rodada feita em `ff46928` (`2472ce2` releitura com `useRef` do usuário, descarta resposta velha e rejeita status nulo; `8ae9860`/`ff46928` CLAUDE.md; `4cdac64` lint); vermelho 4/21 antes, 149 testes verdes depois; suíte completa não rodada (RAM 0,5–1,1 GB). Revisor opus (13/12): **aprovar com ressalvas**, sem bloqueador, 161 testes verdes. Ressalva de implantação: o backend segue com `versao-termos=1.0`/`versao-privacidade=1.0` (`application.properties:153-154`) e não há PR que suba para 2.0; menores: comentário de `App.jsx:41`, `lerVersoesVigentes` da `PlanoPage` duplica `versoesDoStatus`, teste de termos depende do cwd, releitura falha após 400 mantém versões antigas, teste de 400 redundante. **Sem merge até o João mandar.** 13/12: o João confirma, segurado até o lançamento. |

## Trabalho sem PR

| Item | Onde | Situação |
|------|------|----------|
| Composição por tipo legível | `feat/composicao-legivel` (worktree `investments-portfolio-charts-auth-1ca743`); cópia antiga em `composicao-por-tipo-legivel` | **Pausada** em 29/11 por pedido do João: commit `591c68b` em branch, sem PR; a sessão `local_b5ab16cd` encerra essa parte. O #27 de que dependia entrou na `main` em 12/12. |
| F-106: #25 ao contrato T-105 | backend: fortunai#81 (`orq/T-105-pagamentos-sem-beco` @ `170956a`), contrato em `docs/contratos/pagamentos.md`, seção "O que muda para o frontend" (8 itens) | **Feito e mergeado com o #25 (13/12, `d7edeef`).** `569b5c0`: `codigo` com `erro` de reserva; 409 `CHECKOUT_EM_ANDAMENTO` repete até 3 vezes com `Retry-After` entre 1 e 10 s; `CHECKOUT_SUBSTITUIDO` e `ASSINATURA_VIGENTE` relêem; botão para desistir da `PENDENTE`; datas com offset em America/Sao_Paulo. Revisor opus: aprovar com ressalvas (mensagem errada se o pagamento for aprovado durante a desistência). Rodada 1 em `c581937`: mensagem pelo DTO devolvido, teto de 10 s, sem cadeia dupla de repetição, releitura no vigente. Re-revisão opus: **APROVADO**. Validação local (CI travado): 9 arquivos da tela de Plano, 202/202; suíte completa 123 arquivos e 1091 testes, verde; ESLint limpo. Fora do escopo, registrado: 409 desconhecido vira `conflito-versao`; `codigoErro` importado do serviço de assinatura; as 4 tentativas automáticas gastam até 4 do limite de 5/h; teste do `cancelarEspera` via bfcache (opcional); a tela não oferece o reembolso numa `CANCELADA` dentro dos 7 dias (fluxo 4.4 do contrato). |
| F-107: reembolso numa assinatura CANCELADA ainda na janela (fluxo 4.4 do contrato) + no máximo 2 repetições automáticas do 409 `CHECKOUT_EM_ANDAMENTO` (limite de 5 checkouts/hora) | branch `claude/f107-reembolso-cancelada` a partir de `d7edeef`; contrato em `docs/contratos/pagamentos.md` do backend (2.1, 3.4, 4.4) | **PR #40** @ `0bff3fb` (prints em `pr-assets/f107-reembolso-cancelada`). CANCELADA com `reembolsoDisponivelAte` futuro e sem `reembolsoEmProcessamento` mostra "Pedir reembolso"; 409 avisa o prazo e relê o status (também no fluxo ATIVA, como pede o 4.4); `MAX_REPETICOES_CHECKOUT` 3→2 (3 POSTs no total). Vermelho 8 falhas antes, 204 testes verdes depois; suíte completa não rodada (1,39 GB livres). Revisor opus (13/12): **aprovar com ressalvas**, sem bloqueador. Achado de backend: `paraDto` preenche `reembolsoDisponivelAte` numa CANCELADA por CHARGEBACK, e o pedido volta 404 ("Não há assinatura para cancelar."); o certo é o backend só preencher a data quando o `solicitarReembolso` aceitaria. Menores: texto do 404 no fluxo CANCELADA sem teste; prazo comparado por dia (o backend compara o instante); `clearAllMocks` deixa fila `Once` vazar entre testes. Rodada 1 em `7de9462`: 404 na CANCELADA ("Não há reembolso disponível para esta assinatura.") relê o status; prazo pelo instante quando tem fuso e pelo dia quando não tem; `resetAllMocks`. Revisor opus: aprovar com ressalvas. Rodada 2 (item 2 do F-107, a pedido do João) em `923acef`, só teste: borda `>=` do prazo sem fuso (troca por `>` derruba 1 teste) e comentário do `hojeLocal` x Date falso; 116 testes verdes; revisor opus: **APROVADO**. **Mergeado em 13/12** ("pode mergear o #40"), merge `542932e`; deploy da Vercel em success; o chunk de produção tem o texto do reembolso. Flag, preço e texto legal não mudaram. |
| F-108: chunk velho depois de deploy ("Failed to fetch dynamically imported module") | branch `fix/f108-chunk-apos-deploy` (implementador opus, worktree `agent-a23ea18a55e10046c`) | Prioridade alta. Três camadas: recarregar uma vez ao falhar chunk (guarda em sessionStorage); `/assets/*` inexistente responde 404 na Vercel (hoje o rewrite devolve o `index.html`); PWA assume a versão nova sem `index.html` preso em cache. Implementação terminada, relatório pedido; revisor opus depois. **PR sem merge**; antes do merge mandar ao João como foi reproduzido e provado. |

## Demandas (lote de 2026-11-29)

**Repriorizado em 29/11 à noite (primeira venda, máquina sem RAM):** revisor do #25 → F-106 quando o PR do T-105 existir → #26 ajustado ao B6 → revisor do #30. #27: corrigir 1, 2 e 4 e avisar o João para liberar o merge. Composição (6) pausada. Suíte completa só com mais de 2 GB livres; senão, arquivos tocados + CI. Relatório único quando o #25 estiver revisado e o F-106 feito ou bloqueado.

Ordem anterior: 1, 3, 4, 5, 6.

| # | Demanda | Responsável | Situação |
|---|---------|-------------|----------|
| 1 | Revisar o #27 (revisor opus + suíte completa) | gerente → revisor opus | feito: aprovar com ressalvas; CI verde |
| 2 | Reexecutar o CI do #25 e do #26 | gerente | feito: os dois verdes |
| 3 | #25: 409 `TERMOS_PENDENTES` no assinar abre o aceite da versão vigente e refaz o checkout | implementador fable (dinheiro) + revisor opus | `6470e4d` revisado: PEDIR MUDANÇAS; correção em andamento |
| 4 | #26: contrato do B6 (`pendente`, `versaoTermosAceita`, 400 `VERSAO_CONSENTIMENTO_INVALIDA`) | implementador opus + revisor opus | `6bb7926` revisado: PEDIR MUDANÇAS; correção em espera |
| 5 | PR do esqueci minha senha (contrato fixo, backend em paralelo, prints nas 4 larguras) | sessão `local_b5ab16cd` abriu; gerente assumiu a correção | PR #30 revisado: PEDIR MUDANÇAS; correção em espera |
| 6 | Composição por tipo em PR próprio (rosca por tipo, barras top 10 + "Outros", paleta sem cor repetida, claro e escuro) | sessão `local_b5ab16cd` | pausada pelo João em 29/11 |
| 7 | Descartar o worktree `agent-a376354d8a40deba9` | gerente | feito; patch da sobra guardado no scratchpad do gerente |
| 8 | Fonte de contratos | — | `docs/contratos/` do backend quando existir; até lá `API-ENDPOINTS.md` e os PRs |

Sessões delegadas podem compactar e parar no meio: o gerente confere se o artefato prometido existe (branch, PR) e assume a demanda parada.

## Achados de infraestrutura

- CI: a falha de 12/11 a 16/11 era cobrança do GitHub ("account is locked due to a billing issue"), não teste. Resolvido; reexecução do #25 e do #26 passou em 29/11. **De novo travado por cobrança desde 06/12** (aviso do João, 12/12): validar com a suíte local dos arquivos tocados, mais a rodada completa quando houver RAM livre, e registrar no PR.
- Contratos: `docs/contratos/` ainda não existe em `joaogabriel43/fortunai` (sendo criado). Até lá, `docs/API-ENDPOINTS.md` e as descrições dos PRs do backend.
- Hook de isolamento de worktree: subagente lançado desta sessão não edita arquivo em worktree de outra sessão ou de outro agente. Os três implementadores das correções (#25, #26, #30) pararam BLOQUEADOS sem mudar nada. Correção: lançar com `isolation: "worktree"`, buscar a branch do PR numa branch local nova e enviar com `git push origin <local>:<branch-do-PR>` (fast-forward). #25 e #26 relançados assim em 29/11; #30 entra quando um deles terminar (RAM livre 1,2 GB).
- Contrato do B6 (fortunai#71): `GET /api/conta/consentimento/status` ganha `pendente` e `versaoTermosAceita`; aceite com versão diferente da vigente responde 400 `VERSAO_CONSENTIMENTO_INVALIDA`; `POST /api/plano/assinatura` com termos pendentes responde 409 `TERMOS_PENDENTES`. Rollout: deploy do backend, trocar a versão para 2.0 no servidor, mergear o #26.

## Achados do #27 (revisor opus, 29/11)

1. O teste de float (0,10 + 0,20) não mata o mutante do `Math.round`; usar 0,005 + 0,005.
2. Arredondamento assimétrico de negativo no `somar` (`PortfolioTable.jsx`); corrigir com `Math.sign(v) * Math.round(Math.abs(v) * 100)`.
3. Rótulos duplicados entre `src/constants/gruposAtivo.js` e `CLASSES_ATIVO` de `taxonomiaB3.js`.
4. a11y: falta `aria-controls` no botão de recolher.
5. Subtotal somado no front (Regra de Ouro): decisão consciente, a registrar no PR.
Local: `compartilhamentoOculto.test.jsx` estourou o tempo por carga da máquina (fora do #27; CI verde).

## Achados do #25, #26 e #30 (revisores opus, 29/11)

- #25 rodada 3 (06/12, `2a846a3`): aprovar com ressalvas; A–E fechadas, sem regressão no fluxo de dinheiro. MÉDIA: o modal global do `App.jsx` manda `'1.0'` fixo e, no 400, promete "Recarregue a página", que não resolve (conserto real no #26; no #25 só o texto muda). BAIXA: guarda de montado depois de `lerVersoesVigentes`; guarda do `catch` sem teste; JSDoc de `onVersaoInvalida`; `clearAllMocks` em `ConsentimentoModal.test.jsx` e `PlanoPageAceiteCancelado.test.jsx`. Rodada 4 cobre esses; o resto vai ao backlog.
- #25 rodada 2 (06/12): MÉDIA: "voltar" do navegador durante o POST do aceite desmonta a página, mas o aceite atrasado ainda chama `iniciar` e redireciona ao Mercado Pago (zerar o ref no unmount). BAIXA: mensagem "Atualizamos..." no modal do App, que não troca a versão; rejeição não tratada se `onVersaoInvalida` lançar; erro sem `role="alert"` e botão sem nome no loading; `clearAllMocks` não esvazia filas `Once` no `beforeEach` de topo.
- #25 (ALTA): Esc ou clique fora durante o POST do aceite fecha o modal, e o checkout segue para o Mercado Pago. MÉDIA: o 400 `VERSAO_CONSENTIMENTO_INVALIDA` não se recupera; versão padrão do modal é fail-open. BAIXA: estado do modal persiste ao reabrir; cada tentativa gasta 2 do limite de 5/h (melhoria futura).
- #26 (bloqueadores): leitura do status fail-open; corrida no 400 com o checkbox ainda marcado. Também: `Registro.jsx` posta versão fixa; effect sem cancelamento; lacunas de teste. Follow-up: guarda de versão do bundle vs. servidor.
- Contrato comum do modal nos dois PRs: prop `onVersaoInvalida` (promise aguardada), checkbox desmarcado no 400, sem versão = fail-closed.
- #30: lê `data.erro`, mas o T-102 responde `{codigo}`; 429 sem mensagem própria; "enviamos" aparece em erro de rede e 5xx (decisão conservadora: mostrar erro). Limpezas: ramo 422, contagem por code point, a11y do checklist, limpar sessão no sucesso.

## Achados de máquina

- RAM livre entre 0,6 e 1,4 GB com várias suítes Vitest de sessões diferentes: "Failed to start forks worker". Suíte completa só com mais de 2 GB livres, `--maxWorkers=1 --pool=forks`; uma suíte por vez quando der.
- 29/11 à tarde: RAM livre de 0,2 a 0,3 GB. A suíte do #25 rodou ~50 min sem terminar e foi encerrada; com essa RAM, a suíte completa fica com o CI do PR e o local roda só os arquivos tocados.
- Os dois implementadores pararam no limite de uso de 5 h e foram retomados depois da renovação.
- Agentes em paralelo gravaram o mesmo `suite.log` no scratchpad do gerente. Cada agente deve usar um log com nome próprio.

## Decisões provisórias

- #40: o texto do prazo mostra só o dia ("até 17 de novembro"), mas o botão de reembolso some no instante exato vindo do backend. Mantido assim (conservador: nunca oferecer reembolso que o backend recusaria); João avisado.
- #27: grupo "Outros" no fim; grupo vazio não aparece; sem percentual nem rentabilidade por grupo; estado recolhido não persiste; coluna "Tipo" removida; subtotal em linha extra no mobile.

## Backlog

- #27, achado 3: rótulos de grupo duplicados entre `src/constants/gruposAtivo.js` e `CLASSES_ATIVO` de `taxonomiaB3.js`; unificar numa fonte só.
- #25: cada tentativa de assinar gasta 2 do limite de 5/h quando há termos pendentes.
- #25: "Atualizamos para a versão vigente" é anunciado (`role="alert"`) antes de a releitura terminar; `aria-busy` em `<button>` tem suporte fraco (o `aria-label` cobre).
- #25: o estado do plano não é compartilhado entre instâncias do `usePlano`; o `pageshow` recarrega só o da PlanoPage (Sidebar e PlanoBadge ficam com o valor antigo até a próxima montagem).
- #25: `carregar` do `usePlano` sem guarda de sequência; duas recargas seguidas podem chegar fora de ordem.
- #25: com a flag desligada e `/plano/status` falhando, a PlanoPage não mostra alerta (anterior ao PR).
- #30: contador de geração para a corrida A→B de sessões no `AuthContext`; `.catch` do `/auth/me` do carregamento remove `authToken` sem condição; limpeza duplicada no `catch` do `login`.
- #30: outra aba aberta segue com o JWT em memória após o redefinir; Cache Storage do PWA não é limpo.
- #30: o aviso de spam está como texto solto no JSX; mover para constante junto das outras mensagens (nit do revisor).
- #40: com a tela parada, o botão de reembolso não some quando o prazo vence (sem re-render); o 409 do backend cobre.
- Backend (fortunai): `paraDto` preenche `reembolsoDisponivelAte` numa CANCELADA por CHARGEBACK; o pedido volta 404.
- Backend: `Retry-After` fora do `exposedHeaders` do CORS (`SecurityConfig.java:52`); o prazo do 429 não chega ao navegador.
- Teste instável `src/pages/__tests__/ConfiguracoesPage.test.jsx:166` ("aba Notificacoes carrega preferencias da API"): `getByText` síncrono logo depois do `waitFor`; trocar por `findByText`. Derrubou o CI do #25 (run 47603127006) e pode derrubar outros PRs.

## Histórico

- 2026-11-29: quadro criado no levantamento inicial.
- 2026-11-29: lote de demandas 1–8 e regra de modelos registrados; CI do #25 e do #26 reexecutado (verde); worktree `agent-a376354d8a40deba9` descartado.
- 2026-11-29: reinício do PC; #27 revisado; #25 e #26 implementados, aguardando suíte; esqueci-senha cobrado da sessão delegada.
- 2026-11-29: #25 enviado (`6470e4d`); PR #30 aberto com CI verde; F-106 registrado e bloqueado pelo T-105 do backend.
- 2026-11-29: revisores do #25, #26 e #30 pedem mudanças; correções despachadas (fable no #25, opus no #26 e #30); Composição cobrada da sessão delegada.
- 2026-11-29: os três implementadores travaram no hook de isolamento de worktree; #25 (fable) e #26 (opus) relançados em worktree isolado próprio; #30 na fila.
- 2026-11-29 (noite): João reprioriza para a primeira venda; composição pausada; limite de uso de 5 h derrubou os implementadores do #25 e do #26 e o #25 foi retomado; correção do #27 despachada.
- 2026-12-06: #27 corrigido (`70afbc5`, verde); #25 corrigido (`fdc6d6d`) e revisado: rodada 3 despachada; T-105 tem branch sem PR, F-106 segue bloqueado.
- 2026-12-06: #25 rodada 2 corrigida (`2a846a3`, verde); revisor da rodada 3 aprova com ressalvas; rodada 4 despachada; correção do #26 retomada.
- 2026-12-12: #27 mergeado a pedido do João (`5aa8f92`; Vercel success; www.pondero.com.br 200). #25: rodada 4 retomada (`55eb3e7` local). #26: correção `368d8c8` encontrada no remoto. #30: correção para `{codigo}` (ADR-076) despachada. T-105 segue sem PR (branch @ `5e70f81`): F-106 bloqueado.
- 2026-12-12: #25 rodadas 6 (`cef04a0`) e 7 (`4f438fc`), CI verde; revisor da rodada 6 aprova com ressalvas e a rodada 7 fecha as ressalvas: #25 aprovado, aguarda o João. #30 rodada 4 (`84949fc`) aceita, aguarda o fortunai#79. #26: revisor opus do `368d8c8` despachado. T-105 segue sem PR: F-106 bloqueado.
- 2026-12-12: revisor opus do #26 (`368d8c8`): aprovar com ressalvas; correção e rebase numa rodada só, depois de o #25 entrar na `main`.
- 2026-12-12: T-105 no fortunai#81; F-106 despachado (implementador opus no #25). #30 já lê `codigo`; espera o #79 no ar. #26 só vai ao ar com a versão 2.0 no servidor, decisão do João no lançamento. CI do GitHub travado por cobrança desde 06/12: validação local.
- 2026-12-13: F-106 feito no #25 (`569b5c0` + rodada 1 `c581937`); revisor opus aprova na re-revisão. Suíte local completa verde (1091 testes). #25 aguarda "pode mergear o #25". #30 segue esperando o #79 no ar; #26 segue segurado até o #25 entrar.
- 2026-12-13: #25 + F-106 mergeados (`d7edeef`), deploy da Vercel em success e tela de Plano em produção sem botão de assinar; F-107 e a rodada pós-#25 do #26 despachados (opus); #30 espera o PD-002.
- 2026-12-13: #26 rodada pós-#25 em `ff46928`, revisor opus aprova com ressalvas (backend ainda na versão 1.0). F-107 aberto no #40 (`0bff3fb`), revisor opus aprova com ressalvas (achado de CHARGEBACK é do backend). Os dois aguardam o João.
- 2026-12-13: PD-002 no ar. #30 com o aviso de spam, mergeado (`9230454`), deploy em success. #40 rodada 2 aprovada e mergeada (`542932e`), deploy em success. #26 segurado até o lançamento. F-108 (chunk velho depois de deploy) despachado a implementador opus.
