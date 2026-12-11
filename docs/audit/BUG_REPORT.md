# BUG_REPORT — consolidado Onda 0/1

## P0 (corrigidos no código, validar runtime)

### BUG-P0-01 Sleep removia workspace
- **Status:** Corrigido no código (não medido em runtime nesta sessão).
- **Sintoma:** ao dormir workspace, abas/panes sumiam.
- **Causa raiz:** kill do sleep emitia exit/closed e `reconcile/terminal_ended/checked_closed` podavam pane→tab→space.
- **Evidência:** guard `pane_sleep_managed` em `src/model.rs:295-305`; checks em `src/window.rs:2749,2935,3178-3194`.
- **Correção aplicada:** ignorar poda quando pane/space está em transição de sleep.
- **Validação:** `cargo test --bin herdr-app` = 745 pass/0 fail/2 ignored. Pendente: sandbox visual + reboot real.

### BUG-P0-02 Restart/reboot perdia workspaces/agentes
- **Status:** Corrigido no código (modelo “dormindo + retomar”, estilo Orca).
- **Sintoma:** após fechar/reabrir em reboot, terminais salvos viravam `not_found` e eram podados.
- **Causa raiz:** ausência de distinção “nunca visto live neste core” vs saída real; sem relaunch persistido.
- **Evidência:** `seen_live` (`src/window.rs:551,2639`), persistência relaunch (`src/model.rs:307-349`), recovery (`src/window.rs:3181-3219`, `recovery_sleep_state` `src/model.rs:351-410`).
- **Correção aplicada:** marcar espaço sleeping com snapshot de relaunch e acordar via wake existente.
- **Validação:** testes `relaunch_info_persists_cwd_argv_and_feeds_recovery_sleep_state`, `recovery_without_saved_relaunch_falls_back_to_space_folder_and_shell` passando. Pendente: simular reboot/core restart em sandbox isolado.

## P1 (confirmados por evidência estática)

### BUG-P1-01 Browser pode congelar por eval_js sem pump
- **Fonte:** A2-P0-01.
- **Evidência:** `crates/herdr-browser/src/engine/webkit.rs:1477-1547` (polling com sleep, sem pump GTK), contraste `1400-1475`.
- **Impacto:** RPC/automação trava até timeout.
- **Correção mínima:** bombear main context durante espera de JS com deadline.
- **Validação:** medir P95 `page.eval/snapshot` sob carga.

### BUG-P1-02 Browser RPC read bloqueia loop principal
- **Fonte:** A2-P0-02.
- **Evidência:** `crates/herdr-browser/src/bin/herdr-browser.rs:1088-1129,1411-1477`.
- **Impacto:** cliente lento pode travar captura/RPC por ~2s.
- **Correção mínima:** leitura incremental não bloqueante por conexão.

### BUG-P1-03 Recovery sleeping local sem CAS confirmado
- **Fonte:** A6-P1-05 / A1-P1-02.
- **Evidência:** `src/window.rs:3206-3219` vs `3348-3477,3589-3651`.
- **Impacto:** inconsistência local/remota em falha de doc.
- **Correção mínima:** “recovery pending” até CAS ok ou reuso do fluxo confirmado.

### BUG-P1-04 Polling/wakeups fixos idle
- **Fonte:** A6-P1-01/A1-P1-03.
- **Evidência:** `src/window.rs:770-775,829-923,5164-5191`.
- **Impacto:** CPU/bateria.
- **Correção mínima:** backoff adaptativo e fallback menos frequente sem watcher.

### BUG-P1-05 Caches sem poda em sessão longa
- **Fonte:** A6-P1-04/A1-P1-01.
- **Evidência:** `src/window.rs:551,2639,2856,2894`; `src/model.rs:89-95,668`.
- **Impacto:** RAM/CPU crescentes.
- **Correção mínima:** poda por terminais vivos/referenciados.

## P2 (amostra)
- `A6-P1-06` unwrap em sleep/wake (`src/window.rs:3418-3421,3624-3627,3686`).
- `A2-P2-08` fila RPC single-thread sem budget justo (`herdr-browser.rs:1399-1501`).
- `A2-P2-12` SHM frames não removidos no close_tab (`webkit.rs:894-900,2219-2232`).

## Não medido
- FPS real, P95/P99 input->frame, CPU%/RSS em cargas C1-C4, vazamento real de memória em 30 min.
