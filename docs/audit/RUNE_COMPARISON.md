# RUNE_COMPARISON — Onda 1 consolidada (A3, evidência direta)

## Fontes verificadas
- Rune: `/tmp/opencode-rune` (`https://github.com/anomalyco/opencode-rune`, HEAD `4869f5e`, licença MIT `LICENSE`).
- Herdr: fork local `master@8dc6e08`.

## Fatos confirmados (evidência)
- `README.md` (Rune): “OpenCode Desktop, rewritten from scratch in Rust on Rune”; browser pane CEF sidecar `apps/browser-engine` “fetched lazily on demand. If you never open it, you never pay for it.”; traz `--snap/--tree/--script` e menção a perf/PGO.
- `Cargo.toml` (Rune): workspace inclui `crates/browser-pane`, `crates/browser-policy`, `crates/browser-extensions`; `exclude = ["apps/browser-engine", ...]` (sidecar fora do workspace).
- `ARCHITECTURE.md` (Rune): separa Tier 1 plugins Psychoscript JS, Tier 2 features crates, Tier 3 crates, Tier 4 apps; browser isolado por sidecar/policy.
- Herdr: `crates/herdr-browser` usa WebKitGTK offscreen + daemon unix RPC + SHM BGRA (`crates/herdr-browser/src/bin/herdr-browser.rs`, `engine/webkit.rs`); bridge JS `__herdrBrowserRpc` (`crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs:22-74`).
- Herdr build/peso: release 107M, default inclui `android-video` (`Cargo.toml:18-23`).

## Tabela adotar / adaptar / rejeitar

| Ideia | Evidência Rune | Equivalente Herdr | Decisão | Risco/licença |
|---|---|---|---|---|
| Browser engine pesado lazy/on-demand | README + `apps/browser-engine` excluído do workspace | daemon `herdr-browser` já separado; inicia sob demanda por RPC (`ipc.rs` spawn/connect) | **Adaptar**: garantir stop/idle shutdown agressivo e métricas | baixo; sem copiar código |
| Isolamento por processo + policy explícita | `crates/browser-policy`, `net-trust`, `authenticode` | socket unix same-user (`ipc.rs`), sem policy crate dedicada | **Adaptar**: camada de policy/allowlist para URLs/ações sensíveis | médio (comportamento) |
| Harness diagnóstico (`--snap/--tree/--script`) | README/ARCHITECTURE | `scripts/sandbox shot`, métricas browser parciais | **Adaptar**: cenário de capture reproduzível para C1-C4 | baixo |
| Instrumentação de perf dedicada | `rune-perf-monitor` (workspace dep) | `HERDR_BROWSER_CAPTURE_METRICS` existe mas pouco exposto | **Adotar ideia**: expor dump P50/P95/P99 | baixo |
| Plugins JS com contract versionado | `opencode-plugin-spec`, `plugins/*` | mods JS + capabilities (`src/mods.rs`, `api/`) | **Adaptar**: contract/capabilities mínimas por mod | médio (compat defaults) |
| LTO/PGO/release profiles disciplinados | README menciona PGO/LTO profiles | sem `[profile.release]` tuning explícito (`Cargo.toml:111-120`) | **Adaptar**: medir perfil release slim/LTO | baixo/médio (debug/crash) |
| Trocar WebKitGTK por CEF sidecar | sidecar CEF no Rune | WebKitGTK integrado no Herdr | **Rejeitar** | alto (tamanho, licença operacional, integração GPUI) |
| Reescrever UI no engine Rune | stack Rune própria | stack GPUI vendored | **Rejeitar** | altíssimo / reescrita |

## Limites
- NÃO MEDIDO: desempenho real Rune vs Herdr.
- Não copiado código MIT; apenas ideias. Qualquer porte futuro deve manter atribuição/licença quando aplicável.
