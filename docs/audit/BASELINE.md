# Baseline — Auditoria Herdr (Onda 0)

## Identidade verificada
- Checkout: `/home/renan/.local/share/opencode/worktree/b975f5/herdr-parity-integration`
- Fork: `github-private=https://github.com/renan2pacheco-source/herdr-app-fork.git` (fetch/push)
- Origin local: `/tmp/opencode/herdr-app-feature`
- Branch: `master`
- HEAD: `8dc6e08` — `fix(sleep): keep sleeping spaces and recover lost panes after core restart`
- Versões: `herdr-app 0.1.20`, `herdr-shell 0.7.1`, `herdr-browser 0.1.0` (Apache-2.0, Rust 2024)

## Comparação externa (fonte verificada)
- Rune: `/tmp/opencode-rune` clone raso de `https://github.com/anomalyco/opencode-rune`
- Rune HEAD: `4869f5e`
- Rune licença: MIT
- Observação: produto/stack diferente; usar apenas como referência de ideias portáveis.

## Baseline de build/teste (medido nesta sessão)
| Item | Valor | Status |
|---|---:|---|
| `target/release/herdr-app` | 107M | Medido |
| `herdr-app --help` (bytes) | 1098 | Medido |
| `herdr-app --skill` (bytes) | 17816 | Medido |
| `cargo test --bin herdr-app` | 745 pass / 0 fail / 2 ignored | Medido |
| `cargo test -p herdr-browser` | 21 pass / 0 fail | Medido |

## Baseline NÃO medido (pendente)
- FPS médio / frame-time P95/P99 (idle, scroll, animação, troca de abas)
- CPU%/RSS do `herdr-app` e `herdr-browser` em idle e carga
- Latência input->frame browser
- Tempo de startup wall-clock (cold/warm)
- RSS em sessão longa (30 min)

## Correções P0 já aplicadas no fork (validar runtime)
- Sleep não remove workspace: guarda `pane_sleep_managed` em `src/model.rs` e poda bloqueada em `src/window.rs`.
- Recovery pós-restart/reboot: `rest.relaunch` (cwd+argv) + `seen_live`; `not_found` nunca visto live marca espaço como `sleeping` em vez de podar.

## Limitações desta auditoria
- Subagentes da rodada anterior: 5/6 falharam sem relatório (permissão negada/erro). Esta rodada relança com briefings específicos.
- Upstream `herdrdev/herdr-app` não clonado localmente: comparação upstream pendente.
- Sem modelos pagos/fallback.
