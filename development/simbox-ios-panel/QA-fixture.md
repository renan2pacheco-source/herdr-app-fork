# QA offline da prévia iOS

Fixture de pixels local sem Simbox/x86sim, captura de dispositivo, polling de frame ou listener de rede. O componente mantém a moldura iPhone e usa `videoFrame` GPUI com buffer RGBA verde sintético 120×180. A área portrait 9:19,5 recebe `contain`, com letterbox preto. Cliques no letterbox são ignorados; cliques na imagem só atualizam a legenda, sem enviar input.

Não lance o mod definindo somente `HERDR_APP_HOME`: isso não prova que o core compartilhado é outro. Use o launcher, que cria home/XDG/runtime únicos, Weston headless `--renderer=gl` com Wayland socket privado e core `hc serve` próprio. A configuração GL segue os harnesses Weston do navegador em `/tmp`. Para somente esta app home descartável, ele semeia `shared.json` com `frame.welcomed: "skipped"`, o mesmo resultado persistido pelo botão Skip/Escape do Welcome oficial. O código de startup só abre Welcome quando essa chave está ausente. O launcher exige PID e socket do processo dono, compara `hc server status --json` ao PID registrado antes/depois de iniciar a janela, e só sinaliza grupos com token, executável, PID/PGID e SID conferidos. Cria workspace privado, abre o mod fixture e fecha o workspace antes do core. Não inicia Simbox/x86sim.

```sh
QA_ROOT=$(./development/simbox-ios-panel/qa-dot.sh start)
./development/simbox-ios-panel/qa-dot.sh status "$QA_ROOT"
./development/simbox-ios-panel/qa-dot.sh shot "$QA_ROOT"
./development/simbox-ios-panel/qa-dot.sh stop "$QA_ROOT"
```

A janela usa diretório app e palette somente dentro da raiz temporária. O workspace abre a aba “green fixture”; `shot` chama `herdr-app shot <raiz>/preview-<timestamp>.png`, somente depois de conferir que socket privado pertence ao PID do app QA. O guard `preview-png-guard.py` exige ≥6% dos pixels da janela em verde, proporção da área verde 120:180 (±12%) e preenchimento ≥92%; captura preta ou parcialmente coberta falha sem fallback para captura do compositor. `stop` fecha o workspace e confirma terminal `finished` antes de encerrar app/core/Weston; mantém logs e capturas para inspeção.

O launcher não foi executado nesta worktree porque este ambiente não permite iniciar processos GUI/Wayland com segurança. O roteiro acima é para execução no Dot. `space.new` segue o harness Weston WebKit: omite `machine`, usa `focus: true`, terminal `/usr/bin/sleep 100` e até 20 tentativas a cada 500 ms, somente quando o erro contém `layout is unavailable`. Outros erros encerram na primeira tentativa e ficam registrados em `workspace.log` com retorno e mensagem originais. O teste stub cobre retry+sucesso e falha definitiva sem retry.

Testes sem UI:

```sh
development/simbox-ios-panel/workspace-ready.test.sh
python3 development/simbox-ios-panel/preview-png-guard.test.py
node development/simbox-ios-panel/preview-fixture.test.mjs
```

A geometria valida encaixe/resize e hit-test; a captura da janela ainda depende da execução Dot descrita. Nada aqui representa stream, frequência de frames, simulador ou performance. O mod permanece em `development/`, fora de defaults e do palette real.
