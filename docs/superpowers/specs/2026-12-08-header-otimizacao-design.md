# Design: otimização completa do header (backend + frontend, Rune vs GPUI)

**Status:** aprovado pelo parceiro em 2026-12-08 (Opção A).
**Escopo:** header do layout main — barra superior `sheet-tabs` (46px, `window_drag`)
+ header por pane `sheet-pane` (32px). Host Rust que os alimenta incluso.

## Intenção e porquê

O header é re-renderizado por qualquer mudança de pane/space no processo inteiro,
e o host reconstrói snapshots completos a cada publish. Com agentes girando título
(~10 Hz/agente), o custo escala com panes invisíveis, não com o que está na tela.
Este design corrige isso com medição antes de qualquer porte JS→Rust, melhora a
animação onde ela hoje é abrupta ou inexistente, e fecha o comparativo Rune vs GPUI
com números medidos neste repo.

## Comparativo Rune vs GPUI (medido, 2026-12-08)

| Critério | Rune-motion | GPUI |
|---|---|---|
| Uso no repo | 1 crate vendorizada, 0 deps, 8 de 92 símbolos públicos usados, 1 arquivo chamador (`src/window/motion.rs`) | 8 crates vendorizadas, ~159 mil LOC prod, subárvore de 422 crates (71% do app), 667 refs em `src/` + 1.152 no `herdr-shell` |
| Peso no binário release (110.434.552 B, unstripped) | **43 símbolos, 51 KiB de `.text`**; zero símbolos de `scene/choreo/transition/keyframe` | O restante: é o renderer, a janela e a camada de mods inteiros |
| Efeito de cortar mortos | ~5,5 mil LOC inalcançáveis de `vendor/rune-motion` ainda compilam (declarados em `lib.rs:32-55`), mas o linker já descarta o código: cortar economiza **tempo de compilação, não binário** | Cortar qualquer feature quebra produto: `render-to-image` = `herdr-app shot` (`src/control.rs:240`), `font-kit` = fallback de fontes Linux, `x11`/`wayland` = display server, `inspector` = bindings JS no release |

Veredito: não são substitutos. GPUI é a fundação; Rune é acessório pontual de
animação. Nenhuma feature GPUI sai deste plano.

## Achados (4 frentes read-only, evidência arquivo:linha)

### Backend/host (`src/mods.rs`, `src/window.rs`, `crates/herdr-shell`)

1. **Revisão global:** revisão é por chave (`panes`, `spaces`), não por entidade
   (`mods.rs:717,909-910,978-984`). `window.rs:2123-2143` refresca todas as cópias
   que leram a chave → rebuild JS + materialize em `view.rs:159-162,243,314`.
   Qualquer pane mudar reconstrói `sheet-tabs` + todos os `sheet-pane` visíveis.
2. **`panes()` clona tudo, por cópia:** clone do array + `program_background`
   formatado + `scroll_metrics()` por pane (`mods.rs:913-936`), clonado de novo em
   `to_host` (`1040-1049`) e `into_js` (`host_modules.rs:443-464`).
   Custo = cópias visíveis × panes totais (todas as spaces).
3. **`publish_model` reconstrói do zero sempre** (`window.rs:2165-2244`) +
   clone e compare profundo (`mods.rs:775-888`, `748-761`). Título girando paga
   rebuild+clone+compare a ~10 Hz/agente mesmo sem re-render final.
4. **`theme()`/`settings()` sem cache:** `serde_json::to_value` + clone profundo
   por chamada (`mods.rs:1562-1563`); `sheet-pane` chama por cópia.
5. **`layout()` clona a árvore inteira** por leitura (`mods.rs:1548`); publish
   serializa a layout toda (`763-772`).
6. **Chrome nativo absolvido:** `titlebar.rs:41-73` tem early-return; grips Linux
   alocam ≤8 divs/frame. Não otimizar.
7. **Já otimizado (não refazer):** clean frame pula script (`view.rs:18-23,139-162`);
   commit `05285e3` = 1 snapshot host/frame na sidebar + removeu `notify` em resize;
   revisão só sobe se `old != new`.
8. **Bench cego por mod:** `src/bench.rs:34-44,72-88` soma todos os mods; sem
   contador por cópia/leitura/publish_model, JS vs host não se separa sem medir.

### Frontend JS (`defaults/mods/sheet-tabs`, `sheet-pane`)

1. **O(T×P) por render:** `allPanes.find()` 2× por aba + 3 regexes Unicode
   (`label()`/`clean()`, `sheet-tabs:204,206,17-20`). O irmão `tabs:104-110` já
   usa `Map` O(P+T). Fix fica em JS (cache/memo), sem porte.
2. **I/O síncrono em `render()`:** `syncPanel()` com `JSON.parse(localStorage)` 2×
   por render (`:44-62,130-150,237`) e `setItem` no meio do render. Hidratar 1× no
   `init()` como `tabs:34,87` já faz.
3. **4 travessias DFS/render** (`sidebar`, `sheet-left-margin`, `panel`,
   `panel-body`) + `find()` repetido em `workspace-chrome:15`, `pane:12-25,67`.
   Candidato a índice no host — só com bench.
4. **Tempestade de scroll:** `scroll_to_item` em seleção (`:173`), em cada aba
   `i<=active` (`:233`) e no container (`:265`); resize dispara `notify()` =
   re-render completo por frame de drag/zoom. Coalesce no host é candidato.
5. **Side-effects em render:** `syncSidebar()` pode disparar comandos durante o
   render; idempotente, mas acoplado a re-renders.
6. **Drag-reorder invisível:** sem indicador de inserção; destino só sobre outra aba.
7. **Hover do pane = re-render JS inteiro** (`sheet-pane:74`) e botões
   montam/desmontam com pop; reserva de espaço não existe.
8. **Duplicação estrutural** entre `sheet-tabs`/`tabs` e `sheet-pane`/`pane`
   (drift já visível: filtro `programInk`/branch só num lado, `min_w(0)` só no outro).
9. **Squeeze apaga affordances:** `narrowTab<145` remove status, spinner, zoom **e
   o close da aba ativa** justo no overflow.
10. **Wheel `delta_lines` sem throttle** (`:110-112`): evento por evento dispara
    `tab.prev/next`; o caminho em pixels tem coalesce de 100 ms.
11. **Escopo:** layout `terminals` usa `terminals-bar`, não `tabs` — `tabs/main.js`
    é legado; bench prioritário é `sheet-tabs`.

Hints de custo JS a validar por bench: regex Unicode de `clean()` × abas × churn
de títulos; serialização host→JS por render (JS chama `panes()/layout()/theme()`
2–3×); `inkOn/mix` com `parseInt` + `**2.4` por render (provável desprezível).

### Animação e gráficos

1. **Loop são:** `tick_motion` (`motion.rs:319-345`) só pede `request_animation_frame`
   se sobra track ativa (`:342-344`) — idle não custa bateria por esse caminho.
2. **Rune subusado:** app usa só `AnimationStore` + 2 props escalares (`Presence`,
   `Share`); presets `REFLOW` (reflow de layout), props `OPACITY/SCALE/BLUR/...`
   e `Scene/LayoutAnim/Stagger` existem e não são usados — mas a camada JS de mods
   não anima `bg` via `.transition` (só `opacity|width|height|left|top` no gpui-kit).
3. **JS do header quase sem animação:** único caso é `.spin(900)` do spinner
   (`sheet-tabs:226`, `sheet-pane:85`). Zero `.transition`/`.loop` nos header mods.
4. **Já anima via Rune (host):** nós colapsáveis (sidebar/painel via
   `show_node/hide_node`, chamadores `window.rs:3932,3941`), split/close de pane
   (`animate_share`, `:3023,3040`), zoom (`:3589`), overlays por tipo.
5. **Hipóteses de jank a testar:** `Velocity::Zero` forçado em share/zoom
   (`motion.rs:161,187`) quebra continuidade em reversão rápida; `enter_overlay`
   sempre `set(0.0)` (`:198`) causa pop ao reabrir overlay em exit; `node_id()`
   recalcula hash FNV a cada leitura no layout (`:13-20`, chamadas em
   `window.rs:5142,5164,5182`).
6. **Limites gráficos:** blur da janela e corners cut são mutuamente exclusivos
   (`corners.rs:14-20`); pill arredondado/aba ativa pode desabilitar o efeito na
   árvore toda (`corners.rs:22-55,107-120`).
7. **Polish visual concreto (valores):** botões do pane ~20px → `size(28)` com
   `p7`/radius 6 em header 32px; close da aba svg 12px sem padding → wrapper
   `size(20).p(4).rounded(5)` com hover `bg(t.hover)` em tab h30; botão restore
   `self_end` → `self_center` na linha de 46px; status padronizar 7px
   `rounded_full` (hoje 6px/3 e 7px quadrado divergentes); ícone inativo com
   opacity 0.6 **e** `t.muted` = dupla atenuação → 0.8 ou hover em `t.foreground`.

## Abordagens consideradas

- **A (escolhida):** medir primeiro → quick wins provados (host + JS) → estrutural
  de backend e portes JS→Rust **só** se o baseline provar ganho. Mantém mod-first.
- **B (rejeitada):** header nativo em `src/window/` sem QuickJS por frame. Mais
  leve em runtime, mas quebra clone/extensibilidade de mods, cresce o core e exige
  OK do Can nas 3 perguntas do `AGENTS.md`.
- **C (rejeitada):** trocar GPUI por Rune como UI. Rune vendored não tem camada de
  render; seria replatform sem ganho provado (ver comparativo acima).

## Constraints

- Mod-first (`AGENTS.md` do repo): crescer o core exige discutir com Can (3
  perguntas). Este plano só otimiza host existente; nenhuma feature nova de core.
- API travada: se qualquer tarefa precisar mexer em `gpui-kit.d.ts`/`herdr.d.ts`,
  rodar `just api-update`; breaking change exige OK do Can (`just api-bless`).
- Nenhuma feature GPUI removida (ver tabela). Nenhum corte de módulo Rune entra no
  binário — só compile-time, e fica fora deste plano (YAGNI).
- JS de mod: nunca `setTimeout`/timer para animação; usar `.transition`/`.spin`/
  `.frames` nativos, que param quando o mod some.
- Nunca rodar `target/*/herdr-app` sem argumentos sem `HERDR_APP_HOME` scratch
  (abre segunda janela na setup real).
- Commits: lowercase conventional, linha única, sem co-author de IA.
- `defaults/` embarcado é substituído na inicialização para o usuário final;
  neste repo é a fonte shipped — editar direto, sem clonar.

## Fases (resumo; detalhe executável no plano)

0. **Baseline:** `scripts/bench.py --set titles|spinners` + sandbox variando panes
   invisíveis. Gate das Fases 2–3.
1. **Quick wins provados:** cache `theme()`/`settings()`; JS do `sheet-tabs`
   (Map, memo, hidratação no init, throttle `delta_lines`, squeeze mantém close/dot).
2. **Backend estrutural (condicional):** revisão por entidade, `publish_model`
   incremental, `panes()` sob demanda.
3. **Portes condicionais:** índice de layout no host, coalesce de scroll.
4. **Animação + gráfico:** retarget de velocidade/overlay, indicador de drag,
   botões do pane sempre montados com fade, polish de alvos/padding/status.
5. **Validação:** delta de bench, `herdr-app check` nos mods, `just test`,
   sandbox com `shot` antes/depois, regressão de drag/rename/painel-por-space.

## Objetivos / não-objetivos / anti-objetivos

- **Objetivo:** `script_ms/s` do header não escala com panes invisíveis; header
  continua idêntico visualmente exceto nos itens de polish listados.
- **Não-objetivo:** trocar framework, cortar features GPUI, podar módulos Rune,
  redesenhar o header, tocar no `terminals-bar`/`tabs` legado.
- **Anti-objetivo:** otimizar sem baseline (repetir `05285e3` às cegas); animação
  decorativa em header sempre visível (stagger de entrada de abas = custo sem ganho).
