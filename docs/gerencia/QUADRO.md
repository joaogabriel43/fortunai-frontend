# QUADRO — Gerência do Frontend (Pondero)

Atualizado em 2026-11-29. Mantido pelo gerente do frontend; só este arquivo é mergeado sem pedir.

## Portões (param e esperam o João)

- Merge de PR com código: só com "pode mergear o #N"; depois conferir o deploy da Vercel.
- Flags que liberam função, textos legais, preços e dado pessoal do João: nunca sem pedido explícito.
- Decisão de produto não coberta: opção mais conservadora como provisória, registrada aqui.

## PRs abertos

| PR | Tema | Branch | CI | Prints | Situação |
|----|------|--------|----|--------|----------|
| #27 | Portfólio agrupado por tipo de ativo | `feat/portfolio-agrupado-por-tipo` | verde (19/11) | `pr-assets/portfolio-agrupado` (390/1366/1920/2560, claro e escuro) | Pronto para decisão de merge. Suíte completa não repetida no commit final; sem registro de revisor. |
| #25 | Cobrança Premium com Mercado Pago atrás de flag (ADR-073 Fase C) | `claude/trusting-chaum-e8f2d0` | vermelho por cobrança do GitHub (job nem iniciou), não por teste | `pr-assets/fase-c-assinatura` (390/1366/1920; falta 2560) | Portão: dinheiro, flag e preço. Falta tratar o 409 `TERMOS_PENDENTES` do B6. |
| #26 | Termos e Política v2.0 para o plano pago | `claude/paid-plan-legal-docs-da85da` | vermelho pelo mesmo motivo | não se aplica | Portão: texto legal, preço e dado pessoal. B6 do backend já saiu (fortunai#71); falta ajustar ao contrato, revisão jurídica e placeholders. |

## Trabalho sem PR

| Item | Onde | Situação |
|------|------|----------|
| Esqueci minha senha | branch remota `feat/esqueci-senha` (2 commits, 18 arquivos) | Completo na branch, sem PR, sem prints, sem revisor. Fluxo de autenticação. |
| Composição por tipo legível | worktree `composicao-por-tipo-legivel`, branch local `feat/composicao-por-tipo-legivel` | 7 arquivos alterados e não commitados. Follow-up do #27. |
| Sobra de esqueci minha senha | worktree `agent-a376354d8a40deba9`, branch `feat/esqueci-minha-senha` | Tentativa duplicada, nada commitado. Não apagar sem ok do João. |

## Achados de infraestrutura

- CI: os jobs `test` de 12/11 a 16/11 falharam em 2 s com "account is locked due to a billing issue" (inclui a main desde o merge do #20). Em 19/11 o CI voltou (verde no #27). #25 e #26 precisam só de reexecução.
- Contratos: `docs/contratos/` não existe em `joaogabriel43/fortunai`. O que há é `docs/API-ENDPOINTS.md` e as descrições dos PRs do backend.
- Contrato do B6 (fortunai#71): `GET /api/conta/consentimento/status` ganha `pendente` e `versaoTermosAceita`; aceite com versão diferente da vigente responde 400 `VERSAO_CONSENTIMENTO_INVALIDA`; `POST /api/plano/assinatura` com termos pendentes responde 409 `TERMOS_PENDENTES`. Rollout: deploy do backend, trocar a versão para 2.0 no servidor, mergear o #26.

## Demandas

Nenhuma DEMANDA recebida nesta gerência ainda. O lote anterior (inferido dos PRs e branches) é o que está nas tabelas acima.

## Decisões provisórias

- #27: grupo "Outros" no fim; grupo vazio não aparece; sem percentual nem rentabilidade por grupo; estado recolhido não persiste; coluna "Tipo" removida; subtotal em linha extra no mobile.

## Histórico

- 2026-11-29: quadro criado no levantamento inicial.
