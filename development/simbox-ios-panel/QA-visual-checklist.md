# Checklist curto: preview sintético no Weston privado

1. Rode verificações sem UI:

   ```sh
   development/simbox-ios-panel/workspace-ready.test.sh
   node development/simbox-ios-panel/preview-fixture.test.mjs
   ```

   Esperado: retry transitório + sucesso, falha definitiva sem retry e 6 testes verdes.

2. Inicie somente a fixture isolada e confirme os PIDs/sockets:

   ```sh
   QA_ROOT=$(./development/simbox-ios-panel/qa-dot.sh start)
   ./development/simbox-ios-panel/qa-dot.sh status "$QA_ROOT"
   ```

   Guarde `QA_ROOT`; confira core, app e Weston com sockets Unix privados. O launcher cria workspace com `space.new` e abre `green fixture`.

3. Gere e inspecione a captura pelo preview de arquivos do Dot:

   ```sh
   ./development/simbox-ios-panel/qa-dot.sh shot "$QA_ROOT" | tee "$QA_ROOT/shot.log"
   PNG=$(tail -n 1 "$QA_ROOT/shot.log")
   file "$PNG"
   ```

   Esperado: PNG RGBA válida, cobertura verde ≥6%, caixa verde na proporção 120:180 ±12%, densidade ≥92%. Isso rejeita o caso de 7.596 pixels verdes com modal Welcome por cima. `shot` usa `herdr-app shot` da janela privada; não usa captura do compositor.

4. Encerre apenas os processos privados:

   ```sh
   ./development/simbox-ios-panel/qa-dot.sh stop "$QA_ROOT"
   ```

   Esperado: workspace fecha, terminal confirma `finished`, grupos de app/core/Weston com identidade verificada encerram.

O launcher headless não injeta clique nem resize. Proporção, resize matemático e rejeição do letterbox são cobertos pelos testes sintéticos do passo 1; a captura comprova o raster estático desobstruído. Nenhum stream ou simulador é usado.
