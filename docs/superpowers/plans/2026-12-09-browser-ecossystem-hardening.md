# Browser Ecosystem Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Corrigir estabilidade e fluidez do navegador, CLI, RPC e interface de agentes existentes sem adicionar features.

**Architecture:** Manter o daemon WebKitGTK como motor único, mover waits e operações longas para polling sem bloquear o loop, preservar o contrato CLI/RPC existente e adicionar códigos de erro estruturados compatíveis. Os testes serão por comando real, concorrência IPC e benchmarks do caminho completo.

**Tech Stack:** Rust, WebKitGTK, Unix sockets, JavaScript GPUI, Bun.

**Spec:** Docs/superpowers/specs/2026-12-09-browser-ecossystem-hardening-design.md

## Global Constraints

- Não adicionar features ou quebrar nomes/formatos CLI/RPC já publicados.
- Fork local; não requer aprovação do mantenedor upstream.
- Manter compatibilidade com WebKitGTK Linux e suas APIs existentes.
- Valores concretos: timeout RPC interno 1500 ms não pode bloquear waits de até 10000 ms.
- Ações de agente devem usar tab explícita e detectar mudança de documento.
- Nenhum replay automático após timeout/cancelamento.

## Review Focus

- Wait concorrente com tabs/snapshot: tabs deve responder antes do deadline do wait; owned test: concurrency test.
- Timeout de bridge 1.5s em wait de 5s: bridge não transforma timeout em erro ambíguo; owned test: RPC timeout test.
- Ref stale após navegação: retorno document_changed/stale_ref, sem ação parcial; owned test: snapshot/action test.
- Hash de frame falso-negativo: mudança fora da amostragem deve publicar frame_seq; owned test: frame dedup test.
- Dialogo durante ação: nenhuma ação parcial sem identificar o dialogo; owned test: dialog interleaving test.

---

### Task 1: Reproduzir bloqueio P0 de forma automatizada

**Files:**
- Modify: `scripts/browser-polling.test.js`
- Test: `scripts/browser-polling.test.js`

- [x] **Step 1: Add a failing test for the daemon method classification**

Adicionar assertions que `page.wait` não bloqueia classificação de métodos read-only e que `tab.list` com capture demand não é read-only.

- [x] **Step 2: Run test and capture failure**

Run: `bun test scripts/browser-polling.test.js`
Expected: FAIL if the implementation helper does not expose these classifications.

- [x] **Step 3: Add the smallest IPC classification helper**

Definir helpers puros compartilháveis em JS para o teste; Rust continua sendo validado por teste separado.

- [x] **Step 4: Run test**

Run: `bun test scripts/browser-polling.test.js`
Expected: PASS

- [x] **Step 5: Commit**

Commit apenas os testes e helpers desta etapa.

### Task 2: Desbloquear RPC read-only durante waits

**Files:**
- Modify: `crates/herdr-browser/src/bin/herdr-browser.rs`
- Test: `crates/herdr-browser/src/bin/herdr-browser.rs`

- [x] **Step 1: Add unit test for wait × read-only classification**

Cobrir `page.wait` como operação long-running e `tab.list`/`page.snapshot` como resposta de read-only.

- [x] **Step 2: Run test and verify fail/pass baseline**

Run: `cargo test -p herdr-browser rpc_wait_concurrency_classification`
Expected: initially no test or fail until implementation.

- [x] **Step 3: Implement deadline/queue state without changing wire names**

Mover a espera para o loop, manter `page.wait` no RPC, mas não executar dentro de `dispatch_rpc` em bloco. Cada iteração deve bombear engine, capturar frames e processar reads queued.

- [x] **Step 4: Run Rust test**

Run: `cargo test -p herdr-browser rpc_wait_concurrency_classification`
Expected: PASS

- [x] **Step 5: Commit**

Commit teste + implementação.

### Task 3: Corrigir bridge do mod para waits

**Files:**
- Modify: `crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs`
- Modify: `defaults/mods/herdr-browser/main.js`
- Test: `crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs`

- [x] **Step 1: Add failing test for timeout policy**

RPC interna deve permitir `timeout_ms` de caller até o limite definido, sem abortar wait em 1.5s.

- [x] **Step 2: Run test**

Run: cargo test -p herdr-shell browser_rpc_wait_timeout
Expected: FAIL

- [x] **Step 3: Implement timeout propagation**

Preservar método/parâmetros; definir read timeout em pelo menos 10s para wait, mantendo 1.5s como default só para chamadas rápidas.

- [x] **Step 4: Run test**

Run: cargo test -p herdr-shell browser_rpc_wait_timeout
Expected: PASS

- [x] **Step 5: Commit**

Commit bridge + fallback corrigido.

### Task 4: Estruturar erros de wait/refs/documentos

**Files:**
- Modify: `crates/herdr-browser/src/bin/herdr-browser.rs`
- Modify: `crates/herdr-browser/src/engine/webkit.rs`
- Test: `crates/herdr-browser/src/bin/herdr-browser.rs`

- [x] **Step 1: Add failing tests for named failure codes**

Adicionar asserts para `condition_unmet`, `document_changed`, `stale_ref` em resultados/textos usados pelo CLI.

- [x] **Step 2: Run tests**

Run: `cargo test -p herdr-browser named_failure_codes`
Expected: FAIL

- [x] **Step 3: Implement structured response details minimally**

Sem quebrar `ok/result/error` existentes; adicionar campos opcionais em erro onde o contrato já permite JSON.

- [x] **Step 4: Run tests**

Run: `cargo test -p herdr-browser named_failure_codes`
Expected: PASS

- [x] **Step 5: Commit**

Commit erros estruturados.

### Task 5: Generation por documento e stale refs

**Files:**
- Modify: `crates/herdr-browser/src/engine/mod.rs`
- Modify: `crates/herdr-browser/src/engine/webkit.rs`
- Modify: `crates/herdr-browser/src/scripts.rs`
- Test: `crates/herdr-browser/src/scripts.rs`

- [x] **Step 1: Add stale-ref test**

Reusar ref após mudança de URL e verificar que a ação não executa no documento novo.

- [x] **Step 2: Run test**

Run: `cargo test -p herdr-browser stale_ref`
Expected: FAIL

- [x] **Step 3: Implement generation in tab state and ref resolution**

Incrementar generation no commit/navegação. Refs passam a ter geração implícita da última snapshot da mesma aba.

- [x] **Step 4: Run test**

Run: `cargo test -p herdr-browser stale_ref`
Expected: PASS

- [x] **Step 5: Commit**

Commit invalidação por geração.

### Task 6: Frame dedup seguro

**Files:**
- Modify: `crates/herdr-browser/src/engine/webkit.rs`
- Modify: `crates/herdr-browser/src/bin/herdr-browser-bench.rs`
- Test: `crates/herdr-browser/src/engine/webkit.rs`

- [x] **Step 1: Add false-negative test**

Testar que alteração em byte fora da amostra anterior não é silenciosamente ignorada.

- [x] **Step 2: Run test**

Run: `cargo test -p herdr-browser frame_hash_false_negative`
Expected: FAIL

- [x] **Step 3: Implement safer signature**

Reduzir step ou usar hash completo segmentado, mantendo custo dentro do benchmark.

- [x] **Step 4: Run test and benchmark**

Run: `cargo test -p herdr-browser frame_hash_false_negative && cargo run -p herdr-browser --bin herdr-browser-bench -- --duration-secs 10`
Expected: test PASS and benchmark report generated.

- [x] **Step 5: Commit**

Commit dedup corrigido + benchmark.

### Task 7: CLI/help/docs consistency

**Files:**
- Modify: `crates/herdr-browser/src/bin/herdr-browser.rs`
- Modify: `defaults/AGENTS.md`
- Modify: `src/SKILL.md`
- Test: `crates/herdr-browser/src/bin/herdr-browser.rs`

- [x] **Step 1: Add agent-help output test**

Verificar `--wait`, `--timeout-ms`, `--tab`, `--expect-url`, erros e exemplos de `snapshot`.

- [x] **Step 2: Run test**

Run: `cargo test -p herdr-browser agent_help_text_contains_current_contract`
Expected: FAIL if docs omit flags.

- [x] **Step 3: Update CLI/help/docs**

Adicionar os flags e códigos realmente suportados, sem prometer `snapshot --json` no binário que não o suporta.

- [x] **Step 4: Run test**

Run: `cargo test -p herdr-browser agent_help_text_contains_current_contract`
Expected: PASS

- [x] **Step 5: Commit**

Commit documentação e CLI alinhados.

### Task 8: Teste ponta a ponta de concorrência

**Files:**
- Modify: `scripts/browser-polling.test.js`
- Create: `scripts/browser-concurrency.test.js`

- [x] **Step 1: Add real process test**

Iniciar wait de 4s, medir `tabs` e `snapshot` simultâneos, esperar `tabs_ms < 500` e `snapshot_ms < 500`.

- [x] **Step 2: Run and observe baseline**

Run: `bun test scripts/browser-concurrency.test.js`
Expected: FAIL before fixes.

- [x] **Step 3: Re-run after Tasks 2-7**

Run: `bun test scripts/browser-concurrency.test.js`
Expected: PASS thresholds.

- [x] **Step 4: Commit**

Commit regression test.

### Task 9: Suite final e revisão

**Files:**
- Modify: none

- [x] **Step 1: Run focused Rust tests**

Run: `cargo test -p herdr-browser -p herdr-shell`
Expected: PASS.

- [x] **Step 2: Run focused JS tests**

Run: `bun test scripts/browser-polling.test.js scripts/browser-concurrency.test.js`
Expected: PASS.

- [x] **Step 3: Run app validation**

Run: `herdr-app check ~/.config/herdr-app/mods/herdr-browser`
Expected: PASS only if live mod path valid in scratch/real home.

- [x] **Step 4: Review diff**

Run: `git diff --stat && git diff --check`
Expected: only scoped browser changes, no WIP mixing.

- [x] **Step 5: Commit and report**

Commit all scoped changes on the feature branch using lowercase conventional commit(s).


## Completion record (2026-12-11)

- Tasks 1–3, 5, and 7 are implemented in the existing commits `cdfced3`, `800d4a1`, `b9fe4f2`, and `8bcd5ca`; current tests passed.
- Task 1 ruling: keep RPC read-only classification in Rust, where the actual daemon decision is made; a JS mirror helper would duplicate behavior and could drift. The Rust classification test and real IPC concurrency test cover it.
- Task 4 added optional RPC `failure_code` values (`condition_unmet`, `document_changed`, `stale_ref`) while preserving `ok`/`error`.
- Task 6 changed the Cairo dedup path to exact row comparison against the last published frame; the sampled-buffer fallback still uses the complete-buffer signature. Added collision regression coverage.
- Task 8 E2E now owns its browser daemon through temporary `XDG_RUNTIME_DIR` and `XDG_STATE_HOME`; it creates and closes its test tab.
- Verification: `cargo test` in `crates/herdr-browser` (50 passed total); `cargo test -p herdr-shell` (784 passed, 3 ignored); `bun test ./scripts/browser-polling.test.js ./scripts/browser-concurrency.test.js` (6 passed); `herdr-app check ~/.config/herdr-app/mods/herdr-browser` passed.
- Benchmark: `cargo run --bin herdr-browser-bench -- --duration-secs 10` reported 49.26 captured FPS, 9.54% dropped, 5.74ms p50 capture, 8.32ms p95, and 222.7ms cumulative hash/compare time over 10s.
- Review and commit are pending. `cargo fmt --check` reports pre-existing formatting differences across the crate; no crate-wide formatting rewrite was applied.
