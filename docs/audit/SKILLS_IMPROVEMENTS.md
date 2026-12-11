# SKILLS_IMPROVEMENTS / MODS — Onda 1 consolidada (A5)

## Fatos confirmados
- `src/mods.rs:1874-1912` — `capabilities()`/`capabilities_at`: `read_roots=[home,(wsl)]`, `write_roots=[app]`, `ExecuteGrant::Unrestricted`, `NetworkGrant::Unrestricted`, clipboard/storage habilitados.
- `src/mods.rs:1577-1603` — host module expõe `exec` e `hc` (executam comando real; em check loga warning).
- `src/mods.rs:1253-1325` — `exec` tem timeout default/cap, captura stdout/stderr, trunca saída (`EXEC_OUTPUT`), mas sem sandbox de comando.
- `crates/herdr-shell/src/engine/quickjs/standard/browser_rpc.rs:42-74` — `__herdrBrowserRpc` gated por `may_use_browser()` e métodos de credenciais por `may_use_browser_credentials()`.
- Mods padrão em `defaults/mods/*` com `mod.json`/`main.js`; API em `api/` com lock.

## Matriz capability / risco / mitigação

| API/capability | Risco | Mitigação mínima | Compat default |
|---|---|---|---|
| `ExecuteGrant::Unrestricted` + `exec`/`hc` | mod bugado/malicioso executa comandos arbitrários no user | allowlist por mod (`herdr-browser`, `hc`, git read-only) + confirmação para comandos não allowlisted | médio (revisar mods) |
| `NetworkGrant::Unrestricted` | exfiltração/rede inesperada | allowlist de hosts por mod; bloquear por default | médio |
| read root = home | leitura ampla de arquivos | reduzir para dirs necessários + root de projeto solicitado | médio/alto impacto |
| write root = app | mod pode sobrescrever estado/config | separar `state` vs `config` write roots | baixo/médio |
| browser credentials RPC | acesso a senhas/cookies/import | manter gate + prompt/auditoria por chamada | compatível |
| watchFolder/readTextFile | carga/IO | quotas/debounce/limite de watchers | compatível |

## Achados
### A5-P1-01 | Severidade P1 | Confiança Alta | Status Confirmado
- **Sintoma:** superfície de execução/rede excessiva para mods.
- **Causa raiz:** policy default concede exec+network irrestritos.
- **Evidência:** `src/mods.rs:1874-1912,1577-1603`.
- **Correção mínima:** capabilities declarativas por `mod.json`, default deny, allowlist incremental para mods embarcados.
- **Esforço:** M. **Risco:** médio (quebrar mod). **Validação:** matriz de compat para `defaults/mods`.

### A5-P2-02 | Severidade P2 | Confiança Alta | Status Confirmado
- **Sintoma:** custo de contexto alto (skills/docs/mods).
- **Causa raiz:** docs grandes (`--skill` 17816B) e carregamento pouco progressivo.
- **Evidência:** baseline + `src/SKILL.md`, `defaults/AGENTS.md`.
- **Correção mínima:** índice metadata-first + carregar detalhe sob demanda.

### A5-P2-03 | Severidade P2 | Confiança Média | Status Inferido
- **Sintoma:** difícil auditar o que mods fizeram.
- **Causa raiz:** sem trilha estruturada por mod para exec/rede/fs.
- **Correção mínima:** log estruturado por mod (comando/domínio/path) e flag debug.

## Limites
- NÃO MEDIDO: tempo de init/reload dos mods em runtime.
- Não confundir mod Herdr com skill do Command Code.
