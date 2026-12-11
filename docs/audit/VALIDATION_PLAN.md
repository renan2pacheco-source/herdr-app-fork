# VALIDATION_PLAN — Onda 3 (critério de aceite)

## Regra
Nenhum bug fechado sem reprodução antes/depois. Nenhuma otimização sem baseline + medição depois.

## P0 já corrigido no código (validar runtime)
1. **Sleep não remove workspace**
   - Pré: workspace com 1+ abas/terminais.
   - Ação: `herdr-app do space.sleep '{"machine":"<addr>","space":"<id>"}'` (ou UI).
   - Esperado: espaço fica `dormindo`; abas/panes permanecem visíveis; nenhum prune por exit.
   - Evidência: screenshot + `herdr-app ls --json`/estado visual; log sem `terminal_ended` podando.
2. **Reboot/core restart recovery (Orca-style)**
   - Pré: workspace com panes salvos (`rest.relaunch` populado).
   - Ação: matar/reiniciar `hc`/core; reabrir app.
   - Esperado: panes perdidos não somem; espaço marcado `dormindo (perdido após restart; acorde para retomar)`; `space.wake` relança.
   - Evidência: `view.json`/doc mostra `rest.sleep.state=sleeping`, `rest.relaunch.cwd/argv`; wake restaura.
3. **Validação isolada (sandbox)**
   - `scripts/sandbox up` (ambiente isolado; não usar display real).
   - `scripts/sandbox do` para disparar sleep/wake/restart controlado.
   - Registrar saída em seção "Resultados".

## Validação técnica mínima por mudança
- `cargo test --bin herdr-app` (ou testes alvo + suíte completa antes de merge).
- `cargo test -p herdr-browser`.
- `just test` quando alterar scripts/docs/contratos cobertos.

## Medições browser (60fps) — C1-C4
- C1: HTML estático local. C2: animação CSS. C3: scroll longo. C4: 10 abas, troca rápida.
- Métricas: FPS (`frame_seq` delta/s), capture_stage P50/P95/P99, input->frame P50/P95/P99, CPU%/RSS daemon.
- Ferramentas: `HERDR_BROWSER_CAPTURE_METRICS=1`, `pidstat`, `ps`, medição t0/t1 por RPC.
- Critério: P95 capture < 8ms; P99 < 16.7ms; input->frame P95 < 34ms (C3).

## Segurança/mods
- Confirmar `may_use_browser_credentials` gate antes de qualquer mudança (`crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs:50-74`).
- Revisar defaults em `src/mods.rs:1874-1912` antes de endurecer (matriz de compatibilidade).

## Resultados
- 2026-05-13: testes alvo model sleep/recovery PASS (`relaunch_info_persists_cwd_argv_and_feeds_recovery_sleep_state`, `recovery_without_saved_relaunch_falls_back_to_space_folder_and_shell`). Runtime sandbox: NÃO EXECUTADO nesta sessão.
- 2026-12-11: sandbox isolado — sleep/wake manteve espaço e panes; fechar/reabrir após pane ausente preservou a estrutura. Cenário misto (uma pane removida do core, outra viva): recuperação marcou somente a pane perdida como `sleeping`; `space.wake` criou `t8` e manteve `t7` viva, sem duplicá-la. `scripts/sandbox status`: `errors: []`.
- 2026-12-11: regressão `recovery_snapshot_contains_only_panes_missing_after_restart` PASS; `cargo test --bin herdr-app recovery_`: 9 pass/0 fail. Restart de core sozinho mantém terminais vivos; perda real por reboot não simulada. C1-C4 continuam NÃO MEDIDOS.
- 2026-12-11: microbenchmark WebKitGTK isolado, 6 s, 1280×800, página animada (`herdr-browser-bench --duration-secs 6`): 44.12 FPS, frame P95 36.77 ms, captura P95 14.41 ms, input→frame P95 16.33 ms, CPU 2170/6006 ms. Não é daemon/GPUI nem C2 end-to-end; não atende metas de captura/frame. C1 estática, C3 scroll, C4 10 abas e métricas end-to-end continuam NÃO MEDIDOS. Relatório: `docs/audit/PERFORMANCE_REPORT.md`.
