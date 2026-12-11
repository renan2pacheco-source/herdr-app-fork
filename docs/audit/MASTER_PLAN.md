# Plano mestre v2 — Auditoria e otimização do ecossistema Herdr (específico por subagente)

## 0) Baseline verificado (fatos, não suposições)
- **Checkout auditado (fork local):** `/home/renan/.local/share/opencode/worktree/b975f5/herdr-parity-integration`
- **Git:** `github-private=https://github.com/renan2pacheco-source/herdr-app-fork.git`, `origin=/tmp/opencode/herdr-app-feature`, branch `master`, HEAD `8dc6e08`.
- **Versões:** `herdr-app 0.1.20` (Rust 2024, Apache-2.0), `herdr-shell 0.7.1`, `herdr-browser 0.1.0`.
- **Stack real:** Rust + GPUI vendored (`gpui-pre`) + Ghostty (`ghostty-sys`) + QuickJS (`herdr-shell`) + WebKitGTK (`crates/herdr-browser`, Linux) + mods JS (`defaults/`).
- **Rune (fonte confirmada):** `https://github.com/anomalyco/opencode-rune` clonado read-only em `/tmp/opencode-rune` @ `4869f5e`, licença MIT. Produto/stack diferente (Rune + sidecar CEF lazy) — comparar só por evidência.
- **Upstream Herdr:** `herdrdev/herdr-app` **não está clonado localmente**. Comparação upstream = `PENDENTE` até clone read-only existir; não inventar.
- **Medições já coletadas:** release `herdr-app` 107M; `--help` 1098 bytes; `--skill` 17816 bytes; `cargo test --bin herdr-app` = 745 pass/0 fail/2 ignored; `cargo test -p herdr-browser` = 21 pass/0 fail.
- **Já corrigido nesta sessão (validar runtime):** sleep não poda workspace; reboot marca espaço como dormindo com `rest.relaunch` (cwd+argv) quando terminal salvo é `not_found` e nunca foi visto live.

## 1) Regras globais (obrigatórias para todos os subagentes)
- **Modelo:** mesmo modelo gratuito da sessão principal. Omitir `model` (herda). Proibido modelo pago/fallback.
- **Somente leitura:** proibido editar código, commitar, instalar deps, rodar app real, matar `hc`/app/core do usuário, alterar git state. Usar apenas read/glob/grep e comandos read-only seguros.
- **Sandbox:** qualquer execução de binário Herdr só com `HERDR_APP_HOME` isolado + core isolado; nunca `target/*/herdr-app` nu.
- **Evidência:** toda afirmação relevante inclui `path:linha` + símbolo/trecho + cadeia causal. Rotular `Confirmado | Inferido | Não medido`.
- **Sem achismo:** não declarar FPS/CPU/RAM/leak/ganho/correção sem reprodução, medição ou prova estática explícita.
- **Sem duplicação:** cada agente tem “dono de arquivos”; se achar algo fora do escopo, registrar como `handoff` (1 linha) e não aprofundar.
- **Formato:** devolver SOMENTE o relatório do template (seção 3). Sem patch, sem refactor, sem código novo.

## 2) Mapa de subagentes (missão, meta, escopo)

| ID | Tipo | Missão | Meta de conclusão (DoD) | Dono de arquivos | Não fazer |
|---|---|---|---|---|---|
| A1 | `explore` | Arquitetura/runtime/fork | Mapa textual `main->window->core/hc->terminal->model->persistência` + tabela de invariantes + 5 achados priorizados | `Cargo.toml`, `src/main.rs`, `src/core.rs`, `src/window.rs`, `src/model.rs`, `src/mods.rs`, `src/terminal/*`, `defaults/*`, `justfile`, `docs/` | Não auditar WebKit interno nem Rune |
| A2 | `explore` | Browser engine (P0 prioridade) | Top 10 hotspots com causalidade fim-a-fim + plano de medição 60fps | `crates/herdr-browser/**`, `crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs`, trechos de integração browser em `src/window.rs` | Não auditar CLI/mods gerais |
| A3 | `explore` | Comparação Rune | Tabela adotar/adaptar/rejeitar com evidência dos 2 lados + licença/risco | `/tmp/opencode-rune/**`, `crates/herdr-browser/**` (somente interface comparável) | Não copiar código; não usar fonte não verificada |
| A4 | `explore` | CLI/DX agente | Matriz comando×contrato×gap×fix mínimo + baseline bytes/latência planejado | `src/main.rs`, `src/SKILL.md`, `defaults/AGENTS.md`, `scripts/docs*`, `crates/herdr-browser/src/bin/herdr-browser.rs` (CLI) | Não mexer em UI/browser |
| A5 | `explore` | Mods/skills/segurança | Matriz de capabilities/superfície de ataque + plano least-privilege compatível | `src/mods.rs`, `crates/herdr-shell/**`, `defaults/mods/**`, `api/**`, `scripts/*mod*` | Não confundir com skills do host |
| A6 | `explore` | Performance global/confiabilidade | Top 10 custos/riscos fora browser + medições a coletar + quick wins | `src/window.rs`, `src/model.rs`, `src/core.rs`, `src/terminal/*`, `Cargo.toml`, `scripts/sandbox` | Não repetir deep browser |
| R1 | `code-reviewer` | Revisão adversarial técnica | Veredito por achado (aceitar/ajustar/rejeitar) + severidade final | relatórios A1-A6 + arquivos citados | Não propor novo escopo |
| R2 | `security-auditor` | Revisão segurança | Achados P0-P3 de segurança com pré-condição e mitigação mínima | A2/A4/A5 + `src/mods.rs`, `crates/herdr-browser/src/ipc.rs` | Não “hardening” genérico sem evidência |

## 3) Template obrigatório (saída de cada agente)
1. **Área / meta**
2. **Arquivos inspecionados**
3. **Fatos confirmados** (`path:linha` — símbolo — fato)
4. **Achados** (repetir por item):
   - `ID`: `A2-P1-01` | `Severidade`: P0-P3 | `Confiança`: Alta/Média/Baixa | `Status`: Confirmado/Inferido
   - `Sintoma`: o que o usuário percebe
   - `Causa raiz`: cadeia causal (gatilho -> mecanismo -> efeito)
   - `Evidência`: `path:linha` + trecho/símbolo
   - `Reprodução`: passos ou `Não reproduzido (motivo)`
   - `Impacto`: UX / CPU / GPU / RAM / segurança / manutenção
   - `Correção mínima`: mudança localizada (sem rewrite)
   - `Esforço`: P/M/G | `Risco regressão`: baixo/médio/alto | `Dependências`
   - `Validação`: teste/benchmark/comando de aceite
5. **Medições:** valor ou `NÃO MEDIDO — comando/procedimento`
6. **Handoffs / limites:** 1 linha por item fora de escopo

## 4) Briefings detalhados (o que cada subagente deve fazer)

### A1 — Arquitetura / Fork
- **Objetivo:** impedir regressão ao tocar lifecycle/sleep/browser/CLI.
- **Inspecionar primeiro:** `src/main.rs`, `src/window.rs` (`new`, loop subscribe/poll, `reconcile`, `track_folders`, `terminal_ended`, `checked_closed`, `recover_lost_after_restart`), `src/model.rs` (sleep/relaunch), `src/core.rs`.
- **Perguntas:**
  1. Fluxo real de boot: quem cria window/core/subscriptions/tasks? (`src/main.rs`, `window.rs: new/poll/tasks`)
  2. Qual estado persiste onde (`view.json`, `space.rest.sleep`, `space.rest.relaunch`, core daemon)? o que sobrevive a close app / reboot / sleep?
  3. Boundaries: thread GPUI vs background executor vs `hc` daemon vs browser daemon.
  4. Invariantes: IDs de pane/tab/space, labels `herdr.space/tab`, `seen_live`, `core_generation`, snapshots de sleep.
  5. Divergência fork/upstream: o que dá para provar localmente (git remotes/history) e o que é pendente.
- **Comandos read-only úteis:** `git remote -v; git log --oneline -n 10; rg -n "pane_sleep_managed|recover_lost_after_restart|seen_live|relaunch|sleep" src/window.rs src/model.rs`.
- **DoD:** 1 diagrama textual + 1 tabela de invariantes + 5 achados com ID.

### A2 — Browser deep-dive (PRIORIDADE MÁXIMA)
- **Objetivo:** encontrar causas reais de travamento/engasgo/queda FPS no browser.
- **Inspecionar primeiro:** `crates/herdr-browser/src/bin/herdr-browser.rs` (`run_daemon`, wait loop, capture interval), `crates/herdr-browser/src/engine/webkit.rs` (`capture_frames`, `capture_snapshot_frame`, `write_shm_frame`, input/scroll/resize`), `ipc.rs`, `scripts.rs`, `storage.rs`, `crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs`.
- **Perguntas:**
  1. Onde o loop bloqueia? medir por código: `pump_events`, `capture_frames`, SHM write, JSON-RPC read, sleeps fixos.
  2. Custo por frame: quantas cópias/hash/alloc por tab por tick? (paths cairo/pixbuf/snapshot)
  3. Semântica `dirty/frame_seq/last_frame_sig/document_generation`: quando captura desnecessária? quando pode perder update?
  4. Escala N abas: ativa vs background (`tick % 25`), memória de `bgra_buf` por aba.
  5. Input latency: caminho scroll/click/key -> WebKit -> dirty -> capture -> SHM -> UI.
  6. Falhas: socket stale, SHM stale, unwrap/panic, crescimento de filas, timeout RPC 1500ms.
- **Plano de medição (obrigatório no relatório):**
  - Métricas: `capture_stage_metrics` P50/P95/P99, CPU%/RSS do daemon, frames capturados/s, latência input->frame.
  - Cargas: (C1) página estática, (C2) animação CSS, (C3) scroll longo, (C4) 10 abas com troca rápida.
  - Comando base: `HERDR_BROWSER_CAPTURE_METRICS=1 herdr-browser daemon` em ambiente isolado.
- **DoD:** top 10 hotspots (`A2-P*-*`) com fix mínimo e risco.

### A3 — Rune compare
- **Objetivo:** reaproveitar ideias seguras, não arquitetura inteira.
- **Fonte única:** `/tmp/opencode-rune` (`4869f5e`, MIT). Verificar `README.md`, `ARCHITECTURE.md`, `Cargo.toml`, `crates/browser-pane`, `apps/browser-engine`, `crates/browser-policy`, `crates/rune-perf-monitor`.
- **Perguntas:**
  1. Como o browser é isolado (sidecar CEF lazy)? protocolo/limites?
  2. O que evita custo no startup (lazy fetch/load)?
  3. Que instrumentação existe (`--snap/--tree/--script`, perf monitor)?
  4. O que é incompatível com Herdr (GPUI/WebKitGTK/QuickJS/mods)?
  5. Para cada ideia: benefício, esforço, risco, obrigação de licença (MIT attribution).
- **DoD:** tabela `Ideia | Rune evidência | Herdr equivalente | decisão (adotar/adaptar/rejeitar) | risco/licença`.

### A4 — CLI / DX de agentes
- **Objetivo:** CLI previsível, barata em tokens, boa para automação.
- **Inspecionar:** `src/main.rs`, `src/SKILL.md`, `defaults/AGENTS.md`, `scripts/docs.ts`/tests, `crates/herdr-browser/src/bin/herdr-browser.rs` help.
- **Perguntas:**
  1. Inventário real de comandos/flags/saídas (herdr-app e herdr-browser).
  2. Drift doc↔código (`--skill`, `defaults/AGENTS.md`, README/docs).
  3. Contrato de saída: JSON estável? códigos de saída? stderr/stdout? erros acionáveis?
  4. Custo de contexto: bytes por `--help/--skill`; redundância.
  5. Gaps automação: `--json`, `--fields`, paginação, ids estáveis, dry-run, timeout, idempotência.
- **Medição planejada:** bytes e `time -v` para `--help`, `--skill`, `commands`, `ls` (com/sem janela), `do` inválido.
- **DoD:** matriz comando×status×gap×correção mínima.

### A5 — Mods/Skills/segurança
- **Objetivo:** menor privilégio sem quebrar mods padrão.
- **Inspecionar:** `src/mods.rs` (`capabilities_at`, `exec_future`, `run_blocking`, host functions), `crates/herdr-shell/**`, `defaults/mods/*/mod.json`, `api/`, scripts de mod.
- **Perguntas:**
  1. Capabilities padrão efetivas (read/write/exec/network/storage/clipboard). Confirmar `ExecuteGrant::Unrestricted`, `NetworkGrant::Unrestricted`.
  2. Superfície JS exposta: exec/hc/read/write/watch/fetch/browser RPC; validações e limites.
  3. Isolamento: por mod? por permissão declarada? timeout/quota/cancelamento?
  4. Custo: watchers, reload, parse, caches, tamanho de docs/skills.
  5. Progressive disclosure: index metadata primeiro; carregar corpo só sob demanda.
  6. Confusão de termos: “mod Herdr” ≠ “skill do Command Code”; documentar fronteira.
- **DoD:** matriz `API/capability -> risco -> mitigação -> compatibilidade default`.

### A6 — Performance global / confiabilidade
- **Objetivo:** top custos fora browser + riscos de estabilidade.
- **Inspecionar:** `src/window.rs` (poll/tasks/reconcile/track_folders/publish/overlays), `src/model.rs`, `src/core.rs`, `src/terminal/*`, `Cargo.toml`, `scripts/sandbox`.
- **Perguntas:**
  1. Wakeups: timers 400/500ms/50ms; trabalho por tick ocioso.
  2. `track_folders`: frequência, custo git, `save/publish/notify` em cascata.
  3. Memória: caches (`live`, `seen_live`, `cwds`, publish caches, buffers), crescimento sem bound.
  4. Panics/races: `unwrap/expect`, locks, `borrow_mut`, geração de core.
  5. Build/peso: features default (`android-video`), profile release sem LTO/strip/codegen-units.
  6. Correção recente sleep/recovery: edge cases (remote addr, pane sem relaunch, core generation, wake idempotente).
- **DoD:** top 10 com impacto esperado e experimento de medição.

### R1 — Revisão técnica adversarial
- **Objetivo:** reduzir ruído antes de implementar.
- **Checklist por achado:** evidência direta? confundiu sintoma/causa? reproduzível? já coberto por teste? severidade coerente? fix mínimo preserva invariantes?
- **Saída:** `ID | veredito (aceitar/ajustar/rejeitar) | severidade final | motivo | teste faltante`.

### R2 — Revisão de segurança
- **Objetivo:** validar risco real explorável.
- **Foco:** exec/hc shell injection, path traversal em read/write/watch, RPC browser local, cookies/passwords/extensions import, segredos em logs.
- **Saída:** `ID | P0-P3 | pré-condição | impacto | evidência | mitigação mínima`.

## 5) Ondas, gates e consolidação

### Onda 0 (feito/parcial)
- Identidade, Rune source, baseline de testes/tamanho. Registrar limitações.

### Onda 1 — Exploração (paralelo)
- Lançar A1-A6 em uma mensagem, `run_in_background=true`, modelo herdado.
- **Gate:** todos concluídos ou falha registrada com causa.

### Onda 2 — Revisão (paralelo)
- R1 sobre A1-A6; R2 sobre A2/A4/A5.
- **Gate:** todo P0/P1 marcado `Confirmado` ou `Hipótese+experimento`.

### Onda 3 — Consolidação (main)
- Deduplicar por causa raiz. Score: `(Impacto * Confiança) / (Esforço * Risco)`.
- Publicar roadmap e quick wins.

### Onda 4 — Implementação (após aprovação)
- P0 estabilidade → P1 browser 60fps → P1 idle/polling → P2 build/CLI/mods → validação.

## 6) Metas e critérios de aceite

| Domínio | Meta | Medição | Aceite |
|---|---|---|---|
| Browser | ~60 FPS / 16.67ms frame budget | `HERDR_BROWSER_CAPTURE_METRICS` P95/P99, CPU/RSS daemon | P95 dentro da meta em C1-C3; sem stutter visível em C4 |
| Input/scroll | resposta imediata | trace input->frame | sem lag perceptível; sem backlog crescente |
| App idle | pouco wakeup | CPU%/wakeups 5 min ocioso | queda mensurável vs baseline |
| Memória | estável | RSS 30 min + troca abas | sem crescimento contínuo anormal |
| Estabilidade sessão | workspaces persistem | sandbox + reboot real | sleep preserva; close/reopen reanexa; reboot mostra dormindo/retomar |
| CLI/DX | previsível e barata | bytes/latência/exit codes | JSON estável; menos ruído; drift docs zero |
| Mods | menor privilégio | matriz capability | defaults ok com policy mínima |

## 7) Entregáveis
- `~/.commandcode/plans/herdr-ecosystem-audit-v2.md` (este plano).
- Quando execução autorizada: `docs/audit/MASTER_PLAN.md`, `BASELINE.md`, `ARCHITECTURE_AUDIT.md`, `BUG_REPORT.md`, `BROWSER_AUDIT.md`, `RUNE_COMPARISON.md`, `PERFORMANCE_REPORT.md`, `CLI_IMPROVEMENTS.md`, `SKILLS_IMPROVEMENTS.md`, `SUBAGENTS_REPORT.md`, `IMPLEMENTATION_ROADMAP.md`, `VALIDATION_PLAN.md`.

## 8) Primeira execução após aprovação (ordem exata)
1. Lançar Onda 1: A1-A6 em paralelo (read-only, modelo herdado).
2. Lançar Onda 2: R1+R2 sobre relatórios.
3. Consolidar em `docs/audit/*` com IDs e scores.
4. Implementar quick win P0/P1 de menor risco, com teste antes/depois e validação em sandbox isolado.
