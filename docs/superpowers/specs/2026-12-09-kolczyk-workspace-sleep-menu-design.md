# Ação de dormir no menu do Kolczyk

## Intenção

Disponibilizar “Dormir workspace” no menu de contexto que o layout pessoal
`orca-look` realmente abre ao clicar com o botão direito em um workspace.
Posicionar a ação logo após “Alterar ícone…” para mantê-la visível no popup de
altura fixa, mesmo quando o menu tem várias opções de worktree.

## Objetivos e limites

- Preservar “Alterar ícone…” e as demais ações personalizadas existentes.
- Salvar o snapshot e encerrar os processos com a mesma semântica de Sleep já
  implementada.
- Não alterar o layout, o menu padrão ou a API do core.

## Abordagens

- **Estender o menu ativo do Kolczyk (escolhida):** incluir a ação e o handler
  no `~/.config/herdr-app/mods/kolczyk/menu.js`, mantendo as personalizações.
- Trocar o menu ativo pelo menu padrão: descartada porque removeria a ação de
  ícone e outras opções do usuário.

## Decisão

O menu do layout é servido por `kolczyk`, não pelo mod padrão `menu`. Adicionar
a ação ao menu personalizado que recebe o clique, usando o snapshot,
continuação de agentes e fechamento confirmável já estabelecidos. Validar o mod
com `herdr-app check` e confirmar o resultado no menu ativo.
