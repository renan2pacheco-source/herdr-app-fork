# spike de viabilidade: engine alternativo do navegador

Data: 2026-12-26 · worktree `feat/browser-engine-pilot-20261226` · base `d314940` (slice 1 de seleção/capabilities já commitado).

Escopo: spike **read-only**, sem download, build pesada, instalação, reinício ou toque em Core/instalação/sessões. Nenhum engine Servo/CEF foi construído ou simulado — a evidência aqui é de viabilidade de integração e de disponibilidade local de artefatos. A árvore de decisão completa está em [`browser-engine-migration-plan.md`](./browser-engine-migration-plan.md); este relatório traz a evidência medida no dia.

## 1. resumo da decisão

- **Servo embutido: bloqueio duro agora.** `servo-gtk` é GTK4; o Herdr embute GTK3 `OffscreenWindow` sem GL/dmabuf (caminho de render é software/cairo). Embutir Servo exigiria ponte de toolkits ou render offscreen próprio com dmabuf/SHM, além de build grande do Servo (sem artefato em cache). Não é leve nem encaixa direto.
- **CEF: caminho arquitetural viável como sidecar, mas bloqueado por download/build.** O modelo que encaixa não é widget GTK3 embutido (o offscreen atual não tem GL para o caminho DMABUF/Vulkan do Dumber); é um processo sidecar sob demanda falando o mesmo socket Unix JSON-RPC + SHM de frames que o daemon já usa, com perfil isolado, zero processos quando fechado e fallback explícito para WebKit. Falta o prebuilt CEF/`cef-rs` e o host sidecar — não há nada em cache local e baixar/compilar é bloqueado pelo supervisor/fila.
- **Headless (Obscura / agent-browser): não é engine visual.** É CLI de automação/extração; não publica frame SHM para o painel. Continua separado do `BrowserEngine`, sem dependência no app.
- **WebKit permanece default e único engine ativo.** O slice 1 (`d314940`) já rejeita engine indisponível no write, faz fallback explícito de startup e reporta capabilities; Servo/CEF continuam `available=false` sem construtor.

## 2. evidência do ambiente (probe reproduzível)

Saída de `bash scripts/browser-engine-spike-probe.sh` em 2026-12-26T09:38Z (head `d314940`):

```
toolkits (pkg-config)
  webkit2gtk-4.1: 2.54.3
  gtk+-3.0: 3.24.52
  glib-2.0: 2.90.2

acoplamento gtk3/offscreen em crates/herdr-browser/src/engine/webkit.rs
  gtk::OffscreenWindow : 3 hit(s)
  HardwareAccelerationPolicy::Never : 1 hit(s)
  WEBKIT_DISABLE_DMABUF_RENDERER : 1 hit(s)
  HRING02 : 1 hit(s)
  fn capture_frames : 1 hit(s)
  UserContentManager : 7 hit(s)
  connect_draw : 1 hit(s)
  linhas-chave:
    599: // OffscreenWindow's GDK backend has no OpenGL support; disable WebKit's
    605: std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    1207: settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
    1234: let window = gtk::OffscreenWindow::new();

ipc/sidecar: bind_listener / UnixListener / UnixStream::connect / send_rpc em src/ipc.rs:30-142

artefatos servo/cef locais
  cargo registry: absent (no cef/servo cached)
  Cargo.lock: no cef/servo entries
  prebuilt dirs: absent (~/.cache, ~/.local/share, /opt)

gate/recursos
  lock: FREE (~/Projetos_Central/.builds/locks/build.lock)
  ram available GiB: 13
  disk free: 224G
  cargo/rustc: idle
  browser target: absent (cold cache in this worktree)
```

Leitura: headers/libs de desenvolvimento do WebKitGTK/GTK3 existem (o gate default do slice 1 passou: 27/27 `--no-default-features`, 48/48 default, `cargo check --bins` — conforme relato do supervisor; esta worktree está sem `target/` no momento). Não existe qualquer artefato local de CEF ou Servo; integrar de verdade exige download de prebuilt CEF ou build do Servo, o que está bloqueado até sinal do supervisor e respeitando a fila HexBlood → Typ0 → Herdr.

## 3. interface de integração mapeada (onde um engine alternativo plugaría)

Superfície atual do `WebKitEngine` (`crates/herdr-browser/src/engine/webkit.rs`):

- **Widget/offscreen**: `WebKitTab { window: gtk::OffscreenWindow, webview: WebView, ucm: UserContentManager, shm_path, frame_seq, ... }` (`webkit.rs:73-105`).
- **Construção**: `build_tab` cria `gtk::OffscreenWindow::new()`, adiciona o `WebView`, `show_all()`, aplica sizing lógico/físico/scale e liga `connect_draw` para marcar `dirty` (`webkit.rs:1216-1251`).
- **Captura de frame**: `capture_frames` lê `tab.window.surface()` → `gtk::cairo::ImageSurface` ARgb32, compara hash/linhas (`frame_matches`/`copy_cairo_rows`), publica BGRA via SHM (`publish_tab_frame`/`write_shm_frame`, ring `HRING02`, header 96 bytes, 3 slots) e incrementa `frame_seq` (`webkit.rs:913-995`); `ensure_frame_captured` em `:1103`.
- **Aceleração/GL**: `HardwareAccelerationPolicy::Never` (`:1207`) e `WEBKIT_DISABLE_DMABUF_RENDERER=1` (`:599-605`) porque o backend GDK do `OffscreenWindow` não tem OpenGL. O caminho DMABUF/Vulkan do Dumber não é herdado por um widget embutido aqui.
- **Input/JS/diálogos/extensões**: via injeção de JS + dispatch GDK (mouse/scroll/key), `UserContentManager`, sinais de load/diálogo; métodos extras do engine concreto listados no migration plan (`active_tab_id`, `load_state`, diálogos, selects, picks, senhas, cookies, extensões, métricas).
- **Processo/IPC**: o daemon `herdr-browser` já roda separado do app GPUI; socket Unix same-user (`peer_is_same_user`), `bind_listener`/`connect`/`send_rpc` (`src/ipc.rs:30-142`), JSON-RPC `RpcRequest/RpcResponse` e frames por SHM. Um sidecar CEF falando esse mesmo modelo não exigiria mudança no app nem no protocolo de painel.
- **Seleção/contrato**: `engine/selection.rs` + `engine.capabilities` + validação em `settings.set` e fallback de startup (slice 1, `d314940`). Servo/CEF reportam `available=false` até existir um construtor real.

## 4. opções e trade-offs

| Opção | Encaixe no Herdr | Custo/bloqueio | Risco | Licença |
|---|---|---|---|---|
| Servo embutido (`servo/servo`, `nacho/servo-gtk`, `doc.servo.org`) | `servo-gtk` é GTK4; Herdr é GTK3 offscreen sem GL. Exigiria ponte de toolkits ou render offscreen próprio (dmabuf/SHM) + input/JS/diálogos/extensões | Build grande do Servo, sem artefato em cache; rework de janela/frame | Alto: dois toolkits/loops ou reescrita de captura; não assumir leveza | MPL-2.0 |
| CEF sidecar (`cef-rs`, Dumber, modelo Rune) | Processo separado sob demanda; IPC Unix + SHM já existem; perfil isolado; zero processos quando fechado; fallback WebKit | Download do prebuilt CEF/`cef-rs` + host sidecar + empacotamento; sem artefato local | Médio: empacotamento/tamanho, ciclo de vida do sidecar, sandbox; não embutir como widget GTK3 esperando DMABUF | CEF/Chromium BSD-style; `cef-rs`/Dumber/Rune próprias/MIT — verificar antes de copiar código |
| Headless (Obscura, `agent-browser --engine ...`) | Automação/extração via CLI; não publica frame visual | Já disponível; sem dependência no app | Baixo, mas não substitui engine de painel | ferramentas externas |

Decisão do spike: **não há integração real de Servo/CEF executável agora** sem download/build grande. O caminho de arquitetura preferencial para quando o supervisor liberar é o **CEF sidecar on-demand** (não embutido no GTK3), por reutilizar o modelo de processo/IPC/SHM que o Herdr já tem; Servo fica como spike de viabilidade maior se o bloqueio GTK4/offscreen for endereçado. Headless segue separado para agentes.

## 5. teste/probe sintético

- Script: [`scripts/browser-engine-spike-probe.sh`](../../scripts/browser-engine-spike-probe.sh) — read-only, sem rede/download/build/instalação. Verifica toolkits, acoplamento no código, superfície IPC, artefatos locais de CEF/Servo, lock/recursos e emite o veredicto.
- Reproduzir: `bash scripts/browser-engine-spike-probe.sh` (a partir da raiz da worktree).
- O contrato de seleção/capabilities/fallback tem testes automatizados no slice 1 (`engine/selection.rs`, `storage.rs`): gate relatado de 27/27 `--no-default-features`, 48/48 default e `cargo check --bins`. Não há fixture de engine alternativo porque nenhum sidecar existe — criar um "Servo/CEF fake" seria simular suporte, o que foi explicitamente evitado.

## 6. próximos passos

Desbloqueados (sem download/build pesada):

1. Revisar e commitar este relatório + probe (escopo de spike; sem código de engine novo).
2. Detalhar o protocolo mínimo do host sidecar: quais métodos RPC/tópicos SHM um backend CEF precisaria cobrir (a lista base está no migration plan, seção de contrato), e como `engine.capabilities` passaria a reportar `cef` disponível somente quando o sidecar/`prebuilt` existir e passar no smoke.
3. Preparar fixture HTTP local 100% sintética para o smoke do sidecar futuro (não acessar rede real nem perfil/cookie real).

Bloqueados (aguardar supervisor, lock `~/Projetos_Central/.builds/locks/build.lock`, fila HexBlood → Typ0 → Herdr, e permissão explícita de download):

1. Menor host CEF sidecar real em diretório scratch, com prebuilt obtido sob autorização, falhando socket+SHM, abrindo a fixture sintética, encerrando zero processos no fechamento e com fallback explícito para WebKit.
2. Alternativa: spike Servo offscreen somente se o critério de frame/input/JS for viável sem reescrita GTK4; medir RSS/PSS/FPS no harness sintético.
3. Não alterar instalação, Core, sessões, cookies, perfis ou launchers; não publicar release/tag nem fazer push sem pedido explícito.

## 7. fontes e licenças

- `github.com/servo/servo`, `github.com/nacho/servo-gtk`, `doc.servo.org/servo/` (MPL-2.0).
- `github.com/tauri-apps/cef-rs`; `github.com/bnema/dumber` (CEF/Wayland/DMABUF/Vulkan); modelo de sidecar on-demand do OpenCode Rune (`github.com/anomalyco/opencode/blob/dev/packages/desktop/docs/releasing.md`; evidência local `docs/audit/RUNE_COMPARISON.md`, MIT).
- `agent-browser` 0.45.1 (`--engine chrome/lightpanda/obscura/firefox`) e Obscura: automação headless, não engine visual.
- Nenhum código de terceiro foi copiado; qualquer porte futuro exige verificar e manter licença/atribuição (CEF/Chromium BSD-style, Servo MPL-2.0, Rune MIT, Dumber/cef-rs próprias).
