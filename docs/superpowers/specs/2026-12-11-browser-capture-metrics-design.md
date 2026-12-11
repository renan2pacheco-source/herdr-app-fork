# Métricas de captura do browser — design

- **Intenção:** tornar observável o custo real de captura WebKitGTK e a leitura/apresentação GPUI no sandbox, para medir C1–C4 sem contaminar o comportamento normal.
- **Abordagem:** habilitar temporização de estágios apenas com `HERDR_BROWSER_CAPTURE_METRICS=1`; expor snapshot/reset acumulado via RPC e CLI `herdr-browser metrics`. Reusar `HERDR_APP_BENCH` para contadores/tempos GPUI existentes.
- **Alternativas:** logar métricas sempre (descartado: custo e ruído em produção); manter só benchmark standalone (descartado: não mede daemon/mod/GPUI).
- **Metas:** estágios daemon legíveis e coletáveis por janela; sem variável de ambiente, captura e contrato atuais permanecem iguais; teste repetível no sandbox isolado.
- **Não metas:** telemetria externa, UI visível, alteração do pipeline de captura, nem alegar latência de apresentação GPU quando só houver tempo CPU/GPUI.
- **Limite de evidência:** `HERDR_APP_BENCH` conta materialização, `shmSurface` e tempo de frame CPU; não mede conclusão do GPU/compositor. Relatórios devem rotular essa diferença.
