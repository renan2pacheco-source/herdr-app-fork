# Browser Capture Metrics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expor métricas opt-in dos estágios de captura no daemon e registrar métricas browser + GPUI durante C1/C3/C4 em ambiente isolado.

**Architecture:** O daemon inicia temporização só quando `HERDR_BROWSER_CAPTURE_METRICS=1`. RPC `metrics.capture` drena o acumulado; CLI `herdr-browser metrics` fornece acesso. O teste usa `HERDR_APP_BENCH` já existente para correlacionar captura com materialização, leitura de SHM e frames CPU do app.

**Tech Stack:** Rust, WebKitGTK, Unix RPC existente, CLI clap, `scripts/sandbox`, métricas `src/bench.rs`.

**Spec:** `docs/superpowers/specs/2026-12-11-browser-capture-metrics-design.md`

## Global Constraints

- Sem variável opt-in, não coletar timings nem mudar saídas/contratos já existentes.
- Preservar envelope RPC `ok`/`error` e CLI existente.
- Executar browser somente com estado e display isolados; nunca tocar app/core do usuário.
- Não declarar tempo de GPU/compositor usando métricas CPU/GPUI.
- Sem subagentes.

## Review Focus

- Daemon sem env deve manter métricas desativadas; testar.
- Daemon com env coleta e drena métricas; testar a amostragem e snapshot/reset.
- Chamadas concorrentes no loop single-thread não devem causar borrow/reentrância.
- Resultado vazio deve ser JSON estável, sem NaN ou divisão por zero.
- A variável herdada pelo daemon e pelo app deve apontar para os diretórios privados do sandbox; validar execução real.

---

### Task 1: Opt-in e leitura/reset das métricas do daemon

**Files:**
- Modify: `crates/herdr-browser/src/engine/webkit.rs`
- Modify: `crates/herdr-browser/src/bin/herdr-browser.rs`
- Test: testes unitários junto à implementação/RPC existente

**Interfaces:**
- Produces RPC `metrics.capture` com `{reset: bool}`; retorna estágio, amostras e distribuições serializáveis. `reset` limpa a janela sem desabilitar captura.
- Produces CLI `herdr-browser metrics [--reset]`.

- [x] Testar agregação de cada estágio, percentis e janela vazia; garantir limite de memória por estágio.
- [x] Testar RPC com métricas desabilitadas e habilitadas, incluindo reset sem desligar a coleta.
- [x] Inicializar temporização a partir de `HERDR_BROWSER_CAPTURE_METRICS=1`; manter off por padrão.
- [x] Conectar RPC e CLI sem alterar contratos de comandos existentes.
- [x] Rodar `cargo test --locked` em `crates/herdr-browser`.

### Task 2: Medir com a apresentação GPUI existente

**Files:**
- Modify: `docs/audit/PERFORMANCE_REPORT.md`
- Modify: `docs/audit/VALIDATION_PLAN.md`
- Modify: `docs/audit/IMPLEMENTATION_ROADMAP.md` se critérios restantes mudarem

**Interfaces:**
- Coleta daemon via `herdr-browser metrics --reset`.
- Coleta app via `HERDR_APP_BENCH=<arquivo>`; colunas já existentes em `src/bench.rs`.

- [x] Iniciar sandbox privado com HOME/estado próprios, ativar métricas e mostrar página no pane browser.
- [x] Executar C1 estática, C3 scroll e C4 com 10 abas no pane browser; registrar janela de métricas daemon e GPUI.
- [x] Registrar o smoke de 5 s e seus limites em `docs/audit/PERFORMANCE_REPORT.md` e `docs/audit/VALIDATION_PLAN.md`.
- [x] Executar `git diff --check`, `cargo test --locked` no workspace browser e `scripts/sandbox down`.
- [ ] Revisar diff final e commitar somente o escopo solicitado.
