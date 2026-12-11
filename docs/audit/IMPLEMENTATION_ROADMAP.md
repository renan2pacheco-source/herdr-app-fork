# IMPLEMENTATION_ROADMAP — Herdr (baseado em evidência)

Fonte: `MASTER_PLAN.md`, `BUG_REPORT.md`, `BROWSER_AUDIT.md`, `PERFORMANCE_REPORT.md`, `REVIEW_R1.md`.

## Fase 0 — Baseline/validação (antes de otimizar)
- [x] Baseline build/testes registrado (`BASELINE.md`).
- [ ] Fechar medição end-to-end de FPS/CPU/RSS/input->frame e idle wakeups. Parcial standalone 2026-12-11: C1/C3/C4 exploratórios, sem GPUI e sem métricas por estágio; ver `PERFORMANCE_REPORT.md`.
- [x] Validar P0 sleep/recovery no `scripts/sandbox` (isolado); reboot real não simulado.

## Fase P0 — Estabilidade (corrigir/validar)
1. **Sleep workspace some** — CORRIGIDO e validado no sandbox (`model.rs:295-305`, `window.rs:2749,2935,3178-3194`).
2. **Recovery pós-restart/reboot** — CORRIGIDO e validado no sandbox (`window.rs:3159-3240`, `model.rs:347-390`); snapshot misto contém só panes perdidas. Falta: validar CAS/consistência (R1: P2) e reboot real.
3. **Wake unwrap** — CORRIGIDO nesta sessão (`window.rs:3625-3630,3687-3691`); teste alvo passou.

## Fase P1 — Browser 60fps (medir -> corrigir)
1. Expor `capture_stage_metrics` no daemon (hoje só o harness coleta) + medir C1-C4 end-to-end. Métricas exploratórias standalone já registradas.
2. A2-P0-01 (R1 ajustado): remover bloqueio síncrono de `eval_js`/espera JS no thread único (não é falta de pump). 
3. A2-P0-02: leitura RPC incremental por conexão (evitar stall 2s).
4. A2-P1-03/04/05/06: capturar só dirty/sinal, reduzir cópia/hash/publish, snapshot não bloqueante, política para abas ocultas.

## Fase P1 — Perf global
- A1/A6-P1-01/07: backoff quando idle/sem watcher (`window.rs:770-775,829-923,5164-5192`).
- A6-P1-03: debounce `track_folders`/git.
- A6-P1-04: podar caches mortos (conservador; não quebrar `seen_live` recovery).

## Fase P2 — CLI / Mods / Skills
- CLI: contrato JSON/exit codes; `--skill` curto por tópico.
- Mods: declarar capabilities por mod; reduzir defaults (`ExecuteGrant/NetworkGrant/read_roots`) com matriz de compat dos `defaults/mods`.
- Progressive disclosure: índice metadata-first.

## Critério de pronto
- P0 validado em sandbox/reboot.
- Browser: P95 capture < 8ms, P99 < 16.7ms, input->frame P95 < 34ms (C3) — medido.
- `cargo test --bin herdr-app` e `cargo test -p herdr-browser` verdes; sem regressão de recovery.
