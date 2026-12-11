# PERFORMANCE_REPORT — Onda 0/1

## Baseline medido
| Métrica | Valor | Nota |
|---|---:|---|
| `target/release/herdr-app` | 107M | Linux x86_64 build existente |
| `herdr-app --help` | 1098 bytes | stdout |
| `herdr-app --skill` | 17816 bytes | stdout |
| `cargo test --bin herdr-app` | 745 pass / 0 fail / 2 ignored | ok |
| `cargo test -p herdr-browser` | 21 pass / 0 fail | ok |

## Medição exploratória isolada (2026-12-11)

Comando: `herdr-browser-bench --duration-secs 6`, viewport 1280×800, display
Weston privado do sandbox, HOME/XDG temporários. A página de teste anima CSS e
dispara clique a cada 500 ms. Isso mede o loop WebKitGTK do harness, não o daemon
browser completo nem a apresentação GPUI/RPC; portanto é indicativo, não aceite
C2 end-to-end.

| Métrica | Resultado | Referência |
|---|---:|---|
| Captura | 44.12 FPS; 15.61% frames perdidos | `/tmp/opencode/herdr-browser-bench-engine.json` |
| Intervalo de frame | P50 18.70 ms; P95 36.77 ms; máximo 66.70 ms | mesmo relatório |
| Custo de captura | P50 8.82 ms; P95 14.41 ms; máximo 28.51 ms | mesmo relatório |
| Input→próximo frame | P50 11.53 ms; P95 16.33 ms; 11 amostras | mesmo relatório |
| CPU do harness | 2170 ms / 6006 ms (~36% de um core) | mesmo relatório |

Resultado não atende o alvo de frame P95 16.7 ms e captura P95 8 ms. Amostra
única curta; não representa daemon, GPUI ou cargas C1/C3/C4. Teste separado com
`--snapshot-capture` teve instrumentação de estágios zerada e não é usado como
baseline comparável (`/tmp/opencode/herdr-browser-bench-snapshot.json`).

## NÃO MEDIDO (procedimento)
| Métrica | Como medir |
|---|---|
| CPU idle app/browser | `pidstat -u -p <pid> 1` por 5 min, sessão ociosa |
| RSS 30 min | amostrar `ps -o rss=` 1/min com churn de terminais/abas |
| Frame capture P50/P95/P99 end-to-end | instrumentar e expor `capture_stage_metrics` no daemon; hoje existe apenas no harness |
| Input->frame end-to-end Herdr | incluir t0 RPC e t1 apresentação GPUI; o daemon sozinho não mede o frame visível na janela |
| Startup wall-clock | `hyperfine --warmup 3 './target/release/herdr-app --help >/dev/null'` (CLI) + sandbox start isolado |

## C1/C3/C4 — daemon standalone (2026-12-11)

Executado com `target/debug/herdr-browser` e daemon próprio, `DISPLAY=:1`
(Weston privado de `scripts/sandbox`), `XDG_RUNTIME_DIR`, `XDG_STATE_HOME` e
`HOME` exclusivos em `/tmp/opencode/herdr-browser-perf`. Sem navegação externa:
C1 e C3 usam arquivos HTML locais; C4 abre 10 cópias da página estática. O
script de coleta está em `/tmp/opencode/herdr_browser_perf_run.py`; os dados
brutos em `/tmp/opencode/herdr-browser-perf-results.json`. `frame_seq` foi lido
via `herdr-browser tabs`; latência é desde o início do comando `scroll` até a
primeira leitura RPC que observou avanço, portanto inclui polling/CLI e não é
latência visual na janela.

| Carga | Resultado | Interpretação |
|---|---|---|
| C1 estática, 5.08 s | 0 frames novos (seq 3→3); RSS 181232→181168 KiB; CPU 183 ticks/5.08 s (~36% de um core assumindo 100 Hz) | Após load, a página não mudou e não houve captura nova; não equivale a taxa de apresentação. |
| C3 scroll longo, 10.02 s | 20 frames (seq 5→25), ~2.00 frames/s para 2 scrolls/s; input→frame observado P50 166.5 ms, P95 203.0 ms, máximo 207.6 ms; RSS 181268–185276 KiB | Capturas correspondem a mudanças provocadas, não a playback 60 FPS. P95 inclui polling e subprocessos da CLI. |
| C4, 10 abas, 71 trocas em 15.13 s | RPC `switch` P50 99.6 ms, P95 141.6 ms, máximo 180.4 ms; RSS 372236–373428 KiB; `frame_seq` não avançou nas páginas estáticas | Mede RPC/ativação e RSS do daemon, não fluidez da troca desenhada pelo GPUI. |

Na medição anterior, `capture_stage_metrics` estava ligado somente ao
`herdr-browser-bench` por
`start_capture_stage_metrics()` / `take_capture_stage_metrics()` em
`crates/herdr-browser/src/bin/herdr-browser-bench.rs`; por isso os resultados
acima não incluíam distribuição de estágios do daemon. CPU idle por 5 min, RSS
por 30 min e input→frame visual continuam **NÃO MEDIDOS**. Os resultados acima
são exploratórios e não satisfazem o critério de aceite C1–C4 end-to-end.

## Instrumentação daemon + GPUI (2026-12-11)

Adicionado opt-in `HERDR_BROWSER_CAPTURE_METRICS=1`, RPC `metrics.capture`
e CLI `herdr-browser metrics [--reset]`. O daemon mantém totais e uma janela
recente limitada a 4096 amostras por estágio; `--reset` zera a janela, mas
mantém a coleta habilitada. Percentis usam nearest-rank. `HERDR_APP_BENCH`
registra contadores/tempos CPU de render e leitura de SHM no GPUI, não a
apresentação confirmada pelo compositor/GPU.

Repetição exploratória em `scripts/sandbox` com Weston privado, estado/home
isolados e pane browser visível. C1 e C3 duraram 5 s; C3 aplicou 10 scrolls
espaçados em 500 ms. C4 abriu 10 abas e executou 30 RPCs de troca. O valor
`frame_ms` do app é agregado por janela de amostragem, não uma distribuição
de latência por frame.

| Carga | Estágios daemon | GPUI observado | Limite |
|---|---|---|---|
| C1 estática (5 s) | `snapshot_data`: n=235, P50 3.53 ms/P95 4.77/P99 4.89; `hash`: n=235, P50 0.61/P95 1.25/P99 1.61. Sem cópia/publicação após a captura estável. | Pane ficou estável; sem sequência sustentada de leituras SHM/render após estabilizar. | Tempo de snapshot inclui polling sem mudança visual; não é FPS. |
| C3 scroll (10 entradas/5 s) | `snapshot_data`: n=235, P50 5.86 ms/P95 7.47/P99 8.41; `copy`: n=10, P50 0.65/P95 0.85; `publish`: n=10, P50 1.31/P95 2.11. | Leituras SHM/materializações durante scroll; amostras por segundo chegaram a 4 leituras e 54.88 ms de `frame_ms` agregado. | Entrada foi via CLI/RPC, não input físico; não medimos input→frame nem conclusão do compositor. |
| C4 (10 abas/30 trocas) | `snapshot_data`: n=95, P50 3.60 ms/P95 6.72/P99 9.37; `hash`: n=95, P50 0.64/P95 1.22/P99 1.55. Troca CLI/RPC: P50 63.97 ms/P95 70.91/máx 71.61. | Houve leituras SHM/materializações e redraws durante trocas; `HERDR_APP_BENCH` é agregado por segundo. | Latência RPC inclui CLI e não é latência visual; amostra curta. |

Dados por janela em `/tmp/opencode/browser-c1-visible-metrics.json`,
`browser-c3-metrics-visible.json`, `browser-c4-visible-metrics.json`,
`browser-c4-visible-switch-ms.txt` e `/tmp/opencode/herdr-gpui-browser-bench.jsonl`.
São evidência exploratória correlacionada por cenário, não distribuição
input→apresentação. C1/C3/C4 continuam sem amostra longa, sem FPS efetivo
validado e sem tempo compositor/GPU; metas de input→frame visual permanecem
**NÃO MEDIDAS**.

## Feedback de apresentação Wayland (2026-12-11)

O opt-in `HERDR_APP_BENCH=<arquivo>` também habilita pedidos de
`wp_presentation` para commits bem-sucedidos do surface da janela Herdr. O
JSONL inclui `presentation_available`, contagens apresentadas/descartadas por
segundo e P50/P95/P99 de `submit_to_present` em ms, calculados sobre até 4096
amostras apresentadas válidas mais recentes; distribuições vazias são `null`.
`submit_to_present` é o intervalo entre a submissão no backend GPUI e o
timestamp que o compositor reporta como apresentado.

Esse protocolo não prova scanout físico nem visibilidade pelo monitor, e os
registros são da janela Herdr inteira: não atribuem cada apresentação a um
frame específico do browser. `wl_surface.frame` continua sendo apenas um sinal
de pacing, não um substituto. Compositor sem `wp_presentation` é reportado como
indisponível (`presentation_available=false`), sem fallback. Validação
exploratória em Weston 15.0.1 headless privado com seat falso, socket e
diretórios exclusivos: o app atualizado foi iniciado com `HERDR_APP_BENCH` e
registrou `presentation_available=true`, presented > 0 e discarded = 0. O
primeiro lançamento usou um binário antigo (sem os campos novos); após
`cargo build --locked --bin herdr-app` (exit 0), o runtime confirmou o schema.

| Carga | Evidência JSONL | Limite |
|---|---|---|
| C1 estática local, 7 registros de 1 s após estabilizar | `presentation_available=true`; 0 presented e 0 discarded | Sem redraw, não havia commits novos. Percentis são rolling do processo, não somente desta carga. |
| C3, 10 scrolls via `herdr-browser` ao longo de 5 s | 11 presented, 0 discarded em 7 registros; availability true | Input via CLI/RPC, não input físico. |
| C4, 10 abas locais / 30 trocas via CLI | 73 presented, 0 discarded em 8 registros; availability true | Mede commits da janela durante trocas RPC, não fluidez visual nem causalidade por frame do browser. |

Saída bruta e logs em `/tmp/opencode/herdr-presentation-weston/`. O backend
headless confirma o caminho de protocolo e a serialização; não simula scanout
físico. As amostras são curtas e exploratórias, não caracterizam metas de FPS,
latência input→pixel ou desempenho de compositor real.

## Demanda de captura do pane visível (2026-12-11)

O mod enviava `capture_demand=true` sempre que o pane browser estava visível e
focado, mesmo sem carregamento, interação ou mudança de frame. Cada RPC
renovava a janela ativa do daemon (captura a cada 16 ms, em vez de 50 ms após
2,5 s ocioso). O mod agora inclui demanda rápida somente quando o pane está
visível **e** a página está ativa (carregamento, interação recente, captura de
seletor/diálogo ou frame recém-alterado). A captura ociosa de 50 ms continua
observando páginas sem mudança recente e percebendo mudanças futuras. Uma
animação contínua renova a atividade a cada frame e mantém deliberadamente a
captura rápida para priorizar FPS, com o custo de CPU correspondente.

Medição de 6,07 s em HTML estático, daemon WebKit privado, sem outro cliente:

| RPC `tab.list` | Amostras `snapshot_data` | Taxa | Publicações |
|---|---:|---:|---:|
| sem `capture_demand` | 108 | 17,8/s | 0 |
| com `capture_demand=true` | 298 | 49,1/s | 0 |

No pane sandbox, uma amostra estática da versão anterior teve 328 amostras/6 s
(54,7/s); na build final, 112/6 s (18,7/s). A taxa caiu ~66%, mas os viewports
dos panes diferiram, então esta comparação é apenas corroborativa. Na build
final, com viewport 481×642, a animação CSS avançou `frame_seq` 290 em 7,87 s
(36,9 FPS capturados); `snapshot_data` teve n=297, P50 4,54 ms, P95 9,90 ms e
P99 11,62 ms. O P95 excede o critério de captura de 8 ms. São frames capturados,
não FPS apresentado; `HERDR_APP_BENCH` reportou `presentation_available=false`
no Weston deste sandbox. Como evidência complementar, duas capturas do pane via
`scripts/sandbox shot`, separadas por 350 ms, diferiram em 8.280 pixels no crop
do pane; o bloco animado mudou de posição. Isso confirma quadros distintos na
captura da janela, mas não substitui `wp_presentation` nem prova scanout. A meta
de 60 FPS continua não validada.

## Cadência por prazo monotônico (2026-12-11)

O daemon passou a agendar capturas por prazo monotônico entre inícios, pular
slots perdidos após overrun e limitar o polling RPC ao menor entre 4 ms e o
próximo prazo (com espera mínima de 1 ms). Em sandbox privado, sem suíte de
testes concorrente, a fixture C2 animada capturou 423 avanços de `frame_seq` em
7,92 s: **53,39 FPS capturados**. `snapshot_data` (n=444): P50 2,282 ms, P95
3,449 ms, P99 3,676 ms. O viewport ficou em 338×642, diferente da medição
anterior de 481×642; portanto, a comparação de taxa não é pareada. A meta de
60 FPS capturados continua não atingida/não validada, e FPS apresentado ou
scanout físico seguem sem comprovação neste sandbox (`wp_presentation` não
atribuído a frames do browser). `cargo test --manifest-path
crates/herdr-browser/Cargo.toml --bin herdr-browser capture_ -- --nocapture`
passou (5 testes); `cargo test --manifest-path
crates/herdr-browser/Cargo.toml` passou (58 testes); `bun test
scripts/browser-polling.test.js` passou (10 testes). A suíte `just test` passou:
254 testes de scripts e 1.854 testes Rust.

Verificações da etapa anterior: `bun test scripts/browser-polling.test.js` (10 pass) e
`cargo test --manifest-path crates/herdr-browser/Cargo.toml` (55 pass).
`herdr-app check defaults/mods/herdr-browser` passou. Uma execução anterior de
`just test` falhou em `window::tests::hidden_tabs_follow_the_window`; o teste
focado também falhou uma vez com a asserção de layout `"main"`/`"test"`. A falha
não foi reproduzida no baseline, no A/B isolado com o layout atual, nem nas
reexecuções focada e completa. A execução final de `just test` passou: 254 testes
de scripts e 1.854 testes Rust, sem falhas. Tratar a ocorrência anterior como
intermitente, sem causa confirmada. A validação do agendamento, incluindo suíte
final atualizada, está no bloco "Cadência por prazo monotônico" acima.

## C2 pareado com apresentação Wayland (2026-12-11)

Depois da cadência por prazo monotônico, foram feitas duas janelas de 10 s no
mesmo daemon/runtime privado e na mesma fixture C2. O `<div id="size">` da
página confirmou `338×642` nas duas extremidades de cada janela; o viewport
interno do WebKit ficou 364×692 por causa da escala/área da janela. O app
Herdr rodou como cliente Wayland no Weston headless privado com renderer GL,
seat/socket/runtime isolados, `HERDR_APP_BENCH` ativo e a pane browser visível.
O renderer GL foi necessário: com o renderer padrão, houve `ERROR_SURFACE_LOST`
e nenhum feedback, portanto aquela execução não foi usada.

| Janela | `frame_seq` | `requestAnimationFrame` | `wp_presentation` janela | Estágios daemon |
|---|---:|---:|---:|---|
| 1 (10,185 s) | 602 = **59,11 FPS** | 611 = **59,99/s** | 584 = **57,34/s**, 0 descartes; P95 rolling 20,13 ms | `snapshot_data` P95 3,421 ms; `copy` 0,178 ms; `publish` 0,518 ms |
| 2 (10,187 s) | 606 = **59,49 FPS** | 610 = **59,88/s** | 586 = **57,52/s**, 0 descartes; P95 rolling 20,10 ms | `snapshot_data` P95 3,365 ms; `copy` 0,182 ms; `publish` 0,506 ms |

O custo de captura/cópia/publicação não explica a diferença para 60 FPS. A
captura acompanha o `requestAnimationFrame` com pequeno déficit; os commits da
janela observados pelo compositor ficam cerca de 1,5–1,8/s abaixo da captura.
Isso localiza a perda depois da produção de frames, mas não identifica sua
causa exata: o feedback Wayland é da janela inteira, sem correlação causal com
um frame específico do browser. Também não comprova scanout físico. Um teste
anterior de intervalo 15 ms, ainda sem apresentação Wayland válida, variou
57,74–59,86 FPS e aumentou CPU sem ganho consistente; foi revertido para 16 ms.

Como teste diagnóstico, um clone descartável do mod no `HERDR_APP_HOME` privado
reduziu apenas o polling GPUI de 16 para 8 ms (o arquivo shipped e o checkout
não foram alterados). Um primeiro par de janelas no clone mostrou captura
59,83/59,21 FPS e apresentações 58,84/57,84/s, sem efeito consistente.

Para controlar a ordem e manter runtime, daemon, app, compositor, fixture e DOM
fixos em `338×642`, foi repetido como A–B–A (16 ms, 8 ms, 16 ms):

| Janela | Poll | Captura | rAF | `wp_presentation` | Materialização | CPU ticks daemon/app |
|---|---:|---:|---:|---:|---:|---:|
| A1 (10,203 s) | 16 ms | 58,91/s | 59,98/s | 57,14/s | 57,34/s | 116/277 |
| B (10,199 s) | 8 ms | 59,03/s | 60,01/s | 57,26/s | 55,10/s | 112/270 |
| A2 (10,194 s) | 16 ms | 59,55/s | 60,04/s | 57,88/s | 57,98/s | 114/278 |

Não há aumento de apresentação em B: 57,26/s fica entre A1 (57,14) e A2
(57,88), e a materialização em B cai para ~55,1/s. A diferença A1→A2 também
mostra variação temporal sem trocar o poll. Os estágios daemon permaneceram
baixos (P95 `snapshot_data` 2,669/2,553/3,348 ms; cópia
0,170/0,159/0,168 ms; publicação 0,480/0,466/0,452 ms). O teste não prova que
Weston seja o gargalo, mas descarta ganho reproduzível por dobrar a frequência
de polling; não há mudança de cadência justificada. O clone e layout temporários
foram removidos.

Evidências: `/tmp/opencode/bs5-wayland-gl-run-index.txt`,
`/tmp/opencode/bs5-wayland-gl-run{1,2}-metrics.json` e
`/tmp/opencode/bs5-wayland-presentation-gl.jsonl`; teste 8 ms:
`/tmp/opencode/bs5-wayland-clone8-run-index.txt`,
`/tmp/opencode/bs5-wayland-clone8-run{1,2}-metrics.json` e
`/tmp/opencode/bs5-wayland-presentation-clone8.jsonl`; A–B–A:
`/tmp/opencode/bs5-aba-index.txt`, `/tmp/opencode/bs5-aba-{A1,B,A2}-metrics.json`
e `/tmp/opencode/bs5-wayland-presentation-aba.jsonl`. O alvo de 60 FPS
capturados e apresentados permanece **não atingido**; a apresentação está
medida via compositor, mas frames browser individuais e scanout seguem sem
validação.

## Comparação com cliente Wayland independente (2026-12-11)

Para verificar se o Weston headless GL tinha um teto global abaixo de 60/s,
um cliente Wayland temporário pediu feedback `wp_presentation` para cada commit
a ~60 Hz. No mesmo Weston `1400×900`, renderer GL e conexão isolada, cliente
`96×64`: 720 commits em 11,984 s, 720 apresentados, 0 descartados (**60,08/s**).
Em seguida, ainda no mesmo Weston, C2 do Herdr no DOM `338×642`: captura
57,78/s, rAF 59,99/s e `wp_presentation` da janela 55,98/s, 0 descartes;
`snapshot_data` P95 3,641 ms. Isso mostra que o compositor pode confirmar
aproximadamente 60 apresentações/s para outro surface nessa configuração.

O teste foi repetido com o surface independente em `1400×900`, usando três
buffers SHM reutilizados: 360 commits em 5,984 s; 358 apresentados e 2
descartados (**59,83 apresentados/s**), refresh reportado médio 16,667 ms.
Depois, sem reiniciar Weston, C2 do Herdr obteve captura 59,42/s, rAF 60,00/s
e 57,94 apresentações/s, 0 descartes; `snapshot_data` P95 3,444 ms. O probe
full-size também foi medido sozinho noutro Weston de mesma configuração:
360/360 em 5,984 s (**60,16/s**), sem descartes. Os flags `vsync` e
`fixed_rate` vieram zerados nas três medições independentes; portanto, isto
testa pacing/feedback do compositor headless, não scanout ou sincronismo físico.

A comparação refuta um teto fixo de 57,5/s do Weston neste setup e desloca a
investigação para o caminho de renderização/submissão do Herdr ou sua interação
com a carga da janela; não identifica ainda a etapa exata. A métrica segue sendo
da janela inteira. O cliente foi apenas um spike temporário compilado em
`/tmp/opencode`; nenhum código ou dependência do produto foi alterado.

Evidências: `/tmp/opencode/bs5-wayland-probe-reference2.txt`,
`/tmp/opencode/bs5-wayland-probe-full-herdr.txt`,
`/tmp/opencode/bs5-wayland-presentation-full-herdr.jsonl`,
`/tmp/opencode/bs5-wayland-probe-full.txt` e
`/tmp/opencode/bs5-wayland-presentation-reference2.jsonl`.

## Top 10 custos/riscos (fora browser engine; A6 + A1)

1. **A6-P1-01 (Média/Alta)** Wakeups fixos 400ms/500ms (`window.rs:770-775,829-923,5164-5191`). Quick win: backoff idle.
2. **A6-P1-02 (Média/Alta)** `tend_terminals` faz trabalho por tick/terminal (`window.rs:2653-2694`). Quick win: gates por mudança.
3. **A6-P1-03 (Média/Alta)** `track_folders` agenda git/folder_info e pode salvar/publicar (`window.rs:2837-2906,6464-6485`). Quick win: debounce.
4. **A6-P1-04 (Média/Alta)** Caches sem poda (`seen_live/cwds/model.agents/folder_info`) (`window.rs:551,2639,2856,2894`; `model.rs:89-95,668`).
5. **A6-P1-05 (Alta/Média)** Recovery marca sleeping local sem CAS confirmado (`window.rs:3206-3219`). Risco de inconsistência.
6. **A6-P1-06 (Média/Alta)** `unwrap()` em sleep/wake (`window.rs:3418-3421,3624-3627,3686`). Quick win: early-return.
7. **A6-P1-07 (Média/Alta)** Sem watcher: poll/scan disco a cada 400ms (`window.rs:5187-5191`).
8. **A6-P1-08 (Média/Alta)** Build pesado: default inclui `android-video`; sem release LTO/strip/codegen-units (`Cargo.toml:18-23,111-120`).
9. **A6-P1-09 (Baixa/Média)** `publish_model`/sync serializam/comparam frequentemente (`window.rs:1776-2325`).
10. **A6-P1-10 (Alta/Alta)** `window.rs` monólito concentra subsistemas críticos (manutenção/regressão).

## Quick wins seguros (ordem)
1. Endurecer `unwrap()` sleep/wake (baixo risco).
2. Backoff fallback sem watcher (baixo risco).
3. Podar caches mortos com regra conservadora (não tocar `seen_live` sem teste de recovery).
4. Gate `reattach/tell_term` por mudança.
5. Instrumentação tracing de `poll/tend_terminals/track_folders/flush_documents`.

## Impacto esperado
- CPU idle e wakeups: queda mensurável (validar com pidstat/powertop).
- RAM sessão longa: estabilizar (validar RSS/map sizes).
- Confiabilidade recovery: eliminar inconsistência CAS local/remota.
