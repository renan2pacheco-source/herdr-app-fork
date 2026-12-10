# Sleep e retomada de workspaces

## Objetivo

Reduzir recursos encerrando os processos de um workspace ao colocá-lo para dormir e permitir retomada explícita depois, sem perder a lista de abas, panes, nomes, diretório, máquina e cor salvos.

## Abordagens

- **Aprimorar o fluxo existente (escolhida):** manter snapshot e fechamento atuais, restaurando todos os panes suportados ao acordar. Menor mudança e mantém os dados atuais.
- Refazer o mecanismo de snapshots: mais controle, porém maior risco e custo, sem necessidade para corrigir a perda atual de panes.

## Requisitos

- Dormir usa `space.sleep` do app: encerra os processos (`terminal.kill`) **sem** fechar o workspace — espaço, abas, panes, nomes e ordem permanecem na lista, com o estado `sleeping` no documento compartilhado. Acordar usa `space.wake`: reinicia cada pane de terminal no seu cwd salvo, repondo só o endereço do terminal (ids preservados), e retoma Claude, Codex, OpenCode, Cursor Agent, Command Code e Mistral Vibe com seus comandos CLI de continuação. Panes de mod ficam intactas.
- Falha de kill não marca o espaço como dormindo: o estado fica `stopping` com o progresso por terminal e a próxima tentativa (`space.sleep` de novo) continua dele, sem repetir kills já confirmados.
- Se o acordar falhar no meio, o estado volta a `sleeping` com as panes já restauradas marcadas; a próxima tentativa só reinicia as que faltam.
- Sidebar e menu contextual devem produzir o mesmo snapshot e comportamento.
- Não alterar a API do core nem adicionar dependências.

## Limites

- Não há garantia de retomar comandos arbitrários ou estado interno de processos; a retomada de agentes depende dos comandos CLI já conhecidos. Programas sem mapeamento voltam como shell no cwd salvo.
- O cwd é restaurado para panes de terminal. A API atual não expõe cwd para panes de mod nem oferece um comando de split de mod com cwd; esse estado não é restaurado.
- Como `run()` é assíncrono e não retorna resultado do comando, uma solicitação sem estado publicado mantém o marcador de progresso para evitar duplicatas. Se o comando falhar definitivamente, o snapshot fica disponível para descarte manual; diferenciar falha de publicação lenta exige uma API de confirmação futura.
- Não redesenhar o navegador nesta mudança; seu plano é independente.
