# Simbox local

Helper opcional fora do app. Requer Python 3 e Simbox instalado separadamente; não instala nem incorpora Simbox, x86sim, SDK, runtime, Xcode ou toolchains.

```sh
python3 scripts/herdr-simbox.py --binary /caminho/para/simbox diagnose
python3 scripts/herdr-simbox.py --binary /caminho/para/simbox list
python3 scripts/herdr-simbox.py --binary /caminho/para/simbox connect <id-ou-nome>
python3 scripts/herdr-simbox.py --binary /caminho/para/simbox start --confirm
python3 scripts/herdr-simbox.py --binary /caminho/para/simbox stop <id-ou-nome> --confirm
```

O piloto confirmou Simbox 0.1.1, runtime x86sim 0.13.0 e contrato `native devices --json` (array com `name`, `id`, `state`, `home`, `responsive`, `path`), além de `native create NAME --model MODEL --json`, `native boot NAME --json` e `native stop NAME --json`. Em x86sim, `home` é booleano de estado; `path` identifica o storage do device. As chamadas usam argv, timeout e erros legíveis. Não usamos `shell=True`, sinais ou busca por nome de processo.

Por padrão, o helper isola estado em `~/.local/share/herdr-simbox`, com diretórios `SIMBOX_HOME` e XDG próprios. Não herda os caminhos do piloto. `connect` só seleciona e valida ID/nome via listagem; CLI não expõe attach/stream documentado, então não alega conexão visual. `start --confirm` valida o JSON antes do create, grava uma reserva UUID atomically antes de mutar, confere o JSON de create e reconcilia com devices. `stop --confirm` exige registro local e confere ID/nome/model/path atuais; não compara `home`, que muda durante o uso. Um lock `flock` serializa start/stop concorrentes. Erros/timeout após create mantêm reserva recuperável; falhas de boot mantêm ID/path para stop confirmado.

**Dependência operacional:** o home isolado precisa conseguir localizar o runtime instalado. Neste ambiente, `list` com home novo retornou `x86sim binary not found`; não consultei estado do piloto nem executei start/stop. Configurar `SIMBOX_X86SIM_BIN` com caminho autorizado para a instalação separada antes de usar lifecycle. O diagnóstico apenas chama `--version`. A versão x86sim não é exposta pela CLI de versão; 0.13.0 é evidência do piloto, não uma validação independente aqui.

### Contrato x86sim para uma futura superfície GPUI

Leitura local do código/README do x86sim: contrato sem Chromium e sem socket é o CLI invocado por argv via Simbox: `native screenshot DEVICE --out FILE.png --scale N --json`, `native tap DEVICE --x X --y Y`, `native type DEVICE TEXT` e `native swipe DEVICE --coords X1 Y1 X2 Y2`. Screenshot produz PNG validado, não vídeo; input são operações discretas. Isso permite um worker Rust/GPUI com imagem PNG carregada no buffer GPUI e input mapeado à resolução do device, sem `localhost`. Não encontrei API Rust embutível/estável no código local.

`native serve` fornece viewer H.264/JPEG para browser e tem listener local; não serve como contrato GPUI aqui porque exige transporte de rede e o usuário proibiu expor localhost. Não executar nem adaptar esse viewer.

### Origem dos frames do viewer local

Evidência em arquivos locais: README do x86sim descreve uma aba de browser com vídeo, áudio, toque e teclado; `src/simbox/cli/native.py` define `native serve` como viewer H.264/JPEG, default `127.0.0.1:7380`, com ações `status/start/stop/link`; `src/simbox/native/client.py::serve` apenas monta argv e chama o binário x86sim. `--control` é aceito pelo wrapper em `serve link`, e a documentação diz que o viewer de browser pode controlar devices. Nenhum desses arquivos define payload/frame callback, socket privado, ABI C/Rust, ou contrato de attach para um cliente GPUI. A árvore instalada local contém README/CLI auxiliares, mas não a implementação do viewer/protocolo. O README disponível é de x86sim 0.13.2, enquanto o piloto informado usa 0.13.0; isso reforça que não se deve inferir protocolo interno.

Conclusão: interface documentada para imagem ao vivo + clique em GPUI sem Chromium não foi encontrada. Não abrir listener próprio, nem conectar ao loopback existente por engenharia reversa. O único caminho suportado sem transporte de rede é CLI pontual: screenshot gera PNG; `tap/type/swipe` enviam ações discretas. Repetir screenshot seria captura por subprocesso, não vídeo, e não preserva taxa real.

Teste de renderização proposto, sem x86sim e sem painel selecionável: injetar 3 PNGs sintéticos de cores/quadros conhecidos numa fixture GPUI; validar último-frame vence (sem fila crescente), proporção/escala, coords normalizadas→pixels, foco do componente e nenhum trabalho quando oculto. Esse teste cobre renderização e coordenação do buffer, não valida origem, taxa, input real nem recursos do simulator. Captura real só deve entrar após o fornecedor documentar API de frames + input, ou aceitar explicitamente o custo/limite do CLI PNG.

Limite inicial recomendado para prova GPUI: `--scale 2`, no máximo 2 capturas/s em idle visível e teto 5/s em uso; uma chamada in-flight, descartar ticks acumulados, pausar quando pane oculta, sem polling em device parado. `MULTI_PLATFORM_NATIVE_SPEED.md` registra 3 PNGs Retina 1206×2622 em 0,28 s (≈10,7 captures/s naquele host); isso é latência pontual, não medição de CPU/GPU/RAM nem garantia sustentada. Cinco Hz é teto conservador a validar, não benchmark aprovado. Não há stream neste recorte.

Painel, captura, redimensionamento e input ficam para fase seguinte: exigem contrato documentado de stream/captura, que não foi presumido.

O painel opcional `herdr-ios-sim` aparece no command palette, sem ocupar layout nem substituir `herdr-sim` (Android). Informe os caminhos locais do helper Python, binário Simbox e AppImage x86sim; a API `exec` limpa o ambiente e o helper recebe explicitamente `--binary` e `--x86sim-bin`. Lista e seleção por ID só rodam nos botões Atualizar lista/Selecionar. `python3` precisa estar disponível no PATH do processo do Herdr. Os caminhos ficam no shared state do Herdr. Não há botão de janela externa até existir contrato confiável para essa ação.

Testes isolados, com CLI falsa e diretório temporário:

```sh
python3 -m unittest scripts/test_herdr_simbox.py
```

## Painel iOS em desenvolvimento

O componente está em `development/simbox-ios-panel/`, fora de `defaults/` e sem entrada no palette distribuído. Ele não é instalado pelo app. O layout acompanha o painel Android (cabeçalho de 40 px, padding 12 px, viewport centralizada e proporção 9:19,5), mas implementa apenas estado configurado/ausente, consulta manual e seleção por ID. A tela preta é um placeholder explicitamente identificado; não há controle de lifecycle, input, resize, foco, stream ou botão genérico.

Para ativar somente numa instância isolada, com Herdr já disponível na máquina:

```sh
export HERDR_APP_HOME="/tmp/herdr-ios-panel-qa"
mkdir -p "$HERDR_APP_HOME/mods/herdr-ios-sim"
cp development/simbox-ios-panel/{main.js,mod.json} "$HERDR_APP_HOME/mods/herdr-ios-sim/"
cat > "$HERDR_APP_HOME/herdr-ios-sim.json" <<'JSON'
{
  "helper": "/caminho/checkout/scripts/herdr-simbox.py",
  "binary": "/caminho/venv/bin/simbox",
  "x86sim": "/caminho/x86sim.AppImage",
  "home": "/tmp/herdr-ios-simbox-data"
}
JSON
```

A instância de QA precisa iniciar com `HERDR_APP_HOME` apontando para essa pasta; o painel aparece no palette dessa instância. `herdr.exec` usa argv e limpa o ambiente, por isso os três executáveis/caminhos são fornecidos explicitamente. Não copie o mod para `~/.config/herdr-app` real. A tela de preview, listagem e seleção não faz boot nem stop.

### Fixture isolada da prévia

`development/simbox-ios-panel/preview-fixture.mjs` e `.test.mjs` exercitam um modelo sem GPUI, x86sim, PNG, subprocesso ou transporte. Três buffers RGBA fictícios 120×260 verificam substituição pelo frame mais recente (sem fila), encaixe `contain` sem distorção, ponteiro convertido para pixels somente dentro da imagem/viewport e pausa em oculto com retomada explícita. A geometria usa viewport centralizada e proporção portrait 9:19,5 do painel; cabeçalho e padding seguem o irmão Android (40 px / 12 px).

```sh
node development/simbox-ios-panel/preview-fixture.test.mjs
```

São testes determinísticos de estado/geometria, não teste visual GPUI nem desenho de raster na UI. A tela GPUI permanece placeholder. Teste de pixels no componente exige API de imagem local suportada pelo mod GPUI; não presumir stream nem captura real. Fixture continua fora de `defaults/` e do palette distribuído.

## Gates antes de distribuir ou integrar

1. **Ownership/lifecycle para UI:** helper agora serializa start/stop, grava ownership atomicamente e reconcilia erros de create; 14 provas stub cobrem essas falhas. Antes de expor botões, rodar 100 ciclos em home de QA, incluindo kill entre cada estado, recuperar cada device owned e comprovar zero órfãos. Attach ainda depende de contrato suportado; `connect` segue seleção read-only.
2. **Imagem e interação:** stream real com frame válido; input mapeado à resolução; resize sem distorção; foco do painel e teclado recuperáveis. Testar toque/cancelamento, alternância de foco e resize em portrait/landscape, com leitura de latência p95.
3. **Android:** executar smoke de discovery, connect, vídeo, rotação, toque/teclado e reconexão Android antes/depois; zero falhas novas e sem mudança no layout/mod Android.
4. **Performance:** comparar Herdr+painel com x86sim standalone em perfil `fast`, mesmo host, resolução, carga e um único simulador. Em três execuções de 10 min por cenário, medir CPU/GPU médio e p95, RAM pico, FPS médio/p95 e input p95. Aceite: idle CPU médio até +1 ponto percentual de um core e GPU busy médio até +2 pontos percentuais sobre standalone; RAM extra ≤100 MiB. Uso: FPS médio ≥90% do standalone; input p95 ≤ standalone +16 ms. Sob carga: FPS médio ≥85% e input p95 ≤ standalone +32 ms. Sem crash, crescimento contínuo de RAM ou polling ativo em idle.
5. **Validação:** completar unitários/estáticos, `herdr-app check` e QA visual em instância isolada; anexar tabelas e logs sintéticos antes de mover qualquer arquivo a `defaults/`.

Nesta rodada nenhum simulador foi iniciado/parado/instalado, nenhum processo Herdr reiniciado e nenhum teste de carga rodado. A validação aqui fica limitada aos testes mock/estáticos; a referência standalone e os gates acima permanecem pendentes.
