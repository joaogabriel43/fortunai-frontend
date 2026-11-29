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
| #25 | Cobrança Premium com Mercado Pago atrás de flag (ADR-073 Fase C) | `claude/trusting-chaum-e8f2d0` | verde (reexecutado 29/11) | `pr-assets/fase-c-assinatura` (390/1366/1920; falta 2560) | Demanda 3: tratar o 409 `TERMOS_PENDENTES`. Portão: dinheiro, flag e preço. Flag não muda. |
| #26 | Termos e Política v2.0 para o plano pago | `claude/paid-plan-legal-docs-da85da` | verde (reexecutado 29/11) | não se aplica | Demanda 4: ajustar ao contrato do B6. Placeholders continuam vazios. **Sem merge até o João mandar.** |

## Trabalho sem PR

| Item | Onde | Situação |
|------|------|----------|
| Esqueci minha senha | `feat/esqueci-senha` @ `889e6d6`, prints em `pr-assets/esqueci-senha` @ `cbbf578` | Demanda 5. Sessão `local_b5ab16cd` parou no loop da suíte (32/118) com o teste do 422 a fazer; cobrada em 29/11 para retomar. |
| Composição por tipo legível | worktree `composicao-por-tipo-legivel`, branch local `feat/composicao-por-tipo-legivel` | Demanda 6. Não commitado; 10 testes vermelhos em `ComposicaoPorTipo.test.jsx`. |

## Demandas (lote de 2026-11-29)

Ordem pedida: 1, 3, 4, 5, 6. Relatório único no fim.

| # | Demanda | Responsável | Situação |
|---|---------|-------------|----------|
| 1 | Revisar o #27 (revisor opus + suíte completa) | gerente → revisor opus | feito: aprovar com ressalvas; CI verde |
| 2 | Reexecutar o CI do #25 e do #26 | gerente | feito: os dois verdes |
| 3 | #25: 409 `TERMOS_PENDENTES` no assinar abre o aceite da versão vigente e refaz o checkout | implementador fable (dinheiro) + revisor opus | implementado e verde nos arquivos tocados; suíte completa rodando, depois commit e revisor |
| 4 | #26: contrato do B6 (`pendente`, `versaoTermosAceita`, 400 `VERSAO_CONSENTIMENTO_INVALIDA`) | implementador opus + revisor opus (worktree isolado `agent-a89a51ecfc48bc38b`) | implementado; suíte completa rodando, depois push e revisor |
| 5 | PR do esqueci minha senha (contrato fixo, backend em paralelo, prints nas 4 larguras) | sessão "Investimentos: portfólio, gráficos e senha" (`local_b5ab16cd`) | avisada da regra de modelos; revisão opus antes do PR |
| 6 | Composição por tipo em PR próprio (rosca por tipo, barras top 10 + "Outros", paleta sem cor repetida, claro e escuro) | sessão `local_b5ab16cd` | avisada; implementador e revisor opus |
| 7 | Descartar o worktree `agent-a376354d8a40deba9` | gerente | feito; patch da sobra guardado no scratchpad do gerente |
| 8 | Fonte de contratos | — | `docs/contratos/` do backend quando existir; até lá `API-ENDPOINTS.md` e os PRs |

Sessões delegadas podem compactar e parar no meio: o gerente confere se o artefato prometido existe (branch, PR) e assume a demanda parada.

## Achados de infraestrutura

- CI: a falha de 12/11 a 16/11 era cobrança do GitHub ("account is locked due to a billing issue"), não teste. Resolvido; reexecução do #25 e do #26 passou em 29/11.
- Contratos: `docs/contratos/` ainda não existe em `joaogabriel43/fortunai` (sendo criado). Até lá, `docs/API-ENDPOINTS.md` e as descrições dos PRs do backend.
- Contrato do B6 (fortunai#71): `GET /api/conta/consentimento/status` ganha `pendente` e `versaoTermosAceita`; aceite com versão diferente da vigente responde 400 `VERSAO_CONSENTIMENTO_INVALIDA`; `POST /api/plano/assinatura` com termos pendentes responde 409 `TERMOS_PENDENTES`. Rollout: deploy do backend, trocar a versão para 2.0 no servidor, mergear o #26.

## Achados do #27 (revisor opus, 29/11)

1. O teste de float (0,10 + 0,20) não mata o mutante do `Math.round`; usar 0,005 + 0,005.
2. Arredondamento assimétrico de negativo no `somar` (`PortfolioTable.jsx`); corrigir com `Math.sign(v) * Math.round(Math.abs(v) * 100)`.
3. Rótulos duplicados entre `src/constants/gruposAtivo.js` e `CLASSES_ATIVO` de `taxonomiaB3.js`.
4. a11y: falta `aria-controls` no botão de recolher.
5. Subtotal somado no front (Regra de Ouro): decisão consciente, a registrar no PR.
Local: `compartilhamentoOculto.test.jsx` estourou o tempo por carga da máquina (fora do #27; CI verde).

## Achados de máquina

- RAM livre entre 0,6 e 1,4 GB com várias suítes Vitest de sessões diferentes: "Failed to start forks worker". Suíte completa só com mais de 2 GB livres, `--maxWorkers=1 --pool=forks`; uma suíte por vez quando der.

## Decisões provisórias

- #27: grupo "Outros" no fim; grupo vazio não aparece; sem percentual nem rentabilidade por grupo; estado recolhido não persiste; coluna "Tipo" removida; subtotal em linha extra no mobile.

## Histórico

- 2026-11-29: quadro criado no levantamento inicial.
- 2026-11-29: lote de demandas 1–8 e regra de modelos registrados; CI do #25 e do #26 reexecutado (verde); worktree `agent-a376354d8a40deba9` descartado.
- 2026-11-29: reinício do PC; #27 revisado; #25 e #26 implementados, aguardando suíte; esqueci-senha cobrado da sessão delegada.
