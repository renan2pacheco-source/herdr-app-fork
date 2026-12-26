# Herdr app

## Política de builds, espaço e retenção (Renan, 25/12/2026)

- Antes de compilar, consulte `~/Projetos_Central/POLITICA-BUILDS.md` e `df -h`. Centralize **novos** artefatos em `~/Projetos_Central/.builds/`; reutilize cache compatível por projeto/toolchain/lockfile, sem uma cópia por agente. Use worktree isolado quando necessário, não clone duplicado; não mova caminhos ativos.
- Uma build pesada por host, protegida pelo lock `~/Projetos_Central/.builds/locks/build.lock`, `nice -n 10` e até dois jobs/workers. Preserve 80 GiB livres; se o build não couber ou o lock estiver ocupado, faça só código/testes focais e informe o coordenador.
- Não reconstrua o mesmo SHA/perfil/lockfile com evidência válida. Preserve o primeiro artefato aprovado, SHA256 e log curto. Uma tentativa de fallback somente após causa concreta; não reinstale toolchains, duplique caches nem faça downgrade em sequência. Se falhar, registre erro e pare a fase.
- Retenha localmente a versão em uso, um rollback verificado e candidato pendente. GitHub privado confirmado é histórico de código: preserve commits únicos/diffs e não envie segredos, chaves ou dados de alunos; nunca enviar ao upstream errado. Não confunda push com deploy. Após integração/validação, peça ao coordenador retirar artefatos intermediários e worktrees limpos sem referências; nada de limpeza geral ou `rm -rf` de fontes, configs, dependências em uso ou Downloads. Não apague histórico/sessões dos agentes ativos.
- Ao finalizar: informe caminho canônico, commit, comando/resultado focal, tamanho e hash do artefato, o que é descartável e o que deve permanecer. Sem backups completos de target/build por padrão.


## Fluxo de entrega do Renan — ler antes de começar

1. **Uma entrega, um responsável.** Registre projeto, ref/checkout real, artefato esperado (APK, binário ou mudança no servidor), teste que libera, destino e como voltar atrás. Só paralelize frentes sem arquivos compartilhados. Um agente integra e publica; quem está ativo não recebe a mesma tarefa outra vez.
2. **Prepare o ambiente antes de delegar.** Confira Git e situação da árvore, pasta gravável, versões do runtime, lockfile/cache, espaço, CLI, destino do simulador e permissões necessárias. Prepare entradas e dependências na cópia isolada; não reinicie somente para trocar de modelo. Se o comando é autorizado, peça a menor permissão de uma vez para o comando exato. Prefira leitura nativa a sequências shell longas. Não mude permissões globais, não desative sandbox, não reutilize credenciais de produção em QA.
3. **Não faça fila de “vou investigar”.** Faça a menor mudança que fecha a entrega. Se uma tentativa falhar, capture o erro exato e tente uma alternativa concreta; se ambas falharem, passe o comando, diretório, diff e bloqueio ao coordenador. Não reenvie a mesma tarefa com a mesma configuração. O coordenador pode executar a etapa pontual autorizada no ambiente certo. Se acesso, quota ou modelo bloquear, use a rota alternativa já autorizada, sem custo adicional nem trabalho duplicado.
4. **Teste o que muda a decisão.** Rode primeiro o teste focal que demonstra o problema e a correção, e depois um smoke pelo ponto que o usuário usa. Aproveite evidência da mesma revisão/configuração/artefato; não repita bateria por troca de agente. Preserve os checks obrigatórios do canal real. Separe fixture, teste isolado, teste pelo fluxo real, artefato construído, instalado e publicado.
5. **Uma build pesada por máquina.** Use um lock compartilhado/coordenado; demais frentes podem preparar código e evidências. Guarde o primeiro APK/binário válido, versão/código, hash e assinatura pública; não reconstrua só para verificar a mesma coisa.
6. **Autorizar, verificar, entregar.** Com publicação/instalação já autorizada e escopo, destino, backup/reversão e checks essenciais conferidos, siga direto; não peça novo aval só para repetir a mesma ação. Envie artefato antes de manifesto, verifique o destino final e confirme o que mudou. Se falta uma funcionalidade, entregue separadamente só o lote independente que passou, sem chamá-lo de versão completa.
7. **Um recibo curto por etapa.** Anote o que mudou, SHA, teste com saída, se instalou/publicou de fato e o próximo passo com erro/comando, se houver. “Agente rodando” não é resultado. Comunique APK aberto, versão publicada, validação de uso real ou bloqueio que exige ação.

### Herdr Desktop — lote local, navegador e retomada

- Compare o comportamento novo com a referência Orca; não leve Electron ou mudanças do upstream para dentro do fork inadvertidamente. Não aguarde aval do upstream para editar o fork autorizado. Não publique release/tag em bucket ou canal do upstream.
- Para instalar, use binário e módulos validados juntos, salve o launcher/configuração anteriores e verifique se o app aberto realmente carregou a build. “Instalado para a próxima abertura” não é “rodando agora”. Não reinicie o PC, Core ou sessões reais durante bancada. Não reative Automações.
- Vídeo só conta entregue quando o clique normal dentro do painel faz conteúdo, relógio e quadros avançarem; RPC sintética é diagnóstico. Retomada só é comprovada com o fluxo de recuperação apropriado, identidade certa e sem duplicata; teste de reserva em memória não prova retomada após reiniciar. Preserve arquivos e sessões do usuário.

The Herdr 2 desktop app (`herdr-app`): a native GPUI client of
[herdr-core](https://github.com/herdrdev/herdr-core). Can (`ogulcancelik`)
maintains it.

If AGENTS.local.md exists, read it too: the maintainer's local rules.

## Local fork — work freely, no upstream approval

This checkout is a personal **local fork** (`renan2pacheco-source/herdr-app-fork`, git remote `github-private`). Every change made here is local fork work, not an upstream contribution waiting for review.

The upstream rules in this file about asking Can (`ogulcancelik`), waiting for his go, opening a PR against `herdrdev/herdr-app`, and "Can approves; merges are squashed" apply to the **upstream repository only**. They do **not** gate edits, commits, branches, or pushes in this fork. Agents working in this checkout may freely modify files, commit, and push to `github-private` without Can's approval. All changes stay local to this fork unless Renan explicitly asks to open an upstream PR or release.

Still required: run the relevant tests before pushing (`just test` for the app/shell/scripts; `cargo test` inside `crates/herdr-browser` for the browser crate), never commit secrets or personal/health data, and never create release tags (`v*`) or upstream PRs without Renan's explicit request.

## Compatibility

Preserve compatibility with released versions and installed user data.
Discuss breaking changes and removal of compatibility code with the maintainer
before changing documented behavior.

The mod API (`gpui-kit.d.ts` and `defaults/herdr.d.ts`) is locked in `api/` and
`api/released/`. After adding to it, run `just api-update` so the new
declarations show up in the PR diff; a breaking change fails the TypeScript
compatibility check and needs Can's OK (`just api-bless`) before landing. Before
tagging a release, run `just api-bless` so shipped additions advance the
`api/released/` compatibility floor (`just pre-release` fails if `api/released/`
is behind `api/`).

## Before you grow the app's core: ask Can

> **Fork note:** this "ask Can and wait for his go" gate is upstream-only. Local work in this fork does not need it — see "Local fork — work freely, no upstream approval" at the top.

The app's core (the model, machine layout documents, commands, and shared mod APIs)
stays small; everything else is mods. Before adding anything to it, answer
these three, then discuss with Can and wait for his go:

1. Does the app itself act on it (it changes what the app does, not only
   how something looks)?
2. Can only the app see it (e.g. a change that happens while no mod is
   watching)?
3. Can mods not do it correctly, even with care?

If all three are no, it belongs in mods (their shared storage, their own
code), even at the price of some repetition. Same for herdr-core: what the
app asks of it goes through Can too.

`herdr-app --skill` prints the window manual in `src/SKILL.md`.
Keep it current when changing agent-facing behavior.

## The guide users' agents read

`defaults/AGENTS.md` is written into every user's `~/.config/herdr-app` on
every start: it's how their agents learn what the app can do. A change to
what users or agents can do (a command, a setting, a layout or mod
feature, a file) updates it in the same commit. `cargo test` checks that it
names every command and settings.json key; the rest is on you. Keep it a
map with rules and short examples: the `.d.ts` files are generated and are
the full API.

## Design e QA visual

Antes de alterar interface, mods, temas ou layouts, leia [DESIGN.md](DESIGN.md) e use a skill compartilhada `project-design-system`. Preserve o layout e estado dos agentes, use tokens dinâmicos e não altere a fonte terminal para ajustar a UI. Valide render real, screenshots sintéticas antes/depois e troca tema escuro/claro em bancada isolada, incluindo foco, telas compactas e ausência de erros; nunca capture dados privados. Respeite o lock único de build da política acima, sem reiniciar app/Core reais. Se faltar evidência visual, declare o bloqueio em vez de afirmar conclusão.

## What ships in the box

`defaults/` is built into the app: mods, `layouts/*.json`, `keys.json`
(Linux, Windows) and `keys.macos.json` (Mac). Shipped layouts and mods are
replaced on start; edited versions are moved to personal copies. Layout
clicks are kept separately. `keys.json` is installed when missing; files matching
an earlier shipped original byte-for-byte are upgraded to the current defaults.
Edited keys files are never replaced. Keep release originals in
`src/keys/shipped/` when changing defaults.

## Platform differences

Gate per OS only where the OS really behaves differently. A one-line
`cfg!(windows)` next to the quirk is fine, with a comment saying why; anything
bigger goes behind one small module per concern rather than `#[cfg]` spread
through shared code. Give the quirk a test on its platform and keep the other
platforms' behavior unchanged (and tested). Windows and macOS changes are
checked on those systems, not only by cross-compiling.

## Building and testing

`just build`, `just test` (what CI runs, on Linux), `just check` (the tests).
`just install` builds and installs the desktop app using the platform installer.
On Windows it updates `%LOCALAPPDATA%\Programs\herdr-app` and the Start menu;
quit and reopen Herdr to use the new build. Windows recipes use PowerShell by default;
`just --shell pwsh --shell-arg -Command <recipe>` uses pwsh.

Never run a bare `target/*/herdr-app` (no arguments) on a machine where you
also use the app without `HERDR_APP_HOME` pointing at a scratch home: it
opens a second window on your real setup. Subcommands and `--help` only
talk.

On Linux, test UI changes in the sandbox: `scripts/sandbox up`, then `do
<command> [json]`, `status`, `shot` (screenshot), `move|click|drag`
(pointer input, window px), `type`, `key <keysym> [Control_L ...]`, `hc
...`, `restart`, `down`. It has its own core, home and a headless display
(Weston + Xwayland) under `/var/tmp/herdr-app-sandbox`, so nothing pops up
on your screen. Never fake input on a real display. Run `scripts/sandbox
down` when done.

## Contributing

> **Fork note:** this upstream PR/approval/release flow applies to `herdrdev/herdr-app`. Pushes to this fork's `github-private` remote do not need Can's approval — see "Local fork — work freely, no upstream approval" at the top. The upstream "no AI co-author lines" convention is for upstream PRs; local fork commits keep the tool-generated co-author trailer.

Work on a branch and open a pull request to `master`. CI must pass and Can
approves; merges are squashed. Commit messages: lowercase conventional
commits, single line, no AI co-author lines. Only Can releases (a `v*` tag, after `just api-bless` and `just pre-release`).

CHANGELOG.md: every release gets a `## [x.y.z] - YYYY-MM-DD` section
(`### New` / `### Fixed`), written at release time from the commits since the
last tag; Herdr shows it as the update notes. One line per change, in user
words (what a person notices, not code), with the issue or PR number and
`thanks @name` for contributors. Leave out internal changes and fixes for bugs
that never shipped.

Add `<!-- spotlight -->` below a version heading to open What's New once
when users update to it (including skipped versions). Use `<!-- spotlight macos -->`
or a space-separated list such as `<!-- spotlight macos linux -->` to open it
only on those platforms: `macos`, `linux`, `windows`. Other platforms keep the
normal corner update note and can still read the full notes manually. Without
platforms, a spotlight applies everywhere. Keep the marker in CHANGELOG.md:
the release uploads the file unchanged to `releases.herdr.dev/app/<v>/changelog.md`,
and `scripts/notes-media.ts check <v>` checks images without rewriting notes.

Put `<!-- only windows -->` on the line immediately after an item to show
that item and its media only on Windows. Put media below the marker. The
marker accepts the same platform list as `spotlight`. This applies both to
What’s New and to the notes under Settings → Updates.

Never stop, signal, or restart someone else's app or core. Use an isolated
app home and core session for testing.
