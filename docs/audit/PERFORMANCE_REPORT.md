# PERFORMANCE_REPORT — Onda 0/1

## Baseline medido
| Métrica | Valor | Nota |
|---|---:|---|
| `target/release/herdr-app` | 107M | Linux x86_64 build existente |
| `herdr-app --help` | 1098 bytes | stdout |
| `herdr-app --skill` | 17816 bytes | stdout |
| `cargo test --bin herdr-app` | 745 pass / 0 fail / 2 ignored | ok |
| `cargo test -p herdr-browser` | 21 pass / 0 fail | ok |

## Medição exploratória isolada (2026-12-11)

Comando: `herdr-browser-bench --duration-secs 6`, viewport 1280×800, display
Weston privado do sandbox, HOME/XDG temporários. A página de teste anima CSS e
dispara clique a cada 500 ms. Isso mede o loop WebKitGTK do harness, não o daemon
browser completo nem a apresentação GPUI/RPC; portanto é indicativo, não aceite
C2 end-to-end.

| Métrica | Resultado | Referência |
|---|---:|---|
| Captura | 44.12 FPS; 15.61% frames perdidos | `/tmp/opencode/herdr-browser-bench-engine.json` |
| Intervalo de frame | P50 18.70 ms; P95 36.77 ms; máximo 66.70 ms | mesmo relatório |
| Custo de captura | P50 8.82 ms; P95 14.41 ms; máximo 28.51 ms | mesmo relatório |
| Input→próximo frame | P50 11.53 ms; P95 16.33 ms; 11 amostras | mesmo relatório |
| CPU do harness | 2170 ms / 6006 ms (~36% de um core) | mesmo relatório |

Resultado não atende o alvo de frame P95 16.7 ms e captura P95 8 ms. Amostra
única curta; não representa daemon, GPUI ou cargas C1/C3/C4. Teste separado com
`--snapshot-capture` teve instrumentação de estágios zerada e não é usado como
baseline comparável (`/tmp/opencode/herdr-browser-bench-snapshot.json`).

## NÃO MEDIDO (procedimento)
| Métrica | Como medir |
|---|---|
| CPU idle app/browser | `pidstat -u -p <pid> 1` por 5 min, sessão ociosa |
| RSS 30 min | amostrar `ps -o rss=` 1/min com churn de terminais/abas |
| Frame capture P50/P95/P99 end-to-end | instrumentar e expor `capture_stage_metrics` no daemon; hoje existe apenas no harness |
| Input->frame end-to-end Herdr | incluir t0 RPC e t1 apresentação GPUI; o daemon sozinho não mede o frame visível na janela |
| Startup wall-clock | `hyperfine --warmup 3 './target/release/herdr-app --help >/dev/null'` (CLI) + sandbox start isolado |

## C1/C3/C4 — daemon standalone (2026-12-11)

Executado com `target/debug/herdr-browser` e daemon próprio, `DISPLAY=:1`
(Weston privado de `scripts/sandbox`), `XDG_RUNTIME_DIR`, `XDG_STATE_HOME` e
`HOME` exclusivos em `/tmp/opencode/herdr-browser-perf`. Sem navegação externa:
C1 e C3 usam arquivos HTML locais; C4 abre 10 cópias da página estática. O
script de coleta está em `/tmp/opencode/herdr_browser_perf_run.py`; os dados
brutos em `/tmp/opencode/herdr-browser-perf-results.json`. `frame_seq` foi lido
via `herdr-browser tabs`; latência é desde o início do comando `scroll` até a
primeira leitura RPC que observou avanço, portanto inclui polling/CLI e não é
latência visual na janela.

| Carga | Resultado | Interpretação |
|---|---|---|
| C1 estática, 5.08 s | 0 frames novos (seq 3→3); RSS 181232→181168 KiB; CPU 183 ticks/5.08 s (~36% de um core assumindo 100 Hz) | Após load, a página não mudou e não houve captura nova; não equivale a taxa de apresentação. |
| C3 scroll longo, 10.02 s | 20 frames (seq 5→25), ~2.00 frames/s para 2 scrolls/s; input→frame observado P50 166.5 ms, P95 203.0 ms, máximo 207.6 ms; RSS 181268–185276 KiB | Capturas correspondem a mudanças provocadas, não a playback 60 FPS. P95 inclui polling e subprocessos da CLI. |
| C4, 10 abas, 71 trocas em 15.13 s | RPC `switch` P50 99.6 ms, P95 141.6 ms, máximo 180.4 ms; RSS 372236–373428 KiB; `frame_seq` não avançou nas páginas estáticas | Mede RPC/ativação e RSS do daemon, não fluidez da troca desenhada pelo GPUI. |

`capture_stage_metrics` está ligado ao `herdr-browser-bench` por
`start_capture_stage_metrics()` / `take_capture_stage_metrics()` em
`crates/herdr-browser/src/bin/herdr-browser-bench.rs`; não há referência a
`HERDR_BROWSER_CAPTURE_METRICS` no código do daemon. Logo P50/P95/P99 de cada
etapa, CPU idle por 5 min, RSS por 30 min e input→frame visual continuam
**NÃO MEDIDOS**. Os resultados acima são exploratórios e não satisfazem o
critério de aceite C1–C4 end-to-end.

## Top 10 custos/riscos (fora browser engine; A6 + A1)

1. **A6-P1-01 (Média/Alta)** Wakeups fixos 400ms/500ms (`window.rs:770-775,829-923,5164-5191`). Quick win: backoff idle.
2. **A6-P1-02 (Média/Alta)** `tend_terminals` faz trabalho por tick/terminal (`window.rs:2653-2694`). Quick win: gates por mudança.
3. **A6-P1-03 (Média/Alta)** `track_folders` agenda git/folder_info e pode salvar/publicar (`window.rs:2837-2906,6464-6485`). Quick win: debounce.
4. **A6-P1-04 (Média/Alta)** Caches sem poda (`seen_live/cwds/model.agents/folder_info`) (`window.rs:551,2639,2856,2894`; `model.rs:89-95,668`).
5. **A6-P1-05 (Alta/Média)** Recovery marca sleeping local sem CAS confirmado (`window.rs:3206-3219`). Risco de inconsistência.
6. **A6-P1-06 (Média/Alta)** `unwrap()` em sleep/wake (`window.rs:3418-3421,3624-3627,3686`). Quick win: early-return.
7. **A6-P1-07 (Média/Alta)** Sem watcher: poll/scan disco a cada 400ms (`window.rs:5187-5191`).
8. **A6-P1-08 (Média/Alta)** Build pesado: default inclui `android-video`; sem release LTO/strip/codegen-units (`Cargo.toml:18-23,111-120`).
9. **A6-P1-09 (Baixa/Média)** `publish_model`/sync serializam/comparam frequentemente (`window.rs:1776-2325`).
10. **A6-P1-10 (Alta/Alta)** `window.rs` monólito concentra subsistemas críticos (manutenção/regressão).

## Quick wins seguros (ordem)
1. Endurecer `unwrap()` sleep/wake (baixo risco).
2. Backoff fallback sem watcher (baixo risco).
3. Podar caches mortos com regra conservadora (não tocar `seen_live` sem teste de recovery).
4. Gate `reattach/tell_term` por mudança.
5. Instrumentação tracing de `poll/tend_terminals/track_folders/flush_documents`.

## Impacto esperado
- CPU idle e wakeups: queda mensurável (validar com pidstat/powertop).
- RAM sessão longa: estabilizar (validar RSS/map sizes).
- Confiabilidade recovery: eliminar inconsistência CAS local/remota.
