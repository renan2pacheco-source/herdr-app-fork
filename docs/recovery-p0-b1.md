# P0-B1: Preservação de Identidade e Retomada Segura (Contrato para Fase 2)

## Escopo implementado (P0-B1)

1. **Preservação de identidade (`src/model.rs`, `src/window.rs`)**:
   - `reconnected` limpa `seen_live` e reseta `checking_closed` para permitir reconciliação após reconexão/restart do core; reconexão de máquina remota limpa `seen_live` dessa máquina.
   - `checked_closed` trata `not_found` como perda de runtime (exceto quando em `closing_terminals`) e chama `recover_lost_after_restart`, que usa `Model::merge_recovery_sleep_state` para preservar identidade de workspace/tab/pane, splits, foco e peers vivos, inclusive quando novos panes perdidos são descobertos em espaço já em `sleeping`/`waking`.
   - Saída explícita (`reason: "exited" | "killed"`) e fechamento explícito (`closing_terminals` / `terminal_ended`) continuam removendo o pane normalmente.
2. **Contraindicação de fallback para `bash` e replay de prompt (`src/model.rs`, `src/window.rs`)**:
   - `Model::is_proven_resume_argv` e `Model::recovery_argv_for_session` aceitam somente comandos exatos de 3 argumentos com `session_id` provado (não vazio e sem `-` inicial):
     - `agy --conversation <ID>`
     - `opencode --session <ID>`
     - `commandcode --session <ID>`
     - `claude --resume <ID>`
     - `codex resume <ID>`
   - `Model::recovery_sleep_state` nunca cai para `json!([])` (`bash`) quando o pane é agente (`app` ou `kind == "agent"` ou `argv` não vazio) sem receita segura ou com host divergente: preserva o esqueleto com `argv: null`, `recoverable: false`, `auto_spawn: false` e `reason` (`missing_recipe`, `unsafe_recovery_argv`, `host_mismatch`).
   - `wake_space` + `blocked_recovery_reason` bloqueiam auto-spawn quando `recoverable == false`, `auto_spawn == false`, `host_mismatch`, `argv: null`, ou `argv` não provado em estado recuperado, reportando o motivo sem sobrescrever o esqueleto.
   - `track_folders` usa `proven_relaunch_argv` + `Model::update_relaunch_record` (gravando `app`, `kind`, `machine`) sem sintetizar `--continue`.

## Contrato para a Fase 2 (Captura de `session_id` via OSC 7577 / Core)

Atualmente o `herdr-app` não recebe `session_id` do `herdr-core` na listagem de terminais, salvo se já presente no `argv` em execução ou em `report.session_id` / `status.session_id` / `session_id`.

Para habilitar retomada automática de agentes na Fase 2:
1. **`herdr-core` / `src/hc.rs`**: expor `session_id` (capturado via OSC 7577 ou claim do provider) no registro de `terminal.list` / `terminal.get` (ex.: `report.session_id` ou `session_id`) junto com `program.key` / `report.app` e `cwd` / `machine`.
2. **`src/terminal.rs` (opcional se parser local)**: caso o app também observe OSC 7577 no stream PTY, encaminhar o `session_id` associado ao terminal para `Model`.
3. **`src/window.rs` (`proven_relaunch_argv` em `track_folders`)**: já lê `report.session_id`, `status.session_id` e `session_id` e mapeia via `Model::recovery_argv_for_session(app, id)`.
4. **Regra invariável**: sem `session_id` provado, manter `recoverable: false` e `reason: "missing_recipe"` — nunca sintetizar `--continue`, `--last` ou replay de prompt.
