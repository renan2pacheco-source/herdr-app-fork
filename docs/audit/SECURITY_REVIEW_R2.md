# SECURITY_REVIEW_R2 — revisão manual

## Escopo e método

Revisão estática de execução de mods, capabilities, bridge browser, IPC Unix,
importação de cookies e armazenamento de credenciais. Sem agente externo e sem
testes adversariais em runtime. Severidade considera o pré-requisito de um mod
malicioso já estar instalado/carregado; não há evidência de execução remota.

## Achados

### R2-P1-01 | P1 | Confirmado

- **Pré-condição:** um mod não confiável é instalado/carregado no Herdr.
- **Impacto:** o mod recebe execução de processos e rede irrestritas, leitura do
  home, escrita no app home, clipboard, browser e browser credentials. Pode
  executar código como o usuário, acessar dados locais e exfiltrá-los.
- **Evidência:** `src/mods.rs:1878-1895` concede `ExecuteGrant::Unrestricted`,
  `NetworkGrant::Unrestricted`, roots amplos e `browser_credentials(true)` a
  todas as capabilities padrão; `src/mods.rs:1576-1603` expõe `exec`/`hc`.
  `browser_rpc.rs:11-20,42-55` exige o tier de credenciais, mas o default o
  concede universalmente; `browser_rpc.rs:70-72` encaminha a chamada.
- **Causa:** o gate existe, porém a policy padrão não diferencia confiança ou
  necessidade por mod.
- **Mitigação mínima:** capabilities explícitas por mod, default-deny para
  execução, rede e credenciais; solicitar consentimento para chamadas que leem
  ou alteram credenciais. Fazer migração com matriz dos mods embarcados para
  preservar compatibilidade.
- **Esforço / regressão:** M / médio-alto; não alterado nesta revisão.

### R2-P2-02 | P2 | Confirmado — boundary local

- **Pré-condição:** processo malicioso executando com o mesmo UID do Herdr.
- **Impacto:** pode chamar diretamente o daemon browser por socket e usar os
  métodos disponíveis ao processo, inclusive operações sobre credenciais,
  cookies e extensões. Não há isolamento entre processos do mesmo usuário.
- **Evidência:** `crates/herdr-browser/src/ipc.rs:51-58,85-90` coloca o socket
  no runtime dir e aplica modo `0600`; `ipc.rs:29-49` e
  `herdr-browser.rs:1210-1213,1412-1415` validam peer UID. A validação impede
  outro UID, mas não o próprio usuário.
- **Avaliação:** boundary coerente com daemon local por usuário; não é bypass
  cross-user. Documentar que o socket não protege contra processo/mod do mesmo
  usuário e não tratá-lo como isolamento de capability.

### R2-P2-03 | P2 | Confirmado — importação local de cookies

- **Pré-condição:** caller tem acesso ao browser RPC e fornece um caminho de
  SQLite legível pelo usuário.
- **Impacto:** cookies do arquivo podem ser lidos e injetados no perfil/aba
  indicada; o caminho não está limitado a perfis Firefox descobertos.
- **Evidência:** `herdr-browser.rs:2136-2153` aceita `firefox_db` fornecido no
  RPC e chama `read_firefox_cookies`; `cookies_import.rs:44-75` copia/consulta
  o caminho recebido sem allowlist de diretório. O RPC é same-UID e o acesso
  depende do browser capability (`browser_rpc.rs:42-55`).
- **Mitigação mínima:** restringir a importação a perfis explicitamente
  descobertos/escolhidos pela pessoa, mostrar origem e domínio antes de
  importar, e reduzir a concessão default do RPC. Não alterado nesta revisão.

### R2-P2-04 | P2 | Confirmado — gravação de senha sem o tier de credenciais

- **Pré-condição:** mod/browser caller tem `browser` mas não deveria ter
  `browser_credentials`; há um evento recente de envio de senha na aba.
- **Impacto:** o caller pode salvar no keyring a senha enviada sem passar pelo
  fluxo explícito de confirmação do mod.
- **Evidência:** `browser_rpc.rs:11-20` protege `passwords.list/save`,
  cookies e extensões, mas omite `passwords.save_from_tab`; o gate em
  `browser_rpc.rs:49-55` compara apenas a lista. `page.poll_events` expõe os
  metadados do envio (`herdr-browser.rs:1930-1934`); o daemon valida evento
  recente, URL e origem (`herdr-browser.rs:1948-1976`), mas então lê o valor do
  formulário e salva no Secret Service, sem confirmação própria. O mod embarcado
  só chama essa operação após a ação explícita **Salvar senha**
  (`defaults/mods/herdr-browser/main.js:900-912`).
- **Mitigação mínima:** incluir `passwords.save_from_tab` no tier de credenciais
  e manter a ação explícita do mod. O default atual concede o tier a todos,
  portanto o impacto imediato principal é em policies futuras/isoladas.
- **Esforço / regressão:** P / baixo, se o mod embarcado mantiver a capability;
  não alterado nesta revisão.

## Controles verificados

- `exec` recebe comando e argumentos como vetor (`src/mods.rs:1276-1290,
  1504-1510`), não por concatenação num shell; não encontrei shell injection
  direta nessa ponte. O comando arbitrário continua possível por desenho da
  capability irrestrita.
- O RPC limita método a 128 caracteres e resposta a 8 MiB
  (`browser_rpc.rs:24,36-40,164-170`); servidor limita request a 8 MiB
  (`ipc.rs:5`, `herdr-browser.rs:1088-1105`).
- O path do socket recusa symlink/arquivo regular, usa modo `0600` e valida
  peer UID (`ipc.rs:60-90`).
- A importação Netscape valida campos antes de injeção
  (`cookies_import.rs:121-130`); a origem do arquivo SQLite ainda não é
  restringida.

## Limites

- Não executei payload malicioso nem inspeção de keyring real.
- Não auditei dependências, scripts de instalação de mods nem o restante do
  fluxo de extensões em páginas.
- Não foi feita mudança de segurança; mitigação exige decisão de compatibilidade.
