# Plano de migração de engine do navegador integrado

Status: piloto de planejamento + slice 1 (seleção/validação). **Não** há implementação Servo/CEF aqui; esses engines são reconhecidos apenas para rejeição explícita e relatório de capacidade.

- Worktree: `feat/browser-engine-pilot-20261226`, base `c29f18e`.
- Escopo: `crates/herdr-browser` (daemon `herdr-browser`, crate `herdr-browser`).
- Referência de instalação: helper `f31f7e7` com arquivos de browser equivalentes nesta comparação (contexto do piloto; não inspecionado nem alterado).
- Dados: apenas sintéticos. Sem workload pesado, download grande, reinício, instalação, ou toque em config/Core/sessões/cookies/perfis reais.

---

## 1. Estado atual (baseline `c29f18e`)

### 1.1 Contrato de engine

A trait `BrowserEngine` (`crates/herdr-browser/src/engine/mod.rs:156`) tem 20 métodos:

`create_tab`, `close_tab`, `activate_tab`, `list_tabs`, `goto`, `back`, `forward`, `reload`, `stop_loading`, `set_zoom`, `set_viewport`, `set_appearance`, `open_devtools`, `find`, `clear_find`, `eval_js`, `mouse_event`, `scroll_event`, `key_event`, `pump_events`.

A implementação concreta é `WebKitEngine` (`crates/herdr-browser/src/engine/webkit.rs:478`), WebKitGTK offscreen com GTK3/webkit2gtk 4.1, frames BGRA publicados em SHM (`frame_seq`, ring `HRING02`).

O daemon (`src/bin/herdr-browser.rs`) usa o tipo concreto `&mut WebKitEngine`, não `Box<dyn BrowserEngine>`. Métodos extras do `WebKitEngine` usados diretamente pelo daemon (fora da trait):

| Categoria | Métodos / superfície |
|---|---|
| Ciclo de vida/estado | `new`, `signal_ctx`, `active_tab_id`, `has_tabs`, `any_loading`, `load_state`, `flush_pending_tabs`, `tab_info` |
| Histórico | `take_finished_history` |
| Diálogos | `pending_dialogs`, `accept_dialog`, `dismiss_dialog`, `find_pending_dialog_index` |
| Selects nativos | `take_pending_selects`, `select_option`, `dismiss_select` |
| Picker / senhas | `take_pending_picks`, `start_picker_script`, `take_pending_passwords`, `consume_pending_password`, `PASSWORD_READ_ON_CONSENT_JS` |
| Cookies | `inject_cookies` (`ImportedCookie`) |
| Extensões | `apply_extensions`, `apply_extensions_with_warnings`, `install_builtin_scripts`, `setup_ucm` (`UserContentManager`) |
| Frames/SHM | `capture_frames`, `ensure_frame_captured`, `capture_snapshot_frame`, `write_shm_frame`, `publish_tab_frame`, `resolve_shm_dir`, `secure_private_dir`, `sweep_stale_frames` |
| Métricas/bench | `start_capture_stage_metrics`, `take_capture_stage_metrics`, `capture_stage_report`, `benchmark_snapshot_probe`, `benchmark_snapshot_capture`, `CaptureStage*` |
| Input/JS | helpers GDK (`dispatch_gdk_*`, `build_*_event_js`, `zoom_coords`), `wire_webview_signals`, `build_tab`, `apply_webview_settings` |

Qualquer engine novo (Servo/CEF) precisa cobrir essa superfície — ou declarar gaps explícitos no capability report. A trait hoje é “fat” o suficiente para o WebKit, mas o daemon depende de métodos extras; plugar outro backend passa por estender a trait ou criar uma trait de host/extensão que cubra diálogos, selects, picks, senhas, cookies, extensões, frames e métricas.

### 1.2 IPC e persistência

- Protocolo: `RpcRequest { id, method, params }` / `RpcResponse { id, ok, result, error }` em `src/ipc.rs:11-27`; socket Unix same-user (`peer_is_same_user`), limite 8 MiB.
- Dispatch: match de string em `dispatch_rpc` (`bin/herdr-browser.rs`), métodos `tab.*`, `page.*`, `settings.*`, `cookies.*`, `extensions.*`, `passwords.*`, `profile.*`, `history.*`, `consumer.*`, `metrics`, `events`, `daemon.shutdown`.
- Engine criado uma vez em `run_daemon()` (`bin/herdr-browser.rs:1385`): `WebKitEngine::new(&base_dir)?`.
- **Buraco do `engine`:** a CLI `herdr-browser settings --engine <id>` (`Cmd::Settings`, `bin/herdr-browser.rs:469` e handler `:856`) envia `settings.set` com `engine` no JSON, mas `BrowserSettings` (`src/storage.rs:36-51`) tem apenas `home_page`, `default_profile`, `appearance`. O daemon faz `serde_json::from_value::<BrowserSettings>` e salva; serde ignora campo desconhecido. Hoje `--engine servo` é aceito, impresso como Ok e **descartado sem validação nem persistência**. `run_daemon` lê `store.get_settings()` (`:1398`) sem engine.
- Feature: `crates/herdr-browser/Cargo.toml` — `default=["webkit"]`; bindings WebKit/GTK opcionais. O bin `herdr-browser` usa `engine::webkit` sem `cfg`, logo só existe com feature. `[workspace]` vazio no `Cargo.toml` do crate → comandos em `crates/herdr-browser`.

### 1.3 Evidências locais

- `docs/audit/PERFORMANCE_REPORT.md`: captura 44.12 FPS com 15.61% de frames perdidos; intervalo de frame P50 18.70 ms / P95 36.77 ms / máx 66.70; RSS idle ~181 MB; 10 abas ~372 MB; scroll via CLI input→frame P50 166.5 / P95 203.0 ms. Ressalva do próprio relatório: amostras curtas, não medem compositor/GPU nem FPS de apresentação real.
- Relato do piloto/helper `f31f7e7`: faixa histórica 44,5→55,2 FPS e RAM 195–210 MB. Registrado aqui como histórico **não re-medido** nesta sessão.
- `docs/audit/RUNE_COMPARISON.md`: Rune/OpenCode Desktop usa browser pane CEF em sidecar “fetched lazily on demand; if you never open it, you never pay”, com `browser-policy`/isolamento. A decisão local anterior foi **rejeitar** a troca imediata por alto risco (tamanho, licença operacional, integração GPUI), adaptando lazy/on-demand, policy, harness e métricas. Não copiar código MIT sem atribuição.
- `docs/superpowers/specs/2026-12-09-browser-ecossystem-hardening-design.md`: non-goal antigo de migrar engine/Chromium e constraints (WebKitGTK/Rust, socket same-user, WebKit no thread principal). O piloto atual reabre o spike de engine sem invalidar o hardening já feito.

---

## 2. Árvore de decisão

### Ramos 1 e 2 — engine visual: Servo vs CEF

Pergunta inicial: o objetivo é um engine de **renderização visual embutida no painel** (precisa de frames SHM/BGRA, input trusted, JS, cookies, extensões, diálogos, senhas, devtools). Para automação/extração headless, ver ramo 3 — não é a mesma coisa.

#### Ramo 1A — Servo: spike de viabilidade, sem assumir leveza

Referências: `servo/servo`, `nacho/servo-gtk`, `doc.servo.org/servo/`.

Bloqueio arquitetural concreto: `servo-gtk` é **GTK4**; o Herdr atual é **GTK3** (gtk 0.18 / webkit2gtk 4.1) com janela offscreen e publicação de frame via SHM. Adotar Servo embutido ou exige ponte GTK3↔GTK4 (não trivial, possivelmente dois loops/toolkits no mesmo processo) ou render offscreen próprio com DMABUF/SHM e reimplementação de input/JS/clipboard/diálogos.

O spike só avança se provar, com protótipo mínimo e dados sintéticos:

1. frame offscreen BGRA/RGBA compartilhado com `frame_seq` e ritmo de captura equivalente ao contrato atual;
2. input trusted (mouse/scroll/key) e `eval_js` com retorno JSON;
3. cookies, isolamento de perfil e storage por `profile_id`;
4. extensões/userscripts, devtools, find, diálogos, selects e fluxo de senhas/picker, ou declaração honesta de gaps;
5. ciclo de vida (criar/trocar/fechar aba, shutdown) sem processo órfão.

Se qualquer item central falhar, ou se o custo for reescrever a integração de janela/GPU do app, a decisão é **não adotar Servo** e seguir para CEF. “Servo é leve” não é premissa — medir RSS/PSS, tempo de startup e FPS no mesmo harness do ramo 5.

#### Ramo 1B/2 — CEF robusto, preferencialmente sidecar sob demanda

Referências: `cef-rs` (`tauri-apps/cef-rs`), Dumber (`bnema/dumber`, referência de CEF em Wayland/DMABUF/Vulkan), e o modelo de sidecar on-demand do OpenCode Rune (`github.com/anomalyco/opencode/blob/dev/packages/desktop/docs/releasing.md`; evidência local em `docs/audit/RUNE_COMPARISON.md`).

Desenho alvo (não implementado neste slice):

- CEF roda em **sidecar/helper separado** do daemon `herdr-browser`, não embutido no processo do app. É baixado/lançado só quando o engine CEF é selecionado; se nunca usado, custo zero de disco/processo no fluxo WebKit.
- **Zero processos quando fechado:** idle shutdown agressivo e encerramento de todo o grupo de processos CEF ao fechar abas/app; verificar no harness de fechamento.
- Sandbox e perfil isolado por `profile_id`; sem reutilizar cookies/sessões reais; nunca automatizar login de sessão privada.
- Ausência, falha de download ou crash do sidecar → **fallback explícito** para WebKit: aviso estruturado, `requested/active/fallback` no capability report, e preferência do usuário preservada (não reescrita).
- Licenças: CEF/Chromium (BSD-style), `cef-rs` e Dumber (licenças próprias), Rune (MIT). Verificar cada licença antes de copiar/portar código; até lá, são apenas referências de arquitetura.

Decisão do piloto: **não** substituir o WebKit no slice 1. O slice 1 prepara o contrato de seleção/capacidade e a validação para que um futuro sidecar CEF (ou spike Servo) seja adicionado sem aceitação silenciosa de engine indisponível.

### Ramo 3 — headless para agentes é separado do visual

- `agent-browser` 0.45.1 está instalado; `--help` aceita `--engine chrome/lightpanda/obscura/firefox`. É uma CLI de automação. **Não** é substituto do engine visual: não publica frame SHM para o painel do Herdr nem mantém o contrato de aba/frame_seq.
- Obscura (`obscura fetch|scrape|serve`, MCP/CLI) é o navegador headless padrão para busca/leitura/extração e `browser_extract`; Blood Browser/Obscura entram quando útil para tarefa de agente, por CLI/contrato existente.
- Regra: não adicionar dependência pesada de automação ao processo do app, e não confundir backend headless com `BrowserEngine` de renderização. Headless é ferramenta de agente; engine visual é aba com frame no painel.

### Ramo 4 — seleção por perfil/sessão, persistência e fallback explícito

- Hoje a preferência é global e, antes do slice 1, nem persistia (`engine` descartado). O slice 1 persiste `BrowserSettings.engine: Option<String>` com `#[serde(default)]` (compat com settings legado) e valida no boundary de escrita.
- Desenho futuro (não no slice 1): override de engine por `profile_id`/sessão, com preferência global como default; persistência no storage de perfis; sem automatizar login/sessão privada.
- Regras de fallback:
  - **Escrita** (`settings.set`): engine inválido ou conhecido porém indisponível neste build → erro RPC claro, sem persistir e sem aplicar parcialmente.
  - **Leitura/startup** (`run_daemon`): valor já persistido de fonte legada/externa indisponível → cai para WebKit com aviso explícito (`eprintln!`) e capability report (`requested`, `active`, `fallback`), sem reescrever a preferência.
  - WebKit continua sendo o default e o único engine ativo; API/CLI preservadas (mudanças additive no JSON).

---

## 3. Mapeamento feature × contrato (para um engine novo)

| Feature do daemon | Ponto no WebKitEngine / IPC | Exigência para Servo/CEF |
|---|---|---|
| Abas/navegação | `create_tab`, `goto`, `back/forward/reload/stop`, `activate/close`, `list_tabs`, `load_state` | ciclo de vida completo + estado de carregamento |
| Frames para o painel | `capture_frames`, `ensure_frame_captured`, SHM ring `HRING02`, `frame_seq`, `TabInfo.shm_path` | frame compartilhado BGRA + sequência + dirty/poll |
| Input | `mouse_event`, `scroll_event`, `key_event`, helpers GDK/JS | eventos trusted com coordenada/zoom/mods |
| JS/eval | `eval_js`, bridge `__herdrBrowserRpc`, waits (`readyState`, selector/text/url) | execução assíncrona com retorno JSON e geração de documento |
| Snapshot/query | `page.snapshot/text/query`, DeltaTracker, `find/clear_find` | DOM/acessibilidade + busca; delta é do daemon, não do engine |
| Diálogos/selects/picker | `accept/dismiss_dialog`, `select_option`, `dismiss_select`, picks | callbacks nativos e fila de pendências |
| Senhas | `take_pending_passwords`, `consume_pending_password`, leitura sob consentimento | captura/consentimento; nunca automatizar login privado |
| Cookies | `inject_cookies`, `cookies_import` (firefox/netscape) | isolamento por perfil; importação explícita |
| Extensões | `apply_extensions*`, `UserContentManager`, `extensions.*` | userscripts/content blockers ou gap declarado |
| Aparência/viewport/zoom/devtools | `set_appearance`, `set_viewport`, `set_zoom`, `open_devtools` | tema, viewport mobile/escala, devtools |
| Histórico/perfis | `take_finished_history`, `profile.*`, `BrowserStore` | histórico por perfil e isolamento |
| Métricas | `CaptureStageMetrics`, bench bin, `HERDR_BROWSER_CAPTURE_METRICS` | mesmas métricas p50/p95/FPS/RSS-PSS |
| Ciclo de vida/IPC | `run_daemon`, socket same-user, idle/shutdown | processo sidecar encerrável, sem órfãos |

---

## 4. Slice 1 — o que é implementado agora

Lógica pura em `engine/selection.rs` (sem GTK), coberta por testes `--no-default-features`:

- `EngineKind { WebKit, Servo, Cef }`, parse normalizado (`webkit`, `webkitgtk`, `servo`, `cef`, `chromium`), ids/display names.
- Disponibilidade: WebKit ativo no artefato do daemon; Servo/Cef `available=false` com reason (sem construtor, sem simulação).
- `resolve_requested` (caminho estrito de escrita), `resolve_for_startup` (fallback explícito de leitura), `capability_report`/`EngineCapabilities`/`EngineInfo`/`FallbackNotice`.
- `BrowserSettings.engine: Option<String>` persistido com serde default; validação em `settings.set`; aviso de fallback no `run_daemon`; RPC somente-leitura `engine.capabilities`; propagação de `ok:false` no cliente CLI.

Testes RED/GREEN: default `None`→WebKit; parse/alias; Servo/Cef conhecidos mas indisponíveis geram erro; id desconhecido com lista de suportados; capability report honesto; fallback de startup explícito; compat de JSON legado em `BrowserSettings`.

---

## 5. Harness de performance (desenho; não executado agora)

Fixture HTTP local 100% sintética (páginas estáticas, app React sintético, vídeo pequeno sintético). Cenários:

1. frame interval p50/p95 e input→frame (scroll/teclado/mouse);
2. RSS **e PSS** do daemon e de sidecars;
3. navegação/load em app React;
4. storage e isolamento entre perfis;
5. vídeo/mídia sintética;
6. falha/restart do daemon e recuperação;
7. fechamento: zero processos órfãos (importante para o modelo CEF sidecar);
8. ferramentas: snapshot/eval/metrics.

Reaproveitar `herdr-browser-bench.rs` (`Stats` p50/p95, `captured_fps`, `CaptureStageMetrics`) e `HERDR_BROWSER_CAPTURE_METRICS=1`. Baseline histórica apenas como referência (44,12 FPS / 181–372 MB no relatório local; 44,5→55,2 / 195–210 MB do piloto). Não comparar como medida nova sem a mesma revisão/artefato.

Execução de carga: ordem HexBlood primeiro, Typ0 depois, terceira fila Herdr. Builds pesadas somente com lock `~/Projetos_Central/.builds/locks/build.lock` livre, RAM livre ≥10 GiB e disco ≥80 GiB, aguardando sinal do supervisor. Sem downloads grandes.

---

## 6. Fontes e licenças

- OpenCode Rune / CEF sidecar e `releasing.md`: `github.com/anomalyco/opencode` (contexto fornecido; evidência local `docs/audit/RUNE_COMPARISON.md`, MIT).
- Dumber (CEF/Wayland/DMABUF/Vulkan): `github.com/bnema/dumber`.
- Servo / servo-gtk / docs: `github.com/servo/servo`, `github.com/nacho/servo-gtk`, `doc.servo.org/servo/` (MPL-2.0).
- cef-rs: `github.com/tauri-apps/cef-rs`.
- `agent-browser` 0.45.1: CLI local (`--engine chrome/lightpanda/obscura/firefox`), automação, não visual.
- Obscura: navegador headless padrão para fetch/extração (AGENTS.md).

Nenhum código de terceiro é copiado neste plano. Porte futuro exige verificação e atribuição de licença.

## 7. Próximos passos

1. Slice 1: seleção/capability/validação + persistência (este plano), testes leves e commit escopado.
2. Check de integração default (`cargo check`/`cargo test` no crate) quando liberado por lock/recursos; se faltar `webkit2gtk-4.1-dev`, reportar bloqueio exato sem instalar.
3. Só depois: spike Servo time-boxed (critérios do ramo 1A) ou desenho do sidecar CEF on-demand (ramo 1B/2), com harness sintético e fallback explícito.

## 8. pilotos headless separados: Blood Browser (leitura) vs Obscura (interação)

Rastreabilidade do plano autoritativo:

- **P0-HD1** — contrato mínimo do sidecar CEF futuro: JSON-RPC (envelope `RpcRequest/RpcResponse`; métodos `engine.health`, `engine.shutdown`, `tab.create`, `tab.close`, `page.navigate`, `page.eval`) + SHM `HRING02` (header de 96 bytes, 3 slots, BGRA) e **healthcheck real** (`crates/herdr-browser/src/engine/sidecar.rs`). CEF só fica `available=true` quando um binário real existe, executa e responde `--healthcheck` com relatório compatível; sem binário é `absent`/`incompatible` e `EngineKind::Cef` permanece indisponível. Stub de teste exercita a mecânica do processo, mas não é o binário CEF e não liga a capability de produção.
- **P0-HD2** — fixture HTTP local 100% sintética, sem credenciais/cookies/tokens/requests externos: [`docs/qa/fixtures/sidecar-smoke.html`](./fixtures/sidecar-smoke.html) (JS/DOM, botão, imagem SVG data-URI), servida por helper de teste em `engine/sidecar.rs`. O smoke de JS/clique/screenshot roda num engine; CEF ainda não existe, então não é simulado.

Benchmark cloud **56/56** reportado (Blood Browser 0.1.1 vs Obscura 0.2.9; valores do BRIEF/plano mestre, **não re-medidos** neste worktree):

| métrica | Blood 0.1.1 | Obscura 0.2.9 |
|---|---:|---:|
| HTML p50 | 5.95 ms | 14.67 ms |
| JS p50 | 5.94 ms | 15.09 ms |
| RSS JS | 13.74 MiB | 32.01 MiB |
| click | 75.60 ms | 16.81 ms |
| screenshot | 72.10 ms | 43.80 ms |

Design de pilotos separados (headless é ferramenta de agente, **não** engine visual do painel e não substitui WebKit nem o sidecar CEF on-demand):

- **Blood Browser — perfil de leitura/extração read-only:** fetch, markdown, links e extração estruturada; sem ações de escrita, clique ou transação. Menor RSS e latência de carregamento no benchmark; indicado para varredura/leitura em massa. Sessão efêmera, sem cookie/login real.
- **Obscura 0.2.9 — perfil de interação:** clique, digitação, eval, navegação e screenshot (backends `chrome/lightpanda/obscura/firefox` via `agent-browser`). Mais rápido em click/screenshot no benchmark; indicado quando a tarefa exige agir na página. Não publica frame SHM/`frame_seq` para o GPUI, logo não é `BrowserEngine` de aba.
- **Regra comum:** nenhum dos dois automatiza login ou sessão privada; perfis isolados/efêmeros; sem cookies reais; sem dependência pesada embutida no app. Headless fica separado do engine visual (WebKit hoje; CEF sidecar como futuro backend sob demanda com fallback explícito).
