# Herdr Desktop — contrato de design e QA visual

Revisão de referência: 25/12/2026. Este documento orienta mudanças no fork nativo GPUI e seus mods; não redefine o protocolo do Core. **Implementado no código** significa verificado no checkout de trabalho `b75d62d47e3633b467cefcfc0abaef5a632b1410` (master local auditado `a14c347545358c44b6f10fc55b131aabf74ab4d6`). **Perfil aprovado localmente** significa verificado no Herdr instalado 0.1.23, mas não implica que esteja versionado neste repositório. **Proposta** não significa implementado/testado.

## 1. Intenção e arquitetura

Herdr é um cockpit de orquestração: identificar projeto, agente, tarefa, estado e próximos passos com pouca carga visual. Navegação e recuperação de workspace são parte do produto, não apenas decoração. Orca é referência de organização: projetos/worktrees distintos, tabs e splits, foco preservado, identificação de agentes interativos e ferramentas no painel lateral. Não copiar Electron ou trocar GPUI/WebKitGTK para imitar sua aparência. A referência do fluxo foi inspecionada no [Orca, SHA f3814b48151984d0fdc0750a6cef8a1ffe38a413](https://github.com/stablyai/orca/tree/f3814b48151984d0fdc0750a6cef8a1ffe38a413), especialmente hidratação startup/terminal e replay de layout. O estado lógico do pane/agent não equivale ao PID transitório; uma alteração visual não pode destruir sessão, identidade, layout ou isolamento.

- Hierarquia: barra superior com tabs e comandos; sidebar de projetos e agents; área central de trabalho; ferramentas sob demanda no painel direito; status discreto no rodapé.
- Identidade: superfícies neutras, texto legível, sem gradientes decorativos ou grandes preenchimentos de cor de marca. Blood Code usa vermelho apenas como acento, foco, seleção discreta e controles primários.
- Informação: ícones familiares + textos curtos e truncamento com tooltip; estados previstos (vazio, loading, erro, indisponível, recuperando, trabalho, bloqueado, concluído).
- Não sacrificar latência/renderização ou a independência das sessões para adicionar animações; usar animações nativas pequenas, nunca loops de redraw.

## 2. Fontes de verdade e cascata

1. Código: [src/settings.rs](src/settings.rs) (`ThemeFile`, `palette`, `resolve`, `themes`), [src/window.rs](src/window.rs) (`effective_look`), layout em `defaults/layouts/*.json`, componentes em `defaults/mods/`, API versionada em `api/` e `defaults/herdr.d.ts`.
2. Leia [defaults/AGENTS.md](defaults/AGENTS.md) e [docs/mods.md](docs/mods.md) para comandos, schema, hot reload e compatibilidade. Não duplique a API aqui. Consulte versão da CLI instalada via `herdr-app --skill` quando necessário.
3. Perfil pessoal aprovado (não distribuído pelo fork): `$HERDR_APP_HOME/layouts/orca-look.json`, `themes/blood-code.json` e mods pessoais; home padrão `~/.config/herdr-app`. A configuração real tem prevalência para verificar fidelidade, não para exportar estado pessoal. SHA256 da revisão auditada: Blood Code `deb45dc41cce82b21e4269863745558c95b3de8c2ef31296ab589e271c505c8a`, layout `c5c4081a14a667ae2d2d03452b5138e82a2dea942dbf19987414222238c24665`.
4. Presets graphite, ink, moss, paper e arquivos de temas são alternativas legítimas. A escolha explícita de tema substitui os overrides de cor estáticos do layout (`effective_look`, teste `effective_look_keeps_layout_colors_until_explicit_theme_pick`); a escolha não elimina o layout, a fonte terminal individual, controles ou posições. Um tema novo não altera nem substitui os outros.

### 2.1 Paleta semântica

Separar **valores globais** de **aliases semânticos** como Fluent 2. `ThemeFile` aceita `background`, `foreground`, `selection`, `cursor` opcional, exatamente 16 cores ANSI e o mapa opcional `colors`. Mods consomem `theme()` no render e não hex fixo para chrome/texto/estados. `resolve` deriva os tokens, aplica overrides e preserva o comportamento claro/escuro. Layout usa nomes semânticos para background, border e focus.

Os valores abaixo são o perfil Blood Code aprovado auditado, não defaults universais nem nova prescrição para Paper.

| Papel / token existente | Blood Code local |
|---|---|
| `background`, `chrome` | `#080809` |
| `canvas` (atrás dos cards) | `#060607` |
| `surface`, `popover`, `raised` | `#101011`, `#151517`, `#1b1b1d` |
| `hover`, `selected`, `selection` | `#202023`, `#21181b`, `#382027` |
| `border`, `input` | `#303033`, `#7b7b80` |
| `foreground`, `terminal_foreground` | `#f2f2f2` |
| `muted`, `dim` | `#b8b8bb`, `#9f9fa4` |
| `accent`, `solid`, `ring`, `cursor` | `#ff2048` |
| `accent_foreground`, `solid_foreground` | `#080809` |
| `working`, `blocked`, `done` | `#dfb677`, `#ff617c`, `#91be9b` |
| `idle`, `unknown` | `#9f9fa4`, `#b8b8bb` |

ANSI não é sinônimo de estado do produto; respeitar esquemas e cores de programas na área terminal. Não usar vermelho como única evidência de bloqueio, nem fundo de destaque como única evidência do foco. Rodapé real no perfil local `mods/ptbr-workspace-status/main.js::render` foi corrigido para `bg(t.chrome)`, em vez de preto fixo: teste de troca Blood Code → Paper → Blood Code confirmou pixels `#080809 → #f1f1ee → #080809`. Esse resultado pertence à configuração local e não é prova de que defaults/ ou todos os mods tenham cobertura.

## 3. Tipografia, densidade e componentes

As medidas são px lógicos no zoom 1. Não aplicar zoom global para aumentar labels: isso altera o terminal. Fontes padrão embarcadas segundo o guia: Geist (UI), JetBrains Mono 14 (terminal); o perfil aprovado declara `ui_font: Adwaita Sans` (fonte do sistema existente), independente de `font`/`font_size`. Preservar fonte/tamanho do terminal selecionados pela pessoa.

| Componente | Perfil local observado (não default universal) | Fonte |
|---|---|---|
| Tabs de trabalho e menu | texto 14; ícone comum 16; tab 30 alto; botões 32; gap 6; radius 8 | `mods/better-tabs-iconbar/views/{ui,tab-bar}.js` |
| Espaços | texto base 14; linha principal 32/worktree 30; ícone comum 16; avatar distinto; agentes inline 30; status dots 6 | `mods/kolczyk/spaces.js` |
| Navegação lateral | row 30/search 32; texto 14; ícone 16; radius 7–8 | `mods/ptbr-sidebar-nav-tarefas/main.js` |
| Painel de ferramentas | tabs/plus 30; texto 14; ícone 16; launcher 42; radius 6–8 | `mods/ptbr-panel-launcher/main.js` |
| Cabeçalho pane | 30; texto 14; controles 30/ícones 16; status menor | `mods/sheet-pane/main.js`, `layouts/orca-look.json` |
| Divisões em Orca-look | gap 6, radius 8, focus 1 com `accent`; sidebar nominal 220/min 44, painel nominal 368/min 280 | `layouts/orca-look.json` |
| Rodapé | 28 alto, texto 11, botões 22, ícone 14/12, `chrome` | `mods/ptbr-workspace-status/main.js` |

O layout instalado é uma cópia pessoal (`cloned_from: herdr-sim 0.1.15`), não template universal. Os defaults do repositório têm comportamento diferente: em `defaults/layouts/main.json` o gap configurável entre panes é off/4/8/12, 8 por padrão, e os perfis com gap definem corners de 11. Respeitar as escolhas de layout e densidade, não substituir estrutura pelo perfil local.

**Propostas de convergência**, a implementar somente em tarefa apropriada: escala de espaçamento 2/4/8/12/16/24/32 inspirada no Carbon, nomear papéis `xs/sm/md/lg` conforme componentes (não há API compartilhada/padrão formal no código), reduzir valores ad hoc 5/7/9 quando não necessários para fit; concentrar tamanhos comuns 14 texto/16 ícone/30–32 alvo; manter dots e badges auxiliares menores intencionalmente; auditoria de controles compactos do rodapé (22 px) e alternativas de teclado; mapear radius por tamanho, não impor um raio único. Estados de hover, pressed, focus, disabled, selected, loading e erro devem ter comportamento explícito; falta de token específico deve ser documentada, não inventar que o API já o fornece.

### Responsividade, foco e acessibilidade

- Sidebar completa/colapsada; projeto ativo e nome acessível mesmo sem label. No mod Kolczyk, a rail é decidida pela largura <160, não por flag. Tabs devem permitir overflow/wrap, tooltips para títulos longos, sem truncar ações prioritárias. Painel pode fechar sem destruir a tarefa, e deve restaurar o alvo por workspace.
- Teclado: navegação por tab/foco, Escape fecha overlay correto, focus visível (token `ring` ou `accent` com forma/linha), ícones sem texto com `accessibility_label` e tooltip. O focus lógico retorna ao pane após diálogo; não roubar foco de agente.
- Metas propostas de QA baseadas em WCAG 2.2: contraste de texto normal ≥4.5:1 e componentes/indicadores relevantes ≥3:1, verificar em Paper e escuros inclusive selecionado/disabled; alvo desktop ≥24 px ou exceção/spacing documentados, preferir 30–32. Não afirmar conformidade WCAG baseada só na paleta; WCAG é referência web adaptada ao desktop nativo. Medir texto/ícones e testar com tecnologia assistiva antes de prometer acessibilidade.
- Erro e bloqueio combinam rótulo/ícone ou indicador com cor; reduzir movimento quando disponível. Preservar cores de programas, ícones de identidade e preferências pessoais. Não ocultar informações críticas no overflow.

## 4. Gate para qualquer alteração visual

Antes de editar, ativar a skill compartilhada `project-design-system`, ler este contrato e o guia versionado. Identificar alvo (default vs mod pessoal), sintomas, estado esperado e alterações mínimas. Se mudar schema/API siga AGENTS/API release. Trabalho exclusivamente documental não precisa compilar nem executar UI.

- [ ] Checkout/ref, versão de app/Core, layout, tema, tamanho/zoom do viewport e baseline registrados; screenshots de antes e depois da mesma superfície quando houver alteração visual.
- [ ] Tokens escolhidos por função, não por hex; estados em tema claro e escuro; contraste e labels/foco. Sem regressão de tamanho de terminal, truncamento ou navegação. Sem hardcode do rodapé, sidebar ou painéis.
- [ ] `herdr-app check <mod folder>` para os mods modificados (verificar que podem chamar executáveis; só check em fixture isolada/autorizada); capturar erros de `status` e testar fluxo real, não inferir da compilação. Reutilizar evidência do mesmo artefato.
- [ ] Render real em bancada descartável. [AGENTS.md](AGENTS.md) descreve `scripts/sandbox up`, `do app.theme --name ...` (ou JSON), `status`, `shot <file>`, interação no display isolado e `down`. Atenção: o script atual chama `cargo build --locked` ao subir; inspecione-o e obtenha o lock de build antes, não assuma que HERDR_APP_BIN evita build. Quando houver candidato compatível já construído, preferir procedimento isolado versionado que o reutilize. Não iniciar janela real com home do usuário nem simular entrada nele.
- [ ] QA visual sintético em no mínimo tema escuro e Paper (se disponível), restaurar tema inicial no sandbox. Revisar chrome inteiro, sidebar e tabs, painel ativo, dialogs, rodapé e foco; testar hover/pressed/disabled/selected, texto longo em largura compacta e viewport amplo, teclado/zoom. Verificar que alteração de aparência não troca contexto de agente. Testar fluxo funcional tocado (e.g. browser por clique real, recuperação sem duplicar agentes), sem confundir screenshot com funcionamento.
- [ ] Se uma build for indispensável, seguir a política de AGENTS: um build pesado por host, lock compartilhado, `nice -n 10`, até dois jobs, preservar 80 GiB, reutilizar cache e evidência. Não reiniciar Core, app ou máquina do usuário, não interromper agentes. Sem deploy/instalação por conta de um screenshot.

### Manifesto de evidência

Use diretório privado descartável `/var/tmp/herdr-design-qa-<id>` (proposta de padrão; modo 0700), separado do home/sessões reais. Imagens com nomes `before-<surface>-<theme>.png`, `after-<surface>-<theme>.png`, `focus-<surface>-<theme>.png`. Preencher um recibo curto (Markdown ou JSON) com branch/SHA, app/Core/candidato, theme/layout/viewport, fixture, passos, comando+exit, screenshots antes/depois e hashes, status/errors, avaliação das diferenças (pass/fail/blocked) e limitações. Se for necessário conservar prova de regressão, versionar somente imagens sintéticas revisadas ou referenciar artefato privado aprovado; não salvar capturas de sessões reais, nomes de alunos, histórico, URLs privadas, chaves, QR ou conteúdo sensível. Não usar prints de outros trabalhos como prova de candidato. Se não há renderer/dispositivo ou build lock livre, marcar visual **não validado**, não gerar mock e fingir render.

## 5. Lacunas identificadas nesta auditoria

- Blood Code, Orca-look e refinamentos de mods são configuração local, não rastreados como defaults pelo Git auditado. Eventual promoção para fonte versionada é próxima tarefa deliberada, com fixtures e preservação de temas pessoais; nada foi instalado por esta auditoria.
- Não há escala única de tipografia/densidade/radius para todos os mods; ainda há variações 11–16 de texto e controles compactos. Revisão futura precisa de inventário/foco e validação acessível por superfície, não substituição cega.
- Não há evidência de captura visual completa de todos os estados/temas/viewport desta revisão de código. A aprovação anterior de Blood Code e do rodapé vale apenas para o perfil real então renderizado. Esta entrega é documentação, sem novo teste funcional ou build.

## 6. Referências oficiais e como aplicar

Versões de sistemas de design citadas como orientação, não dependências a instalar. Consultadas em 25/12/2026. Páginas vivas podem mudar; referenciar versão/commit quando alterar regras.

- [Fluent 2 — Design tokens](https://fluent2.microsoft.design/design-tokens/) e [Color](https://fluent2.microsoft.design/color/): valores separados de aliases neutros, brand e status, compatibilidade por tema.
- [Carbon — Spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview) e [Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines): densidade consistente em área operacional, espaço para hierarquia.
- [Apple HIG — Focus and selection](https://developer.apple.com/design/human-interface-guidelines/focus-and-selection/) e [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility): navegação e foco previsíveis, assistência e labels. Adaptar, não importar estética iOS.
- [Material 3 — Design tokens](https://m3.material.io/foundations/design-tokens/overview): referência para camada semântica; página depende de JavaScript nesta consulta, sem usar detalhes não verificados como regra desktop.
- [W3C WCAG 2.2, Recommendation 2024-12-12](https://www.w3.org/TR/2024/REC-WCAG22-20241212/): contrastes, foco, teclado, target size. Não declarar certificação.
- [Orca — revisão upstream referenciada](https://github.com/stablyai/orca/tree/f3814b48151984d0fdc0750a6cef8a1ffe38a413); referência secundária a comportamento, não cópia de assets ou implementação.
