# BROWSER_AUDIT — Onda 1 (A2)

## Área / meta
Browser `herdr-browser` (WebKitGTK offscreen + daemon unix RPC + SHM BGRA) e bridge JS `__herdrBrowserRpc`. Meta: causas reais de travamento/engasgo/queda FPS + plano 60fps/P95/P99.

## Fatos confirmados
- `crates/herdr-browser/src/bin/herdr-browser.rs:1348-1505` — `run_daemon`: loop single-thread; `pump_events()` + `capture_frames()` + `sleep(4ms)`; captura 16ms ativo (<2.5s atividade) / 50ms idle.
- `crates/herdr-browser/src/bin/herdr-browser.rs:1088-1129` — `read_request_line`: read timeout 50ms, deadline 2s; em timeout/WOULDBLOCK bombeia GTK mas não captura/accepta outros de forma completa.
- `crates/herdr-browser/src/engine/webkit.rs:576-715` — `capture_frames`: itera abas; ativa sempre elegível (`dirty || frame_seq==0 || is_active`); background throttling `tick % 25`.
- `crates/herdr-browser/src/engine/webkit.rs:1477-1547` — `eval_js`: espera callback JS com `sleep(2ms)` **sem bombear GTK main context**.
- `crates/herdr-browser/src/engine/webkit.rs:2082-2177` — `capture_snapshot_frame`: espera snapshot até 12ms com sleep 1ms; pode ficar pendente.
- `crates/herdr-browser/src/engine/webkit.rs:2219-2232` — `write_shm_frame`: tmp+flush+rename atômico por frame.
- `crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs:22-74,125-187` — bridge JS: timeout 1500ms default / 12000ms wait; 1 req/resp por conexão.

## Top hotspots (causalidade)

| ID | Sev | Conf | Causa raiz -> sintoma | Evidência | Correção mínima |
|---|---:|---:|---|---|---|
| A2-P0-01 | P0 | Alta | `eval_js` espera callback sem pump GTK -> JS não progride -> RPC trava/timeout 5s | `webkit.rs:1477-1547` | bombear `gtk::main_iteration_do`/contexto com deadline |
| A2-P0-02 | P0 | Alta | `read_request_line` bloqueia até 2s no thread principal -> loop de captura/RPC stalls | `herdr-browser.rs:1088-1129,1411-1477` | leitura incremental por conexão (state machine) |
| A2-P1-03 | P1 | Alta | aba ativa capturada mesmo sem dirty + hash full-frame recorrente -> CPU/jitter idle | `herdr-browser.rs:1485-1500`; `webkit.rs:576-590,604-669,2078-2080` | capturar só dirty/sinal de dano; backoff |
| A2-P1-04 | P1 | Alta | compare/copy/write SHM síncronos no main thread -> picos bloqueantes | `webkit.rs:604-711,2138-2232` | reduzir cópias, evitar full compare quando seguro, buffer reuso |
| A2-P1-05 | P1 | Alta | snapshot path busy-wait 12ms e pending recorrente -> jitter periódico | `webkit.rs:2082-2117` | snapshot não bloqueante; consumir callback no tick |
| A2-P1-06 | P1 | Alta | `bgra_buf` por aba + bg capture periódico -> RAM/CPU sobem com N abas | `webkit.rs:74-100,576-590,621-674,2159` | capturar sob demanda; soltar buffer de abas ocultas |
| A2-P1-07 | P1 | Média | `page.screenshot` faz ensure_frame+encode PNG síncrono -> bloqueio de centenas ms | `herdr-browser.rs:2007-2112`; `webkit.rs:727-742` | async/worker para encode; timeout claro |
| A2-P2-08 | P2 | Alta | fila RPC single-thread sem budget justo; 1 item pendente por iteração + sleep fixo | `herdr-browser.rs:1185-1224,1399-1501` | drenar por budget; priorizar readonly |
| A2-P2-09 | P2 | Média | input não marca dirty/needs_capture -> frame stale até tick/poll | `webkit.rs:1549-1683,871-876,2078-2080` | marcar dirty pós-input aceito |
| A2-P2-10 | P2 | Alta | bloco `page.wait` duplicado/inacessível -> risco de divergência | `herdr-browser.rs:1417-1465` | remover duplicata e centralizar parse/enqueue |
| A2-P2-11 | P2 | Média | `page.wait` reavalia com eval_js frequente + captura em path sync | `herdr-browser.rs:1244-1735` | unificar wait async com backoff/coalescing |
| A2-P3-12 | P3 | Alta | SHM `.bgra` não é removido no close_tab; cleanup só startup/shutdown | `webkit.rs:894-900,2018-2040,2219-2232`; `herdr-browser.rs:1503` | unlink no close_tab/drop |

## Plano de medição 60fps/P95/P99 (obrigatório)
- **Métricas:** `capture_stage_metrics` (cairo/pixbuf/snapshot/hash/copy/publish) P50/P95/P99; FPS (`frame_seq` delta/s); CPU%/RSS daemon; latência input->frame (t0 evento, t1 frame_seq/mtime SHM); latência RPC por método.
- **Cargas:** C1 página estática; C2 animação CSS; C3 scroll longo; C4 10 abas com troca rápida.
- **Ambiente:** Linux isolado, viewport/scale fixos, sem outros apps pesados; daemon dedicado com state dir/XDG_RUNTIME_DIR temporários.
- **Comando base:** `HERDR_BROWSER_CAPTURE_METRICS=1 herdr-browser daemon` (expor dump periódico; hoje métrica existe mas falta superfície de coleta).
- **Critério 60fps:** frame budget 16.7ms; `capture_total` P95 < 8ms, P99 < 16.7ms; input->frame P95 < 34ms em C3; sem queda sustentada em C2.

## Limites
- NÃO MEDIDO em runtime (sem executar daemon/app aqui).
- Não auditei consumidor SHM no shell/UI além do contrato RPC/SHM.
