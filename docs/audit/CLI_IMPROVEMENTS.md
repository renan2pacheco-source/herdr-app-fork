# CLI_IMPROVEMENTS — Onda 1 consolidada (A4)

## Inventário (fatos)
- `herdr-app` (binário principal): `--version|-V|version`, `--help|-h|help`, `--skill`, `check <mod dir>`, `ls`, `commands`, `do <cmd> [json]`, `--home <dir>`, `shot [path]` (debug). Evidência: `src/main.rs` dispatch de args.
- `herdr-browser`: subcomandos ricos (`daemon`, `open`, `goto`, `click`, `type`, `scroll`, `wait`, `snapshot`, `screenshot`, `cookies`, `passwords`, `extensions` etc.). Evidência: `crates/herdr-browser/src/bin/herdr-browser.rs` clap `Cmd`.
- `hc` (core CLI externo): citado por docs/skill; não auditado internamente aqui (fora do repo/binário externo).

## Gaps/achados

### A4-P2-01 | Severidade P2 | Confiança Alta | Status Confirmado
- **Sintoma:** custo de contexto alto para agentes.
- **Causa raiz:** `--skill` tem 17816 bytes e repete muita instrução operacional.
- **Evidência:** baseline medido (`--skill` 17816 bytes); `src/SKILL.md`.
- **Correção mínima:** `--skill --short`/seções por tópico; índice + detalhe sob demanda.
- **Validação:** medir bytes por variante; manter cobertura de comandos.

### A4-P2-02 | Severidade P2 | Confiança Média | Status Confirmado
- **Sintoma:** contrato de saída menos previsível para automação.
- **Causa raiz:** mistura de modos texto/JSON; `commands`/`ls` dependem de janela/estado; erros nem sempre estruturados.
- **Evidência:** `src/main.rs` (saída direta), `src/SKILL.md` descreve uso.
- **Correção mínima:** `--json` uniforme para `ls/commands/do` + códigos de saída documentados.
- **Validação:** golden tests de JSON/exit code.

### A4-P2-03 | Severidade P3 | Confiança Média | Status Inferido
- **Sintoma:** automação de agentes limitada.
- **Causa raiz:** faltam filtros/paginação/campos/timeout explícito/dry-run.
- **Evidência:** ausência aparente no dispatch `src/main.rs` (confirmar antes de implementar).
- **Correção mínima:** `ls --json --fields ...`, `do --dry-run`, `--timeout`.

## Medições
- `--help`: 1098 bytes (medido).
- `--skill`: 17816 bytes (medido).
- NÃO MEDIDO — latência: `hyperfine --warmup 3 './target/release/herdr-app --help >/dev/null'`.

## Handoffs
- A2/A5: CLI browser e riscos RPC/credenciais.
