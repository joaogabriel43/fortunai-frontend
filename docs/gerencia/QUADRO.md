# QUADRO — Gerência do Frontend (Pondero)

Atualizado em 2026-11-29. Mantido pelo gerente do frontend; só este arquivo é mergeado sem pedir.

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
| #27 | Portfólio agrupado por tipo de ativo | `feat/portfolio-agrupado-por-tipo` | verde | `pr-assets/portfolio-agrupado` (390/1366/1920/2560, claro e escuro) | Demanda 1 feita: revisor opus aprova com ressalvas (ver Achados do #27). Portão: merge só com ok. |
| #25 | Cobrança Premium com Mercado Pago atrás de flag (ADR-073 Fase C) | `claude/trusting-chaum-e8f2d0` @ `6470e4d` | CI do `6470e4d` verde | `pr-assets/fase-c-assinatura` (390/1366/1920; falta 2560) | Revisor opus: PEDIR MUDANÇAS (ver Achados). Correção com implementador fable. F-106 espera o T-105 do backend. Portão: dinheiro, flag e preço. Flag não muda. |
| #30 | Esqueci minha senha | `feat/esqueci-senha` @ `4d0fcc7` | verde | `pr-assets/esqueci-senha` | Revisor opus: PEDIR MUDANÇAS (lê `erro`, o backend manda `codigo`). Correção assumida pelo gerente (implementador opus). Merge só depois do T-102 do backend na `main` e no ar. |
| #26 | Termos e Política v2.0 para o plano pago | `claude/paid-plan-legal-docs-da85da` @ `6bb7926` | verde | não se aplica | Contrato do B6 aplicado; revisor opus: PEDIR MUDANÇAS. Correção com implementador opus. Ordem: #25 → #26 rebaseado, depois de o servidor trocar a versão para 2.0. Placeholders vazios. **Sem merge até o João mandar.** |

## Trabalho sem PR

| Item | Onde | Situação |
|------|------|----------|
| Composição por tipo legível | worktree da sessão `local_b5ab16cd` (`investments-portfolio-charts-auth-1ca743`, branch `feat/composicao-legivel`); cópia antiga em `composicao-por-tipo-legivel` | Demanda 6. Sessão parou com trabalho sem commit; cobrada em 29/11 e confirmou: segue no worktree dela, base `feat/portfolio-agrupado-por-tipo` (depende do #27), prints em `pr-assets/composicao-por-tipo`. Se não houver PR, o gerente assume com implementador opus. |
| F-106: #25 ao contrato T-105 | backend: T-105 em andamento na sessão do gerente do backend, ainda sem PR | Bloqueado: o contrato-alvo (reaproveitar e cancelar pendente, `{codigo}` no 409, datas com offset) não está na `main` do backend. Começa quando o PR do T-105 existir: implementador opus no `claude/trusting-chaum-e8f2d0`, teste vermelho primeiro, revisor opus. |

## Demandas (lote de 2026-11-29)

Ordem pedida: 1, 3, 4, 5, 6. Relatório único no fim.

| # | Demanda | Responsável | Situação |
|---|---------|-------------|----------|
| 1 | Revisar o #27 (revisor opus + suíte completa) | gerente → revisor opus | feito: aprovar com ressalvas; CI verde |
| 2 | Reexecutar o CI do #25 e do #26 | gerente | feito: os dois verdes |
| 3 | #25: 409 `TERMOS_PENDENTES` no assinar abre o aceite da versão vigente e refaz o checkout | implementador fable (dinheiro) + revisor opus | enviado em `6470e4d` (55 testes verdes nos arquivos tocados; suíte completa fica com o CI, por RAM); falta o revisor |
| 4 | #26: contrato do B6 (`pendente`, `versaoTermosAceita`, 400 `VERSAO_CONSENTIMENTO_INVALIDA`) | implementador opus + revisor opus (worktree isolado `agent-a89a51ecfc48bc38b`) | implementado; suíte completa rodando, depois push e revisor |
| 5 | PR do esqueci minha senha (contrato fixo, backend em paralelo, prints nas 4 larguras) | sessão "Investimentos: portfólio, gráficos e senha" (`local_b5ab16cd`) | PR #30 aberto, CI verde; revisor opus rodando |
| 6 | Composição por tipo em PR próprio (rosca por tipo, barras top 10 + "Outros", paleta sem cor repetida, claro e escuro) | sessão `local_b5ab16cd` | avisada; implementador e revisor opus |
| 7 | Descartar o worktree `agent-a376354d8a40deba9` | gerente | feito; patch da sobra guardado no scratchpad do gerente |
| 8 | Fonte de contratos | — | `docs/contratos/` do backend quando existir; até lá `API-ENDPOINTS.md` e os PRs |

Sessões delegadas podem compactar e parar no meio: o gerente confere se o artefato prometido existe (branch, PR) e assume a demanda parada.

## Achados de infraestrutura

- CI: a falha de 12/11 a 16/11 era cobrança do GitHub ("account is locked due to a billing issue"), não teste. Resolvido; reexecução do #25 e do #26 passou em 29/11.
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

- #27: grupo "Outros" no fim; grupo vazio não aparece; sem percentual nem rentabilidade por grupo; estado recolhido não persiste; coluna "Tipo" removida; subtotal em linha extra no mobile.

## Histórico

- 2026-11-29: quadro criado no levantamento inicial.
- 2026-11-29: lote de demandas 1–8 e regra de modelos registrados; CI do #25 e do #26 reexecutado (verde); worktree `agent-a376354d8a40deba9` descartado.
- 2026-11-29: reinício do PC; #27 revisado; #25 e #26 implementados, aguardando suíte; esqueci-senha cobrado da sessão delegada.
- 2026-11-29: #25 enviado (`6470e4d`); PR #30 aberto com CI verde; F-106 registrado e bloqueado pelo T-105 do backend.
- 2026-11-29: revisores do #25, #26 e #30 pedem mudanças; correções despachadas (fable no #25, opus no #26 e #30); Composição cobrada da sessão delegada.
- 2026-11-29: os três implementadores travaram no hook de isolamento de worktree; #25 (fable) e #26 (opus) relançados em worktree isolado próprio; #30 na fila.
