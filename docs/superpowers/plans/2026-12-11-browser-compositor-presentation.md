# Browser compositor presentation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expor métricas opt-in de apresentação de frames da janela Herdr pelo compositor Wayland usando `wp_presentation`.

**Architecture:** Detectar e vincular o protocolo global Wayland `wp_presentation`, associar feedback de apresentação ao surface principal da janela Herdr e registrar somente confirmações recebidas. O backend Linux expõe `set_presentation_feedback_enabled(bool)`, `presentation_feedback_available() -> bool` e `drain_presentation_feedback() -> Vec<PresentationFeedbackRecord>`; o app agrega/exporta via `HERDR_APP_BENCH`. As amostras não identificam exclusivamente frames do browser. Sem protocolo, reportar indisponível, sem fallback enganoso.

**Tech Stack:** Rust, GPUI vendorizado, `wayland-client`, `wayland-protocols`, JSONL de `HERDR_APP_BENCH`.

**Spec:** `docs/superpowers/specs/2026-12-11-browser-compositor-presentation-design.md`

## Global Constraints

- Coleta opt-in; comportamento normal não deve mudar quando desativada.
- `wl_surface.frame` não conta como confirmação de apresentação.
- Nunca alegar que `wp_presentation` prova scanout/visibilidade física no monitor.
- Preservar compatibilidade com versões e dados instalados.
- Não alterar permissões/capabilities.

## Review Focus

- Compositor sem `wp_presentation`: estado explicitamente indisponível.
- Feedback `discarded`: não virar amostra de latência de apresentação.
- Eventos duplicados ou fora de ordem: não duplicar amostras nem quebrar o loop Wayland.
- Timestamp do protocolo: converter corretamente para tempo monotônico e tratar overflow.
- Regressão sem opt-in: nenhum custo de coleta ou mudança de comportamento.

---

### Task 1: Success-aware WGPU pre-present hook

**Files:**
- Modify: `vendor/gpui-pre-wgpu/src/wgpu_renderer.rs`
- Test: `cargo test --locked --bin herdr-app`

**Interfaces:**
- Produces: `WgpuRenderer::draw_with_pre_present_hook(&mut self, scene: &Scene, before_present: impl FnOnce()) -> bool`; `draw()` mantém o comportamento atual usando closure no-op.

- [ ] **Step 1: Implementar o hook** — executar apenas depois de aquisição/render válidos e imediatamente antes de `queue.present(frame)`; qualquer retorno de falha deve pular o hook.
- [ ] **Step 2: Validar compatibilidade** — `cargo test --locked --bin herdr-app` passa com todos os callers atuais usando `draw()`.
- [ ] **Step 3: Commitar o hook isolado** — stage apenas `vendor/gpui-pre-wgpu/src/wgpu_renderer.rs`.

### Task 2: Wayland presentation feedback API

**Files:**
- Modify: `vendor/gpui-pre-linux/src/linux/wayland/client.rs`
- Modify: `vendor/gpui-pre-linux/src/linux/wayland/window.rs`
- Modify: `vendor/gpui-pre-linux/src/gpui_linux.rs`
- Modify: `vendor/gpui-pre-linux/src/linux.rs`
- Modify: `vendor/gpui-pre-linux/src/linux/wayland.rs`
- Test: testes colocados junto ao estado/correlator Wayland

**Interfaces:**
- Consumes: `WgpuRenderer::draw_with_pre_present_hook` da Task 1.
- Produces: `PresentationFeedbackRecord` e API thread-safe `set_presentation_feedback_enabled(bool)`, `presentation_feedback_available() -> bool`, `drain_presentation_feedback() -> Vec<PresentationFeedbackRecord>`. `surface_id: u64`, `presented`, `timestamp_ns: Option<u128>`, `refresh_ns`, `flags`, `submit_to_present_ns: Option<u64>`.

- [ ] **Step 1: Implementar binding/eventos** — tratar `presented`/`discarded`, ausência do global, clock conversion e fila limitada.
- [ ] **Step 2: Integrar pela Task 1** — request somente para render válido e quando coleta estiver ativa.
- [ ] **Step 3: Validar backend** — `cargo test --manifest-path vendor/gpui-pre-linux/Cargo.toml --lib --features gpui/test-support --config 'patch.crates-io.gpui-pre.path="vendor/gpui-pre"' --config 'patch.crates-io.gpui-pre-wgpu.path="vendor/gpui-pre-wgpu"'`.
- [ ] **Step 4: Commitar os arquivos Wayland/API** — stage somente arquivos desta tarefa.

### Task 3: Métricas e exportação do app

**Files:**
- Modify: `src/bench.rs`
- Test: unidade focada em agregação e JSONL

**Interfaces:**
- Consumes: feedback tipado da Task 2.
- Produces: campos JSONL `presentation_available`, `presentation_presented`, `presentation_discarded`, `presentation_p50_ms`, `presentation_p95_ms`, `presentation_p99_ms`. Counts are per-second; percentiles use nearest-rank over up to 4096 most recent presented samples; empty distributions serialize as `null`.

- [ ] **Step 1: Testar amostras vazias, percentis, descarte e limite** — discarded não participa; percentile outputs are null for empty samples; nearest-rank P50/P95/P99 are correct; retained window never exceeds 4096.
- [ ] **Step 2: Implementar agregação opt-in e campos JSONL** — habilitar com `gpui_linux::set_presentation_feedback_enabled(true)` somente quando `HERDR_APP_BENCH` estiver configurada; drenar `gpui_linux::drain_presentation_feedback()` e escrever os campos nomeados sem reiniciar outros contadores existentes.
- [ ] **Step 3: Rodar testes focados** — agregação e serialização passam; sem env var não há coleta ativa.

### Task 4: Documentação e validação no compositor

**Files:**
- Modify: `defaults/AGENTS.md`
- Modify: `src/SKILL.md`
- Modify: `docs/audit/PERFORMANCE_REPORT.md`
- Modify: `docs/audit/VALIDATION_PLAN.md`

- [x] **Step 1: Documentar semântica e limitações** — distinguir timestamp `wp_presentation` de `wl_surface.frame`, submissão GPUI e scanout físico.
- [x] **Step 2: Executar verificações focadas** — comando de teste backend da Task 2, testes de `herdr-app` pertinentes e `git diff --check`.
- [x] **Step 3: Validar em Weston isolado** — `scripts/sandbox` força X11 (`WAYLAND_DISPLAY=`), então iniciar/usar Weston isolado com Wayland preservado; confirmar protocolo e feedback apresentado. Repetir C1 estática (5 s), C3 (10 scrolls/5 s) e C4 (10 abas/30 trocas); registrar contagens e percentis do JSONL. Se compositor não suportar o protocolo, registrar `presentation_available=false` como limite, sem afirmar validação de apresentação.
