# Reprodução de MP4 no painel do Herdr em bancada X11

O modo experimental do helper reproduziu o arquivo após o clique via RPC. O teste completo de entrada permanece vermelho. O clique X11 na janela do Herdr, antes do RPC, não acionou o botão. O recebimento de um evento confiável pelo DOM depois do RPC não prova o caminho do ponteiro pelo GPUI.

| Caso | currentTime (s) | totalVideoFrames | Imagens distintas em seis coletas |
| --- | --- | --- | --- |
| Controle offscreen do handoff, modo 0 | 0 a 0 | 0 a 0 | 1 |
| Host GTK do handoff, modo 1 | 0,017 a 5,018 | 1 a 121 | 6 |
| Modo 1 nesta retomada, clique RPC | 0,031 a 5,037 | 1 a 121 | 6 |

As três bancadas usam os mesmos arquivos, conferidos com SHA-256. Desktop 1e4d216, módulo herdr-browser-startup, Core de teste, helper de QA 3588c07d e MP4 H.264 de 14 s a 24 fps, 480×270, sem áudio. O arquivo é servido apenas em loopback dentro da rede isolada. Sem troca do helper da instalação.

A janela do app abriu a frio. O servidor entregou 788085 bytes. O player indicou readyState 4, sem erro. O campo quality em [seis amostras](webkit-video.jsonl) mede getVideoPlaybackQuality().totalVideoFrames. O campo frames conta requestVideoFrameCallback e ficou em zero. A prova independente de movimento são os hashes SHA-256 da região interna do vídeo na tela virtual do Desktop, excluídos o botão e o ponteiro. Esses dados não medem FPS físico nem garantem que todos os quadros foram apresentados.

## Comparação com Orca

Na referência local 41a7e52f, src/renderer/src/components/browser-pane/host-guest/lifecycle/browser-page-webview.ts, linhas 52–80, o Orca anexa o webview Electron persistente ao painel. O backend separado em src/main/browser/backends/offscreen-page-window-lifecycle.ts, linhas 248–271, cria BrowserWindow oculta e usa o compositor para captura. No Herdr, o WebKitGTK roda no helper e o painel lê uma superfície compartilhada. O controle GTK normal carregou o mesmo arquivo que a OffscreenWindow não solicitou. O helper de QA 18fc08e usa uma janela GTK sem área visível ou de entrada e captura via snapshot apenas no modo experimental X11. O código [WebKitWebViewBase.cpp](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/API/gtk/WebKitWebViewBase.cpp#L1921-L1933) distingue a janela de nível superior na hierarquia GTK. A comparação A/B local fundamenta o resultado.

## Teste e condição de instalação

Executar scripts/video-qa/run.sh com a pasta do candidato extraído, MP4, diretório novo, helper de QA, modo 1 e cópia de hc. O script usa Xvfb privado, Bwrap e perfis descartáveis. Falha se a mídia não avançar ou se precisar do clique RPC. A execução registrada passou a verificação de vídeo e falhou apenas na última asserção sobre o clique X11. A causa do clique ausente continua em aberto.

Manter o helper ativo. Ainda faltam o clique pelo painel sem RPC auxiliar, validação no backend gráfico de destino e a retomada do Desktop em outra frente. A flag de QA não constitui habilitação para uso normal. Sem nova build do Desktop ou publicação neste teste.
