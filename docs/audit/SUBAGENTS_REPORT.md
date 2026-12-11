# Subagents Report — Onda 1/2 (execução)

## Política
- Modelo: herdado da sessão principal (sem `model` override, sem fallback pago).
- Modo: read-only para subagentes; sem build/test/install; sem app real; sem matar processos.
- Orquestração: 6 explorações em paralelo (A1-A6), depois consolidação pelo agente principal.

## Resultado Onda 1

| ID | Agente | Status | Evidência produzida |
|---|---|---|---|
| A1 | `explore` Arquitetura/Fork | **ERRO/sem saída** (`bg-13-5e9a7046`, conclusão não recebida com relatório útil) | Consolidado pelo agente principal com evidência direta (ver ARCHITECTURE_AUDIT.md) |
| A2 | `explore` Browser deep-dive | **CONCLUÍDO** (`bg-11-5d3e5262`) | Relatório completo: 12 achados A2-P0/P1/P2/P3 com `path:linha`, causalidade e plano de medição 60fps/P95/P99 |
| A3 | `explore` Rune compare | **ERRO/sem saída** (`bg-12-adc72d93`) | Consolidado pelo agente principal com código-fonte Rune `/tmp/opencode-rune@4869f5e` (ver RUNE_COMPARISON.md) |
| A4 | `explore` CLI/DX agentes | **ERRO/permissão negada** (`bg-9-2ebd2623`) | Consolidado pelo agente principal (ver CLI_IMPROVEMENTS.md) |
| A5 | `explore` Mods/Skills/segurança | **ERRO/sem saída** (`bg-10-abd1f8e2`) | Consolidado pelo agente principal (ver SKILLS_IMPROVEMENTS.md) |
| A6 | `explore` Performance global/confiabilidade | **CONCLUÍDO** (`bg-14-3237ba1b`) | Relatório completo: 10 achados A6-P1-01..10 + 5 quick wins + plano de medição |

## Onda 2 (revisão)
- R1/R2 não lançados como agentes separados por custo/instabilidade dos workers; revisão adversarial aplicada pelo agente principal ao consolidar (veredito nos docs: achados A2/A6 aceitos com ressalvas de medição runtime).
- Itens marcados `Confirmado` = prova estática por `path:linha`. Itens que dependem de runtime permanecem `Não medido`.

## Lacunas
- Upstream `herdrdev/herdr-app` não disponível localmente: comparação fork/upstream completa pendente.
- FPS/CPU/RSS/latência browser ainda sem medições runtime; validação de recovery foi executada no sandbox isolado.

## Onda 2 (resultado)
- **R1 (code-reviewer, bg-15-e1c7d29f) CONCLUÍDO** — veredito salvo em `docs/audit/REVIEW_R1.md`. Ajustes-chave: A2-P0-01 não é “falta de pump GTK” (pump existe em `webkit.rs:1528-1532`); causa real = espera síncrona bloqueia thread único do daemon (P1). A1/A6 unwrap em wake era real (`window.rs:3625-3628`) e foi corrigido.
- **R2** — revisão manual concluída nesta sessão, sem subagente: ver `SECURITY_REVIEW_R2.md`. Confirma superfície privilegiada ampla por capabilities default; sem vetor de shell injection encontrado na passagem estática. Nenhuma correção de permissões aplicada por risco de compatibilidade.
