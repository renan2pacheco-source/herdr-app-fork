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
- Ferramentas: `pidstat`, `ps`, medição t0/t1 por RPC. `HERDR_BROWSER_CAPTURE_METRICS=1` ativa coleta opt-in no daemon; `herdr-browser metrics [--reset]` expõe totais e percentis dos últimos 4096 samples por estágio. O benchmark standalone segue separado.
- Apresentação da janela: executar o app num compositor Wayland isolado com `HERDR_APP_BENCH=<arquivo>`; verificar `presentation_available`, presented/discarded por segundo e percentis do JSONL. Só `wp_presentation` conta; `wl_surface.frame` mede pacing. A confirmação é do compositor, não prova scanout físico nem identifica frames browser.
- Critério: P95 capture < 8ms; P99 < 16.7ms; input->frame P95 < 34ms (C3).

## Segurança/mods
- Confirmar `may_use_browser_credentials` gate antes de qualquer mudança (`crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs:50-74`).
- Revisar defaults em `src/mods.rs:1874-1912` antes de endurecer (matriz de compatibilidade).

## Resultados
- 2026-05-13: testes alvo model sleep/recovery PASS (`relaunch_info_persists_cwd_argv_and_feeds_recovery_sleep_state`, `recovery_without_saved_relaunch_falls_back_to_space_folder_and_shell`). Runtime sandbox: NÃO EXECUTADO nesta sessão.
- 2026-12-11: sandbox isolado — sleep/wake manteve espaço e panes; fechar/reabrir após pane ausente preservou a estrutura. Cenário misto (uma pane removida do core, outra viva): recuperação marcou somente a pane perdida como `sleeping`; `space.wake` criou `t8` e manteve `t7` viva, sem duplicá-la. `scripts/sandbox status`: `errors: []`.
- 2026-12-11: regressão `recovery_snapshot_contains_only_panes_missing_after_restart` PASS; `cargo test --bin herdr-app recovery_`: 9 pass/0 fail. Restart de core sozinho mantém terminais vivos; perda real por reboot não simulada. C1-C4 continuam NÃO MEDIDOS.
- 2026-12-11: microbenchmark WebKitGTK isolado, 6 s, 1280×800, página animada (`herdr-browser-bench --duration-secs 6`): 44.12 FPS, frame P95 36.77 ms, captura P95 14.41 ms, input→frame P95 16.33 ms, CPU 2170/6006 ms. Não é daemon/GPUI nem C2 end-to-end; não atende metas de captura/frame. C1/C3/C4 têm medições exploratórias standalone no registro abaixo, mas end-to-end e métricas de estágio continuam NÃO MEDIDOS. Relatório: `docs/audit/PERFORMANCE_REPORT.md`.
- 2026-12-11: C1/C3/C4 medidos no daemon standalone com DISPLAY e XDG isolados: C1 estática seq 3→3 em 5.08 s; C3 scroll 20 frames/10.02 s (~2/s), input→frame observado P95 203.0 ms; C4 10 abas/71 trocas, RPC switch P95 141.6 ms e RSS 372236–373428 KiB. Não inclui GPUI; input inclui polling/CLI; estágio interno não foi exposto. P95/P99 de captura, input→frame visual, 5 min CPU idle e 30 min RSS permanecem NÃO MEDIDOS. Dados brutos em `/tmp/opencode/herdr-browser-perf-results.json`; detalhes em `docs/audit/PERFORMANCE_REPORT.md`.
- 2026-12-11: instrumentação daemon opt-in repetiu C1 estática (5 s), C3 scroll (10 entradas/5 s) e C4 (10 abas/30 trocas) no pane browser visível do sandbox; `metrics --reset` manteve coleta. `HERDR_APP_BENCH` registrou materializações, leituras SHM e tempo GPUI agregado durante mudanças, mas não latência de input→frame nem apresentação GPU/compositor. Resultados e limites em `docs/audit/PERFORMANCE_REPORT.md`; metas end-to-end permanecem NÃO MEDIDAS.
- 2026-12-11: `wp_presentation` + JSONL validados em Weston 15.0.1 headless privado (`--fake-seat`, runtime/socket isolados), app reconstruído com `cargo build --locked --bin herdr-app` (exit 0). `HERDR_APP_BENCH` reportou `presentation_available=true`; C1 estática: 7 registros de 1 s, 0 presented/0 discarded; C3 (10 scrolls/5 s): 11 presented/0 discarded; C4 (10 abas locais/30 trocas): 73 presented/0 discarded. Evidência bruta em `/tmp/opencode/herdr-presentation-weston/metrics.jsonl`. O backend headless confirma protocolo/JSONL, não scanout físico. Percentis são rolling entre cargas e não devem ser interpretados como resultados isolados por cenário. Estas medições curtas/CLI não validam input→pixel nem compositor com monitor físico.
- 2026-12-11: demanda rápida de captura condicionada à atividade; a comparação de C1 no pane caiu de 54,7 para 18,7 amostras/s sem cópia/publicação (viewports diferiram; corroborativa, não pareada). C2 capturou 36,9 FPS no pane (481×642), `snapshot_data` P95 9,90 ms (acima da meta 8 ms). `bun test scripts/browser-polling.test.js` (10 pass), `herdr-app check defaults/mods/herdr-browser` e `cargo test --manifest-path crates/herdr-browser/Cargo.toml` (55 pass) passaram. A execução final de `just test` passou: 254 testes de scripts e 1.854 testes Rust. A falha anterior de `window::tests::hidden_tabs_follow_the_window` não se reproduziu no baseline, no A/B isolado nem nas reexecuções focada/completa; causa não confirmada, provável intermitência. `HERDR_APP_BENCH` neste sandbox reportou `presentation_available=false`; sem FPS apresentado/scanout validado. A meta de 60 FPS e o limite `snapshot_data` P95 <8 ms não foram atingidos. Detalhes em `docs/audit/PERFORMANCE_REPORT.md`.
- 2026-12-11: agendamento daemon por prazo monotônico + polling até o prazo; C2 limpo no sandbox privado, viewport 338×642, `frame_seq` +423/7,92 s (53,39 FPS capturados), `snapshot_data` P95 3,449 ms/P99 3,676 ms. Não pareado com C2 anterior de 481×642; 60 FPS e apresentação/scanout continuam não validados. `just test` isolado passou: 254 testes JS e 1.854 Rust. Foi preciso mover temporariamente para fora de `defaults/mods/` restos locais ignorados de `herdr-bot` (somente `gpui-kit.d.ts` e `jsconfig.json`) para evitar que `build.rs` os embutisse como um mod inválido sem `main.js`; diretório restaurado após os testes. Revisão de código independente: sem findings. Detalhes em `docs/audit/PERFORMANCE_REPORT.md`.
- 2026-12-11: C2 repetido em duas janelas pareadas de 10 s, DOM confirmado em 338×642, daemon com runtime privado e Herdr cliente Wayland no Weston headless GL. Captura: 59,11 e 59,49 FPS; `requestAnimationFrame`: 59,99 e 59,88/s; feedback `wp_presentation` da janela: 57,34 e 57,52/s, sem descartes. `snapshot_data` P95 3,421/3,365 ms; cópia e publicação <0,52 ms P95. Teste diagnóstico A–B–A com polling 16/8/16 ms, no mesmo app/daemon/compositor: apresentações 57,14/57,26/57,88/s; materialização 57,34/55,10/57,98/s; sem ganho associado ao poll de 8 ms. Clone descartável removido, nenhum arquivo de código alterado. O alvo de 60 ainda não foi alcançado; stages de captura não explicam a diferença, feedback não atribui frames individuais e não prova scanout. Sem mudança de cadência após testes 15/8 ms sem ganho reproduzível. Evidência e limites em `docs/audit/PERFORMANCE_REPORT.md`.
- 2026-12-11: cliente Wayland independente no mesmo Weston GL `1400×900` atingiu 60,08/s (`96×64`, 720/720 apresentados); teste full-size atingiu 59,83/s (358/360 apresentados). Sem reiniciar Weston, C2 do Herdr ficou em 57,94 apresentações/s após cliente pequeno e 55,98/s após full-size; captura 59,42/57,78 e rAF ~60/s. Refuta teto global fixo do compositor nesse setup, mas não isola renderização/submissão GPUI de interação com carga, nem prova scanout (flags `vsync`/`fixed_rate` zerados). Probe descartável em `/tmp/opencode`, sem mudanças no produto. Detalhes: `docs/audit/PERFORMANCE_REPORT.md`.
- 2026-12-11: validação final dos registros: `bun test scripts/browser-polling.test.js` (10 pass), `cargo test --locked --manifest-path crates/herdr-browser/Cargo.toml` (58 pass: 36 lib + 20 CLI + 2 bench) e `just test` (254 scripts + 1.854 Rust, sem falhas) passaram; `git diff --check` passou. Uma execução intermediária de `just test` falhou somente no microbenchmark `tests::template::what_automatic_templating_of_the_safe_helpers_would_buy` (0,796 ms vs 0,725 ms); o teste isolado passou (0,469 ms vs 0,518 ms) e a repetição completa passou, compatível com ruído temporal do benchmark, sem mudança de código associada. Os arquivos locais ignorados `defaults/mods/herdr-bot/{gpui-kit.d.ts,jsconfig.json}` foram restaurados após cada suíte.
