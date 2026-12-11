# ARCHITECTURE_AUDIT — Onda 1 consolidada (A1)

## Área / meta
Mapear runtime/estado/persistência/invariantes do fork Herdr para evitar regressão em sleep/recovery/browser/CLI.

## Arquivos inspecionados
`src/main.rs`, `src/window.rs`, `src/core.rs`, `src/model.rs`, `src/mods.rs`, `src/terminal.rs`, `src/hc.rs`, `src/mirror_sync.rs`, `defaults/AGENTS.md`, `src/SKILL.md`, `Cargo.toml`, `justfile`, git remotes/log.

## Fatos confirmados
- `src/main.rs:78-114` — `main` parseia args (inclui `--home`, `--skill`, `check`, `shot`, `do/ls/commands`) e entra em GUI/control path.
- `src/window.rs:541-776` — `AppWindow::new` monta estado, carrega config/layout, cria tasks de visibilidade/poll/reload, conecta loops de core.
- `src/window.rs:829-957` — task de subscribe core: aplica `documents_updated`, recebe eventos `TerminalEvent::*`, chama `terminals_listed`/`tend_terminals`, reconecta com backoff.
- `src/window.rs:2649-2694` — `tend_terminals` executa `reconcile()` + refresh de status/seen + `track_folders()` + reattach/tell_term + sync/publish.
- `src/window.rs:2740-2776` — `reconcile` ignora panes `pane_sleep_managed()`, detecta terminais faltantes e chama `check_closed`.
- `src/window.rs:3144-3199` — `check_closed/checked_closed` preserva pane sleep-managed; `not_found` nunca visto em `seen_live` tenta recovery.
- `src/window.rs:3206-3219` — `recover_lost_after_restart` seta `sleep_state` de recovery (`recovery_sleep_state`), salva/publica/flush docs.
- `src/window.rs:3348-3707` — `sleep_space`/`wake_space` fazem CAS no doc (`space.rest.sleep`), matam/respawnam terminais, checkpointam erro/estado.
- `src/model.rs:270-410` — `pane_sleep_managed`, `update_relaunch`, `recovery_sleep_state` persistem/interpretam estado de sleep/relaunch em `space.rest`.
- `src/hc.rs`/`src/core.rs` — cliente do daemon `hc` (JSON-RPC unix socket), geração de conexão e eventos de terminal.
- `src/mirror_sync.rs:12-120` — slots por máquina + CAS/round timeout para doc/layout.

## Diagrama textual (runtime)
`herdr-app main`
 -> `AppWindow::new` (GPUI window + tasks)
   -> task UI poll 400ms (`poll`, `flush_documents`, reload config/layout/mods)
   -> task subscribe core 500ms loop (`subscribe` eventos) -> `terminals_listed` -> `tend_terminals`
      -> `reconcile` -> `check_closed` (core `terminal.get`)
      -> `track_folders` (cwd/git) -> `update_relaunch`
      -> `sync/publish/refresh_snapshot_mods`
   -> comandos (space.sleep/wake) -> CAS em `doc.spaces[].rest.sleep` -> kill/respawn terminais
`hc` daemon (externo) mantém PTYs vivos; app reanexa por subscribe/listing.

## Invariantes (não quebrar)
| Invariante | Evidência | Motivo |
|---|---|---|
| Pane em sleep não pode ser podado por evento de exit | `window.rs:2749,2935,3178-3194` + `model.rs:295-305` | evita sumir workspace dormindo |
| Recovery só para terminal salvo `not_found` nunca visto no core atual | `window.rs:2639,3181-3194` (`seen_live`) | evita converter saída real em “dormindo” |
| Relançamento persiste por pane (`cwd`,`argv`,`tab`) | `model.rs:307-349` (`rest.relaunch`) | permite wake após restart/reboot |
| Sleep/wake usa CAS de documento (`sleeping/stopping/waking`) | `window.rs:3360-3465,3600-3651` | evita corrida multi-cliente |
| Labels `herdr.space/tab` identificam terminal do app | `defaults/AGENTS.md`, `window.rs` spawn path / model address | reattach/adoção correta |

## Achados
### A1-P1-01 | Severidade P1 | Confiança Alta | Status Confirmado
- **Sintoma:** crescimento de memória/estado em sessão longa.
- **Causa raiz:** `seen_live` só acumula; `cwds/model.agents/model.folder_info` não têm poda clara por terminal morto.
- **Evidência:** `window.rs:551,2639,2856,2894`; `model.rs:89-95,668`.
- **Reprodução:** Não reproduzido (análise estática).
- **Impacto:** RAM/CPU em scans; degradação lenta.
- **Correção mínima:** podar caches para terminais vivos/referenciados por panes/snapshots sleep.
- **Esforço:** M. **Risco:** médio (não podar dado usado por recovery). **Dependências:** semântica `seen_live`/recovery.
- **Validação:** teste churn de terminais + medir tamanho dos mapas/RSS.

### A1-P1-02 | Severidade P1 | Confiança Média | Status Confirmado
- **Sintoma:** workspace pode ficar “dormindo” localmente sem garantia de persistência remota em recovery.
- **Causa raiz:** `recover_lost_after_restart` salva/flush docs mas não espera CAS confirmado como `sleep_space/wake_space`.
- **Evidência:** `window.rs:3206-3219` vs `3348-3477,3589-3651`.
- **Reprodução:** Não reproduzido (precisa falha CAS/doc).
- **Impacto:** inconsistência multi-cliente/UI após restart.
- **Correção mínima:** estado “recovery pending” até confirmação, ou reutilizar fluxo com confirmação.
- **Esforço:** M. **Risco:** médio. **Dependências:** mirror_sync.
- **Validação:** simular falha de doc.get/set no sandbox isolado.

### A1-P1-03 | Severidade P1 | Confiança Alta | Status Confirmado
- **Sintoma:** wakeups/IO periódicos em idle.
- **Causa raiz:** loops fixos 400ms/500ms + reload/scan quando sem watcher.
- **Evidência:** `window.rs:770-775,829-923,5164-5191`.
- **Reprodução:** Não reproduzido (sem profiler).
- **Impacto:** CPU/bateria.
- **Correção mínima:** backoff adaptativo/fallback menos frequente sem watcher.
- **Esforço:** P/M. **Risco:** baixo/médio (atraso de hot-reload). **Dependências:** files watcher.
- **Validação:** pidstat/powertop 5 min ocioso antes/depois.

### A1-P2-04 | Severidade P2 | Confiança Alta | Status Confirmado
- **Sintoma:** crash potencial em caminhos de sleep/wake por `unwrap()`.
- **Causa raiz:** invariantes assumidas após checks (`space_mut(...).unwrap()` etc.).
- **Evidência:** `window.rs:3418-3421,3624-3627,3686`.
- **Reprodução:** Não reproduzido.
- **Impacto:** queda de app em race/refactor.
- **Correção mínima:** early-return com `command_error`.
- **Esforço:** P. **Risco:** baixo. **Dependências:** nenhuma.
- **Validação:** testes de comandos com estado inesperado.

### A1-P2-05 | Severidade P2 | Confiança Alta | Status Confirmado
- **Sintoma:** alto risco de regressão/manutenção.
- **Causa raiz:** `window.rs` monólito concentra loops, sync, recovery, UI, mods.
- **Evidência:** `window.rs` (10k+), funções críticas em um único tipo.
- **Reprodução:** N/A (estrutural).
- **Impacto:** manutenção/bugs cruzados.
- **Correção mínima:** extrair módulos internos por fatia (`sleep_wake`, `terminal_reconcile`, `folder_tracking`).
- **Esforço:** G. **Risco:** alto se big-bang. **Dependências:** testes.
- **Validação:** extração mecânica incremental + suíte existente.

## Medições
- NÃO MEDIDO — CPU idle/wakeups: `pidstat -u -p <pid> 1` por 5 min.
- NÃO MEDIDO — crescimento de caches/RSS: sessão longa com churn de terminais.
- NÃO MEDIDO — recovery com falha de CAS: sandbox com core/doc isolado.

## Handoffs/limites
- Handoff A2: detalhes de bloqueio do WebKit/browser daemon.
- Handoff A5: policy de capabilities/mods.
- Limite: upstream `herdrdev/herdr-app` não clonado localmente (divergência completa pendente).
