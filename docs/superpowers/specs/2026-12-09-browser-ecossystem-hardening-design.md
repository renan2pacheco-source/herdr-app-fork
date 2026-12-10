# Browser Ecosystem Hardening Design

## Intent
Melhorar estabilidade e fluidez das funcionalidades já existentes de navegador, CLI, RPC e tools de agente no fork local do Herdr, sem adicionar features.

## Goals
- Evitar que waits bloqueiem tabs, snapshot e outras operações read-only.
- Preservar nomes e formatos existentes de CLI/RPC quando possíveis.
- Tornar refs inválidas detectáveis após navegação/re-render.
- Corrigir deduplicação de frames sem desperdiçar atualizações visíveis.
- Alinhar help/docs com o binário instalado.
- Testar concorrência real e métricas do caminho agente → resposta → frame.

## Non-goals
- Migrar engine, suportar Chromium, ou adicionar novos produtos de navegação.
- Mudar o contrato público apenas por conveniência interna.
- Implementar replay automático de ações após timeout.
- Portar integralmente o navegador Electron/Rune para Rust.

## Anti-goals
- Um agente não pode perder controle da aba por fallback de tab ativo implícito.
- Um timeout não pode significar que a ação não ocorreu sem informar isso.
- Um wait não pode congelar o daemon nem o frame do painel.

## Constraints
- Manter WebKitGTK/Rust como engine atual.
- Unix socket same-user para IPC.
- Preserve `ok`, `result`, `error` como resposta base.
- Compatibilidade com scripts instalados depende de formatos existentes.

## Approaches

### A: Loop assíncrono com operações registradas
Recommended. Substituir waits síncronos por estado de operação no daemon, processando pumps/capturas/reads entre ticks. Vantagens: menor risco de head-of-line, preserva API. Tradeoff: alteração concentrada no daemon e nas máquinas de estado.

### B: Thread pool com mutex de engine
Descartar. WebKitGTK deve ser usado no thread/loop principal; threads adicionais criariam corrida e chamadas não thread-safe.

### C: Processo separado por tab
Descartar para o escopo atual. Resolveria isolamento, mas cria novos IPCs, profiles, socket lifecycle e custo alto de migração.

## Selected Design

1. `page.wait` entra em estado pendente no loop principal em vez de usar `dispatch_rpc` síncrono.
2. Reads são drenados enquanto waits aguardam; writes longos têm deadline próprio.
3. `document_generation` identifica invalidação de refs e navegação.
4. Resposta mantém o envelope atual e pode acrescentar campos opcionais de `failure_code`, `tab_id`, `document_generation`, `deadline_ms`.
5. Bridge mod recebe timeout baseado no método/chamada: waits usam deadline do caller; chamadas rápidas mantêm teto baixo.
6. Hash de frame é completo/segmentado seguro o suficiente para não perder frame changes.
7. CLI/help/documentação são gerados do mesmo contrato testado.

## Left to Builder
- Qual estado interno representa waits pendentes.
- Estrutura exata dos campos opcionais adicionais.
- Tamanho final do hash segmentado conforme benchmark.
- Thresholds finais da suíte ponta a ponta depois da correção inicial.
