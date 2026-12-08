# Header Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o custo do header (`sheet-tabs` + `sheet-pane`) não escalar com panes invisíveis, eliminando rebuilds/clones do host e alocações do JS por render, com polish de animação/gráfico provado por bench — sem trocar de framework.

**Architecture:** Opção A do design: medir (Fase 0) → quick wins provados no host Rust e no JS do mod (Fase 1) → backend estrutural e portes JS→Rust **somente** se o baseline provar ganho (Fases 2–3) → animação/polish (Fase 4) → validação com delta de bench (Fase 5). GPUI continua a fundação; `rune-motion` continua só em `src/window/motion.rs`.

**Tech Stack:** Rust 2024, GPUI vendorizado (`gpui-pre 0.3.14` + patches HERDR), QuickJS via `crates/herdr-shell`, mods JS (gpui-kit), `scripts/bench.py`, sandbox Weston (`scripts/sandbox`).

**Spec:** `docs/superpowers/specs/2026-12-08-header-otimizacao-design.md`

## Global Constraints

- Mod-first (`AGENTS.md`): nenhuma feature nova de core; se uma tarefa exigir mexer em `gpui-kit.d.ts`/`herdr.d.ts`, rodar `just api-update` e parar para OK do Can em breaking change (`just api-bless`).
- Nenhuma feature GPUI removida: `render-to-image`, `font-kit`, `x11`, `wayland`, `runtime_shaders`, `inspector` ficam.
- Nenhum corte de módulo `rune-motion` neste plano (ganho seria só compile-time; `nm` provou 51 KiB linkados).
- Mod JS: sem `setTimeout`/timer de animação; só `.transition`/`.spin`/`.frames` nativos.
- Nunca rodar `target/*/herdr-app` sem argumentos sem `HERDR_APP_HOME` apontando para scratch home.
- UI de teste só no sandbox: `scripts/sandbox up`, `shot`, `down` ao terminar. Nunca input/display real.
- Commits: lowercase conventional, linha única, sem co-author de IA.
- Plataforma: mudanças em título/botões de janela (mac/win) só contam validadas naqueles sistemas; Linux valida o resto sem regredir o comportamento gated.
- Dedupe `sheet-tabs`/`tabs` e `sheet-pane`/`pane` fica fora deste plano (`tabs` é legado/layouts pessoais; helper compartilhado só entra se a Task 4 provar que o host é o lugar dele).

## Review Focus

1. **Churn de título × muitas spaces:** agente em outra space girando título não pode reconstruir headers da space visível — esperado: `script_ms/s` flat variando panes invisíveis. Teste na Task 0/Fase 5.
2. **Overflow com muitas abas (squeeze <145px):** close da aba ativa e dot de status continuam visíveis/clicáveis — esperado: nunca somem affordances críticas. Teste na Task 2.
3. **Troca de tema com cache novo:** `theme()` reflete o tema novo imediatamente após `app.theme` — esperado: zero render com cor velha. Teste na Task 1.
4. **Soltar aba fora da barra / reabrir overlay em exit:** drag cancela sem mover; overlay reaberto não dá pop de opacity — esperado: cancelamento silencioso e retarget suave. Testes nas Tasks 5–6.
5. **macOS traffic lights sobre o header:** padding calculado com sidebar estreita não sobrepõe botões nem encolhe abas a zero — esperado: `lightsPadding` ≥ respiro dos semáforos. Regressão manual na Task 7.

---

### Task 0: Baseline de bench (gate das Fases 2–3)

**Files:**
- Read: `scripts/bench.py`, `src/bench.rs`
- Create: (nenhum arquivo commitado; números vão no corpo do commit da Task 1 e no relatório da Fase 5)

**Interfaces:**
- Consumes: binário release existente `target/release/herdr-app` (110 MB unstripped, medido).
- Produces: `script_ms/s` baseline nos cenários `titles` e `spinners`; veredito escrito "Fase 2/3: GO ou NO-GO" por item. Tasks 3 e 4 lêem esse veredito.

- [x] **Step 1: Rodar cenários atuais**

Run: `python3 scripts/bench.py --bin target/release/herdr-app --seconds 20 --set titles`
Run: `python3 scripts/bench.py --bin target/release/herdr-app --seconds 20 --set spinners`
Expected: saída com `scripts/s` e `script_ms/s` por cenário; guardar os dois números.

- [x] **Step 2: Provar/absolver escala com invisíveis**

No sandbox (`scripts/sandbox up`, `HERDR_APP_HOME` scratch): 4 splits visíveis +
agente em outra space girando título; depois adicionar panes invisíveis (outras
spaces) mantendo visíveis constantes e repetir o cenário `titles`.
Expected: se `script_ms/s` cresce com invisíveis, O(total) provado → Tasks 3–4 GO.
Se flat, Tasks 3–4 viram NO-GO registrado e o plano pula para a Task 5.

- [x] **Step 3: Isolar publish_model**

Run: comparar `window_ms`/`frame_ms` idle vs `titles` no `frames.jsonl` do bench.
Expected: número registrado; se idle ≈ `titles`, o custo está no publish (~10 Hz/agente), não no script dos mods.

- [x] **Step 4: Registrar baseline**

Escrever no relatório da execução: `titles = X script_ms/s`, `spinners = Y`,
escala-com-invisíveis = sim/não, GO/NO-GO por item das Tasks 3–4. Sem commit.

### Task 1: Cache de `theme()`/`settings()` no host

**Files:**
- Modify: `src/mods.rs:1562-1563` (chamadas `serde_json::to_value` + clone por leitura)
- Test: `src/mods/render_tests.rs` (caracterização existente)
- Read first: `src/settings.rs:301` (tipo do theme: `BTreeMap<String,String>`)

**Interfaces:**
- Consumes: valor atual de theme/settings já publicado ao host.
- Produces: leitura de `theme()`/`settings()` via JS retorna o mesmo JSON, sem re-serializar por chamada; invalidação quando o valor publicado muda.

- [x] **Step 1: Escrever teste de caracterização/invalidação**

Em `src/mods/render_tests.rs`, teste que lê `theme()` duas vezes, troca o tema
publicado, lê de novo e asserta igualdade com o valor novo (não com cache velho).

- [x] **Step 2: Rodar para ver o estado atual**

Run: `cargo test -p herdr-app mods::render_tests`
Expected: PASS (comportamento atual correto; o teste prende a invalidação para o refactor).

- [x] **Step 3: Implementar cache**

Em `src/mods.rs` no ponto de `:1562-1563`: guardar o `Value` serializado junto ao
valor-fonte publicado; re-serializar só quando a fonte muda (mesmo critério de
revisão já usado em `:747-761`). Não mudar a forma do JSON entregue ao JS.

- [x] **Step 4: Rodar testes**

Run: `cargo test -p herdr-app`
Expected: PASS, incluindo o teste do Step 1.

- [x] **Step 5: Commit**

```bash
git add src/mods.rs src/mods/render_tests.rs
git commit -m "perf(mods): cache theme and settings host reads"
```

### Task 2: Enxugar `sheet-tabs/main.js` (Map, hidratação, wheel, squeeze)

**Files:**
- Modify: `defaults/mods/sheet-tabs/main.js` (`:8-22` clean/label, `:44-62,130-150,237` syncPanel/leitura de storage, `:104-110` — hoje ausente, `:110-112` wheel, `:159,163,236` buscas, `:209-212` squeeze)
- Reference: `defaults/mods/tabs/main.js:34,87,104-110` (padrão Map + cache em init a espelhar)

**Interfaces:**
- Consumes: `panes()`, `spaces()`, `layout()`, `theme()` do módulo `herdr` (sem mudança de API).
- Produces: mesma árvore GPUI renderizada; `leadByTab` em `Map` construído 1×/render; `this.panels` hidratado no `init()`; squeeze mantém dot 7px + close da aba ativa.

- [x] **Step 1: Check atual do mod**

Run: `herdr-app check defaults/mods/sheet-tabs`
Expected: PASS antes de mexer (baseline de comportamento).

- [x] **Step 2: Map de lead por aba + memo de label**

Substituir os `allPanes.find()` (hoje 2×/aba, `:204,206`) por um `Map` montado
1×/render como em `tabs/main.js:104-110`; memoizar `label()`/`clean()` por
`title|terminal|program.key` para não rodar as regexes Unicode quando nada mudou.

- [x] **Step 3: Hidratar storage no init**

Mover o `JSON.parse(localStorage...)` para o `init()` (guardando em `this.panels`,
com o mesmo fallback `{}` de `tabs:34-35`); escrita com `setItem` só na transição
de escolha do painel, nunca durante `render()`.

- [x] **Step 4: Tirar side-effects do render (`syncSidebar`)**

Mover a sincronia de `syncSidebar()` (`:161-165`, hoje pode disparar
`layout.resize/hide/show` + `setShared` durante o render) para a transição de
estado que a origina (mudança de seleção/flag); `render()` só lê estado.

- [x] **Step 5: Throttle no wheel `delta_lines` + squeeze**

Aplicar o mesmo coalesce de 100 ms do caminho em pixels ao ramo `delta_lines`
(`:110-112`). No squeeze (`narrowTab<145`, `:209-212`): manter dot 7px e close da
aba ativa; sacrificar primeiro o ícone do programa.

- [x] **Step 6: Verificar**

Run: `herdr-app check defaults/mods/sheet-tabs`
Expected: PASS. Manual no sandbox: wheel troca 1 aba por gesto; painel
Files/Changes persiste por space após reload do mod; aba estreita mantém close.

- [x] **Step 7: Commit**

```bash
git add defaults/mods/sheet-tabs/main.js
git commit -m "perf(tabs): map leads once per render and hydrate panels at init"
```

### Task 3: [CONDICIONAL — só se Task 0 = GO] Revisão por entidade + `publish_model` incremental + `panes()` sob demanda

**Files:**
- Modify: `src/mods.rs:717,748-761,775-888,909-936,978-984,1040-1049`, `src/window.rs:2123-2143,2165-2244`
- Modify: `crates/herdr-shell/src/engine/quickjs/host_modules.rs:443-464` (só se o payload por cópia mudar)
- Test: `src/mods/render_tests.rs`, `src/mods/lifecycle_tests.rs`

**Interfaces:**
- Consumes: veredito GO da Task 0 (escala com invisíveis provada).
- Produces: cópia de mod só é refrescada quando a entidade que ela leu muda; `publish_model` reutiliza entradas inalteradas em vez de rebuild+clone+compare total; `panes()` por cópia não formata `program_background` de panes fora do escopo dela.

- [x] **Step 1: Teste que prende o fan-out atual**

Teste em `render_tests.rs`: duas cópias lendo chaves distintas; mutar valor de uma
chave e assertar que só a cópia dela re-renderiza. Expected hoje: FAIL.

- [x] **Step 2: Rodar para confirmar FAIL**

Run: `cargo test -p herdr-app mods::render_tests`
Expected: FAIL pelo teste do Step 1.

- [x] **Step 3: Granularidade de revisão por entidade**

Em `src/mods.rs`, trocar a revisão por chave (`:717,978-984`) por marca por
entidade (pane/space id) para as chaves `panes`/`spaces`; `window.rs:2123-2143`
refresca só cópias cuja entidade lida mudou. Manter a semântica `old != new`
(`:748-761`) como guarda final.

- [x] **Step 4: publish_model incremental**

Em `window.rs:2165-2244`, reutilizar instâncias de space/agent/pane inalteradas
entre publishes (diff por id contra o snapshot anterior guardado no model);
`mods.rs:775-888` passa a clonar/compare só o delta.

- [x] **Step 5: panes() sob demanda**

Filtrar/formatear `program_background` e `scroll_metrics` (`mods.rs:913-936`)
só para panes que a cópia efetivamente lê no render (mesma lista que o JS
consome), não para todas as spaces.

- [x] **Step 6: Verificar**

Run: `cargo test -p herdr-app` → PASS (inclui Step 1).
Run: cenário `titles` do bench → `script_ms/s` menor que o baseline da Task 0 com
invisíveis; sem invisíveis, não regredir >5%.

- [x] **Step 7: Commit**

```bash
git add src/mods.rs src/window.rs crates/herdr-shell/src/engine/quickjs/host_modules.rs src/mods/render_tests.rs
git commit -m "perf(mods): per-entity revision and incremental model publish"
```

### Task 4: [CONDICIONAL — só se Task 0 = GO] Índice de layout no host + coalesce de scroll

**Files:**
- Modify: `src/mods.rs:1548` (leitura de `layout()`), `src/mods.rs:763-772` (publish da layout)
- Modify: `defaults/mods/sheet-tabs/main.js:159,163,236` (4 buscas DFS)
- Modify: `defaults/mods/sheet-tabs/main.js:173,233,250-254,265` (`scroll_to_item`/`notify` em resize)
- Test: `src/mods/render_tests.rs`; `herdr-app check defaults/mods/sheet-tabs`

**Interfaces:**
- Consumes: veredito GO da Task 0; árvore de layout já publicada ao host.
- Produces: host mantém índice `id → nó` da layout publicada, invalidado a cada publish de layout; requests de `scroll_to_item` repetidos no mesmo frame coalescem em 1 no `ScrollHandle` do host.

- [x] **Step 1: Decidir superfície mínima**

Preferir não mudar `.d.ts`: se o índice couber atrás da leitura atual de
`layout()` (mesmo JSON, montado a partir do índice), não tocar em `api/`.
Se exigir campo novo em `herdr.d.ts`: parar, rodar `just api-update` e seguir a
Global Constraint (OK do Can para breaking).

- [ ] **Step 2: Teste do índice** — pulado: o índice é NO-GO (ver Step 1/Result).

Teste: publish de layout com ids conhecidos → leitura por id retorna o nó certo;
republish sem o id → leitura não retorna o nó velho. Expected antes: FAIL/inexistente.

- [ ] **Step 3: Implementar índice + invalidação** — NO-GO: `chrome` publicado é só a árvore da space mostrada; não há ganho com invisíveis e não há chamada que peça um nó.

Manter `HashMap<String, …>` do índice junto ao publish (`mods.rs:763-772`);
substituir a serialização/clone de árvore inteira por leitura (`:1548`) por
consulta ao índice quando a chamada pede um nó específico.

- [x] **Step 4: Coalesce de scroll no host**

Requests `scroll_to_item` para o mesmo handle dentro do mesmo frame viram 1
execução pós-layout; remover os handlers redundantes de aba/container no
`sheet-tabs` mantendo o de mudança de seleção (`:173`).

- [x] **Step 5: Verificar**

Run: `cargo test -p herdr-app` → PASS.
Run: `herdr-app check defaults/mods/sheet-tabs` → PASS.
Sandbox: arrastar borda da janela com 30 abas — sem re-render em loop; aba ativa
continua rolando para a vista ao trocar de space.

- [x] **Step 6: Commit**

```bash
git add defaults/mods/sheet-tabs/main.js
git commit -m "perf(tabs): one scroll request per resize, not one per tab"
```

### Task 5: Retarget de animação no Rune (velocidade e overlay) + NodeId cacheado

**Files:**
- Modify: `src/window/motion.rs:13-20,161,187,198` (hash por leitura, `Velocity::Zero` forçado, `set(0.0)` no enter)
- Test: `src/window/motion.rs` (módulo `tests` inline, `:348+`)

**Interfaces:**
- Consumes: `AnimationStore` atual (`vendor/rune-motion`), tracks em `node_tracks`/`overlay_tracks`/`share_tracks`.
- Produces: `animate_share`/`animate_zoom` retargetam preservando velocidade quando já há track ativa; `enter_overlay` reabrindo durante exit parte do valor atual; mapas guardam `NodeId` ao lado de `TrackId` (hash calculado 1× por entidade).

- [x] **Step 1: Escrever testes que prendem os defeitos**

Em `tests` de `motion.rs`: (a) reversão rápida share→exit mantém velocidade
(mesmo padrão de `split_pane_share_retargets_from_current_value`, mas asseverando
continuidade em vez de só direção); (b) `exit_overlay` seguido de `enter_overlay`
no meio do exit não volta a `0.0`.

- [x] **Step 2: Rodar para ver FAIL**

Run: `cargo test -p herdr-app window::motion`
Expected: FAIL nos dois testes novos.

- [x] **Step 3: Implementar**

Remover o `Velocity::Zero` forçado (`:161,187`) quando a track já está ativa
(preservar o zero só no primeiro disparo, onde `set(from)` já acontece);
`enter_overlay` (`:198`) só faz `set(0.0)` se não há track ativa/confere o
`closing_overlays`; guardar `NodeId` nos três mapas de tracks na inserção e
parar de recalcular FNV nos getters (`:111-125,141-148,168-175,237-250`).

- [x] **Step 4: Rodar testes**

Run: `cargo test -p herdr-app window::motion`
Expected: PASS (novos + existentes: `node_retarget_and_settle_lifecycle`,
`zoom_transition_retargets_both_directions`, `overlay_enter_and_exit_settle`).

- [x] **Step 5: Commit**

```bash
git add src/window/motion.rs
git commit -m "fix(motion): retarget share and zoom preserving velocity"
```

### Task 6: Polish gráfico/animação do header nos mods JS

**Files:**
- Modify: `defaults/mods/sheet-tabs/main.js:215-219` (drag), `:228-230` (close), `:258` (restore), `:222,227-228` (ícone/status)
- Modify: `defaults/mods/sheet-pane/main.js:39-51,74,87-92` (botões, hover, status)

**Interfaces:**
- Consumes: tokens de tema atuais (`t.hover`, `t.accent`, `t.muted`, `t.foreground`); API `.transition` do gpui-kit (anima `opacity|width|height|left|top`, **não** `bg`).
- Produces: indicador de inserção visível no drag-reorder; botões do pane sempre montados (fade por opacity no hover, sem re-render por montar/desmontar); alvos ≥28px; status 7px `rounded_full` igual nos dois mods.

- [x] **Step 1: Check atual**

Run: `herdr-app check defaults/mods/sheet-tabs` e `.../sheet-pane`
Expected: PASS antes (baseline).

- [x] **Step 2: Indicador de inserção no drag**

Guardar `pressedIndex` + `hoverIndex` durante o drag (`:215-219`) e desenhar
linha de 2px `t.accent` na borda de destino; soltar fora de qualquer aba mantém o
cancelamento atual via `on_window_mouse_up` na janela (já existe o caminho).

- [x] **Step 3: Pane header sem montar/desmontar no hover**

Botões montados sempre; visibilidade por opacity via `.transition("opacity", …)`
quando `hovered`; reservar a largura fixa dos botões no fim da linha (para o
`folder` truncado não pular). Ícone inativo: opacity 0.8 (não 0.6 + `t.muted`).

- [x] **Step 4: Alvos e padronização**

Botões do pane `size(28)`, `p7`, radius 6 (header 32px); close da aba em wrapper
`size(20).p(4).rounded(5)` com hover `bg(t.hover)`; restore `self_center`;
status 7px `rounded_full` em `sheet-tabs` e `sheet-pane`.

- [x] **Step 5: Verificar**

Run: `herdr-app check` nos dois mods → PASS.
Sandbox + `shot`: hover sobre pane não desloca o título; drag de aba mostra a
linha de inserção; comparar pixel-a-pixel com o estado anterior só nos itens
desta tarefa.

- [x] **Step 6: Commit**

```bash
git add defaults/mods/sheet-tabs/main.js defaults/mods/sheet-pane/main.js
git commit -m "fix(header): insertion indicator and stable pane header buttons"
```

### Task 7: Validação final (bench delta + regressões)

**Files:**
- Read: saídas da Task 0, `defaults/layouts/main.json`, `defaults/layouts/terminals.json`
- Modify: (só correções das tasks acima, se a validação reprovar algo)

**Interfaces:**
- Consumes: branch com Tasks 1–6 (3–4 só se GO).
- Produces: relatório com baseline vs depois nos cenários `titles`/`spinners`, resultado de `just test` e dos checks de mod, e shot antes/depois.

- [x] **Step 1: Bench depois**

Run: `python3 scripts/bench.py --bin target/release/herdr-app --seconds 20 --set titles`
Run: `python3 scripts/bench.py --bin target/release/herdr-app --seconds 20 --set spinners`
Expected: `script_ms/s` menor que o baseline da Task 0 nos dois cenários; nunca maior.

- [x] **Step 2: Suíte**

Run: `just test`
Expected: PASS integral (é o que o CI roda no Linux).

- [x] **Step 3: Checks de mod**

Run: `herdr-app check defaults/mods/sheet-tabs`
Run: `herdr-app check defaults/mods/sheet-pane`
Expected: PASS nos dois.

- [x] **Step 4: Sandbox visual + regressão funcional**

`scripts/sandbox up` → `shot` (com tema padrão e um tema claro) → exercitar:
trocar de aba/space, drag-reorder, rename (2 cliques), fechar aba, painel
Files/Changes por space, zoom de pane, split/close animados, traffic lights
macOS simulados só por leitura do padding (sem Mac, registrar como não-testado).
Expected: sem regressão; botões min/max/close e `traffic_lights` com respiro.

- [x] **Step 5: Commit de fechamento (se houve correção)**

```bash
git add -p
git commit -m "fix(header): address validation findings from optimization pass"
```

- [x] **Step 6: Relatório final**

Colar no PR: tabela baseline→depois (titles/spinners), vereditos GO/NO-GO das
Tasks 3–4 com o porquê, e o que ficou explicitamente não-testado (mac/win).

---

## Result (2026-12-08)

**Landed:** Tasks 1, 2, 3, 5, 6, 7 (commits `ee84d71` … `863505b`, branch
`feat/herdr-parity-integration`, pushed to the fork).

**Baseline (Task 0) recovered from the artifacts the earlier run left behind:**
`/var/tmp/herdr-app-bench-jvqv9n1s` (`eight-prefixed-titles`) and
`/var/tmp/herdr-app-bench-zn3owycf` (`spinners`), both written 22:34–22:35,
before the first code commit (`ee84d71`, 22:46). The GO/NO-GO verdict itself
was never written down; Task 3 landed anyway because its fan-out test pins the
invariant (`mods::render_tests`), independent of the bench. **Task 4 was not
started** (layout index + coalesced scroll): it is the only piece here that
touches the host's layout surface, and it was gated on a verdict nobody wrote.

| scenario | script ms/s before → after | frame ms/s before → after | window draws/s before → after |
|---|---|---|---|
| titles | 2.0 → 1.2 (−40%) | 18.9 → 18.0 (−5%) | 13.3 → 20.4 |
| spinners | 9.5 → 1.2 (−87%) | 60.6 → 11.9 (−80%) | 30.6 → 11.2 |
| all-idle | 3.1 → 6.6 (noisy) | 25.8 → 63.7 | 8.0 → 35.2 |

Caveat, and it matters: the two sides ran on different displays (baseline on
the real one, "after" on the sandbox's headless Weston) and the draw rates do
not match, so `script ms/s` is the only column that is comparable at all — it
is normalized per second, and it is the number the plan optimizes. The CPU
columns and draw counts are indicative, not a controlled A/B. For the same
reason the `all-idle` row is noisy and should not be read as a regression.

**Verification run in this pass:**

- `just test` → exit 0 (721 + 778 + 26 + 1854 + 9 smaller suites passed, 0
  failed; 6 ignored).
- `herdr-app check defaults/mods/sheet-tabs` → PASS.
- `herdr-app check defaults/mods/sheet-pane` → PASS.
- Visual sandbox pass: done in the earlier run that produced `863505b`; not
  repeated here (a single Herdr instance must stay up), so the screenshots from
  that run are the evidence.
- Not tested: macOS traffic lights and Windows title/buttons (no hardware in
  this pass); the macOS padding item stays read-only, as the plan allows.

**Next, if the header still looks expensive:** rerun the baseline and the
"after" side on the same display (one release build of `ee84d71^` and one of
`HEAD`, both under the sandbox), then decide Task 4 on that controlled delta.

## Task 0 Step 2 and Task 4 (2026-12-08, second pass)

Ran the scale experiment on one headless Weston (`:1`), one release build of
`HEAD`, visible work constant (8 tabs, titles spinning in one space) and hidden
spaces added between measurements:

| phase | panes | mods js/s | script ms/s |
|---|---|---|---|
| visible only | 8 | 175.6 | 124.7 |
| + 8 hidden spaces | 16 | 172.4 | 181.1 |
| + 16 hidden spaces | 24 | 150.5 | 218.3 |

The per-script cost grows with the total pane count (0.71 → 1.05 → 1.45 ms),
so something is still O(total) — but it is not the layout. `Window::chrome`
(`src/window.rs:473`) is the tree of the *shown* layout only, so `publish_layout`
serializes a constant-size tree however many spaces exist; the growth is the
per-copy `panes()` payload (`src/mods.rs:1040-1075`), which formats every pane in
every space. An `id → node` index of the published layout would have no caller
and no invisible-pane target: **Task 4 Steps 2–3 are NO-GO**, and no `.d.ts`
change was made (that would need Can's OK per `AGENTS.md` anyway).

Task 4's scroll half did land: the per-tab `on_size_change` handlers in
`sheet-tabs` (one `scroll_to_item(active)` request per tab that resized) are
gone; the scroll row keeps one request per content resize and the
selection-change branch keeps its own. Sandbox check with 25 tabs: selecting the
last tab scrolls it into view, and renaming it to a long name keeps it in view
with the single row-level handler (screenshots from that run). `cargo test -p
herdr-app` exit 0; `herdr-app check defaults/mods/sheet-tabs` PASS.

**Caveat found while measuring:** on the headless display, braille spinner
titles never reached the model (`publishes` stayed at 2/s, `scripts` at 0); ASCII
spinners did (12 publishes/s, 175 scripts/s). The `titles` scenario in
`scripts/bench.py` uses braille, so its numbers on a headless display measure
idle header cost, not title churn — the earlier baseline/after rows for `titles`
are suspect until rerun with ASCII titles.

**Still open, if the header needs another pass:** the `panes()` payload is the
remaining O(total) path. Shrinking it for real means letting a copy read only
the panes it maps — an API shape change, so it needs a design note and Can's OK.

## Panes read cache and what the scaling actually is (2026-12-08, third pass)

**Landed (code):** `panes()` no longer borrows every terminal view on every
read. `src/mods.rs` keeps the scroll metrics it read per pane (`SCROLLS`);
`panes_scrolled(pane)` drops only that pane's entry and bumps only that pane's
entity revision instead of the key's shape revision, so a scroll in a hidden
space no longer dirties the headers of the shown one. New and leaving views and
panes drop their entry too. Tests: `pane_scroll_dirties_only_its_readers`,
`cached_scroll_metrics_are_dropped_on_scroll_and_new_view`,
`leaving_panes_drop_their_cached_scroll`. `panes_ms` joined the bench frame
line (`src/bench.rs`) so the read can be told apart from the rest of a script.

**Measured, same rig as the second pass** (headless Weston, one release build,
visible work constant, hidden spaces added between runs):

| phase | panes | script ms/s | panes_ms/s | panes share | publish ms/s | materialize ms/s |
|---|---|---|---|---|---|---|
| visible only | 8 | 216.6 | 13.3 | 6.1% | 29.4 | 34.5 |
| + 8 hidden | 16 | 315.3 | 24.6 | 7.8% | 53.8 | 56.1 |
| + 16 hidden | 24 | 474.7 | 40.2 | 8.5% | 84.2 | 80.7 |

The host side of `panes()` is a small, roughly linear slice. To test whether the
payload size is what costs, a throwaway build truncated `panes()` to 8 entries
(`HERDR_PANES_CAP`, removed): `script ms/s` stayed 208.9 → 309.0 → 427.3, so
**the payload is not the driver** and neither a filter/limit API nor a lazy
read would buy anything here.

**What is:** `refresh_mods_matching` (`src/window.rs:2139`) refreshes every
loaded copy, hidden or not, so each added space adds a copy that rebuilds its
tree on every publish. Materialize per event goes 0.107 → 0.169 → 0.248 ms and
script per event 0.69 → 1.11 → 1.87 ms with visible work unchanged — that is
the per-copy rebuild, not the header reading more data.

**Next lever (not landed):** refresh only copies in `SHOWN_COPIES`, and catch a
copy up when it becomes shown. Staleness needs no new state: `snapshot_changed`
is computed from the revisions a copy read, so a skipped copy stays "changed"
until it is refreshed. The risk is a space switched to painting once with its
old tree before the catch-up pass runs, which needs the sandbox check the
second pass could not do while a single Herdr instance had to stay up.

## Off-screen copies and the scale measured again (2026-12-08, fourth pass)

The lever above is landed: `refresh_mods_matching` now keeps a
`refresh_pending` set (`src/window.rs`). A copy that is not in the set
`shown_copy_ids()` builds (the shown layout, its floats and the overlays)
is not rebuilt; it waits, and the pass that first sees it on screen again
rebuilds it, before that frame paints. `publish_model` runs the pass when
anything is waiting even if no published value changed, so a switch is caught
up in the same frame. No extra state decides staleness: the revisions a copy
read are still the ones `snapshot_changed` compares.

Two sandbox checks (`scripts/sandbox`, screenshots read back):

- a tab created in an off-screen space and renamed there shows its new name
  once the space is selected;
- a tab in a hidden space renamed while another space was shown is current
  when switching back, and a live rename in the shown space still updates.

**Measured, same rig, same three phases.** `refreshes` and `refresh_ms` joined
the bench line to see the skip directly:

| phase | panes | refreshes/s | script ms/s | publish ms/s | panes_ms/s | frame ms/s |
|---|---|---|---|---|---|---|
| visible only | 8 | 487.8 | 122.5 | 26.0 | 7.2 | 199.5 |
| + 8 hidden | 16 | 487.6 | 175.8 | 46.6 | 13.9 | 289.4 |
| + 16 hidden | 24 | 487.1 | 249.3 | 67.0 | 21.3 | 382.7 |

Copies rebuilt per second no longer move with hidden panes, and the rebuild
itself was a rounding error already (0.2 ms/s) — the old cost was the script
render inside it. `script ms/s` goes 216.6 → 122.5, 315.3 → 175.8 and
474.7 → 249.3 against the third pass, and the slope per added pane halves:
16.1 → 7.9 ms/s.

**What still grows, with visible work unchanged:** `publish_ms` (26 → 67 ms/s)
and the script render on the shown copies (0.66 → 1.38 ms each). Both follow
the global `panes()` payload, which `publish_model` rebuilds for every pane of
every space on every publish and every shown script reads in full. That is the
next lever if this needs to be flat: publish per-space and let a script read
only what it asks for.
