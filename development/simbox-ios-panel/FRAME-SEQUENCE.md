# Sequência limitada de screenshots: proposta, não integração

## Contrato encontrado na cópia local

- x86sim 0.13.0 documenta no README o viewer com vídeo ao vivo no browser. O código Simbox nessa cópia descreve `native serve` como viewer H.264/JPEG e encaminha `serve start/status/stop/link` ao CLI do x86sim. Não foi encontrado callback, API Rust/GPUI ou transporte suportado para entregar frames ao painel; `serve` não é usado aqui porque é o serviço de viewer e envolve listener.
- Há uma interface suportada de imagem pontual: `simbox native screenshot NAME --out FILE.png [--scale 1..8] [--timeout SEC] [--json]`. Em `src/simbox/cli/native.py`, a ajuda define captura PNG com validação RFC 2083; `src/simbox/native/client.py::screenshot` chama x86sim por argv, valida o arquivo e o publica atomicamente. Não existe contrato dessa CLI para stream nem cancelamento cooperativo do comando em voo.
- Input discreto é outra operação CLI; isso não compõe uma sessão interativa de painel e não é exercitado por esta prova.

## Prova pequena que pode vir depois

Se Renan autorizar usar uma instância de QA já inicializada e explicitamente owned, avaliar sequência de **screenshots pontuais**, não live stream: 10 s, escala 2, intervalo mínimo 500 ms (máximo nominal 2 Hz), no máximo 20 imagens, timeout de 2 s por chamada. Uma única chamada em voo; ticks perdidos são descartados; parar bloqueia novos comandos e descarta o resultado atrasado. Em pane oculta, não iniciar chamadas. Se a chamada em voo não encerrar pelo timeout, interromper a prova e investigar propriedade/descendentes antes de qualquer retry.

O limite de 2 Hz/10 s é teto experimental conservador, não desempenho medido nem promessa de FPS. Um PNG é uma captura isolada; repetir o comando pode ter latência/jitter e não equivale a transporte contínuo. Sem Chromium, sem listener e sem alteração do palette/defaults. Uso standalone do Renan permanece independente.

## Ensaio não intrusivo: gate antes de executar

**Conclusão:** a leitura de PNGs pontuais é possível sem boot/stop ou alteração do device, mas não há garantia upstream de cancelamento cooperativo do screenshot em voo. Ainda não é seguro declarar o gate de stop fechado. O ensaio só deve usar um device já `running` dentro de um `SIMBOX_HOME` de QA privado e previamente identificado; não selecionar o piloto nem inferir ownership pelo nome.

1. Identificar sem mutação, com os caminhos QA explicitamente isolados:

   ```sh
   SIMBOX=/caminho/venv/bin/simbox
   X86SIM=/caminho/x86sim-0.13.0.AppImage
   SIMBOX_HOME=/tmp/ios-frame-qa/data \
   XDG_DATA_HOME=/tmp/ios-frame-qa/xdg-data \
   XDG_CONFIG_HOME=/tmp/ios-frame-qa/xdg-config \
   XDG_CACHE_HOME=/tmp/ios-frame-qa/xdg-cache \
   SIMBOX_X86SIM_BIN="$X86SIM" "$SIMBOX" native devices --json
   ```

   Selecionar por `id` + `path` após conferir `name`, `model` e `state == running`; exigir que a configuração e o `path` pertençam ao home temporário esperado. Se não houver device já inicializado ali, encerrar: não criar, bootar, conectar ou consultar outro home.

2. Fazer a varredura em rodadas independentes, cada uma com 10 s e até `ceil(10 × Hz)` chamadas: 0,5 Hz (5), 1 Hz (10) e 2 Hz (20). A rodada de 4 Hz (40) só seria considerada depois de 2 Hz passar todos os limites. Um comando por vez, escala 2, timeout 2 s, saída PNG sob diretório temporário privado e remoção após validar dimensões/hash; nenhum PNG fica no repo. Não recuperar ticks atrasados. Isso é carga de leitura sobre o processo do simulador e registra pixels da tela; usar somente home QA com conteúdo sintético conhecido.

   Para cada tick, com nome copiado do único item aprovado na listagem:

   ```sh
   "$SIMBOX" native screenshot "$DEVICE_NAME" \
     --out "$OUT_DIR/frame-$INDEX.png" --scale 2 --timeout 2 --json
   ```

3. Medir por chamada: latência monotônica (p50/p95; p95 com menos de 20 amostras é apenas descritivo), taxa solicitada/entregue e timeouts; CPU do grupo de processos do comando (tempo usuário+sistema dividido por wall time); stop desde pedido até confirmar que o grupo filho próprio saiu. Registrar baseline de 10 s sem screenshot no mesmo device. O runner precisa abrir cada CLI em sessão/grupo próprio, guardar PID/PGID/start time e sinalizar apenas esse grupo. O `subprocess.run(timeout=...)` visto em `models.py::_run_x86sim` não documenta término de descendentes: se houver timeout ou grupo remanescente, abortar e não repetir; não usar `killall`, nome de processo ou stop de device.

4. Critérios para descartar polling como caminho de preview: p95 de captura maior que o intervalo pedido; menos de 90% da frequência entregue; timeout/falha de stop/órfão; CPU média incremental acima de 5% de um core contra baseline; ou atraso p95 acima de 250 ms. Reprovar também se resultados oscilarem muito entre rodadas ou exigirem guardar PNGs. Esses são limites de triagem propostos, não medições existentes. Mesmo passando, a sequência só prova screenshots lentos, não live view, input, foco, resize ou latência interativa.

`native benchmark` não é substituto deste gate: a implementação local inclui amostras de screenshot e depois consulta `fps` por alguns segundos, e não representa o orçamento do painel em idle.

Se o timeout não encerrar com segurança o grupo possuído, menor mudança upstream sem hack: adicionar um comando oficial `native screenshot-series` de duração/amostras limitadas que serializa capturas PNG, recebe cancelamento cooperativo, publica progresso/erros por JSON e garante encerramento dos próprios filhos. Sem listener, sem chamar boot/stop e sem alterar o device. Para qualquer preview interativo, isso ainda seria insuficiente: upstream precisaria oferecer uma API documentada de frame + cancelamento, e input separado.

## Decisão: diagnóstico PNG vs. frames/eventos

**PNG 2 Hz:** adequado somente para amostragem curta de tela. São até 20 invocações CLI em 10 s a 2 Hz, cada uma com inicialização do comando, captura/compressão PNG, escrita/validação do arquivo e leitura/decodificação no consumidor. O custo de CPU e a latência p95 precisam ser medidos no host; o benchmark local de três screenshots em 0,28 s não fornece CPU nem garantia sustentada. A cadência é comandada pelo polling e pode atrasar ou perder ticks; não é evidência de FPS real nem de input responsivo.

**Frames/eventos nativos:** o material local documenta o viewer `serve` H.264/JPEG para browser e comandos discretos como screenshot/tap/type. Não documenta API embutível de frames/eventos, callback de GPU, transporte GPUI ou cancelamento de consumidor. Portanto não dá para estimar custo ou alegar que uma interface dessas já exista ou seja suportada. O ganho potencial seria retirar invocações/arquivos PNG por quadro; o decoder, cópias de buffers e cadência do motor ainda teriam custo a medir.

**Gate obrigatório para qualquer integração futura:** contrato upstream precisa definir identidade da instância/sessão, ownership do worker, formato e dimensões dos frames, frequência máxima, fila limitada a 1 com descarte do frame antigo, pausa quando oculto, eventos de input e cancelamento idempotente. Ao cancelar: rejeitar callbacks posteriores, aguardar confirmação/join até deadline e verificar que o worker terminou; nunca encerrar o device ou processos por nome. Se a integração usar CLI filho, só pode sinalizar um grupo criado e validado pela própria instância, e precisa demonstrar que o wrapper e todos os filhos do comando saem sem tocar no processo persistente do simulador. Falha de identidade, timeout, descendente remanescente ou callback após stop reprova o gate.

**Decisão desta rodada:** não há segundo device QA, o piloto pode estar em uso e o contrato de cancelamento necessário não existe na documentação local. Não executar screenshots reais nem adicionar um teste sintético de timeout: um mock poderia verificar um timer, mas não provaria o cancelamento do x86sim nem a separação entre worker e simulador. Manter somente a fixture de backpressure/stop já existente. O próximo passo técnico, se houver QA isolado, é abrir uma proposta upstream para contrato oficial de captura/cancelamento; até lá, PNG 2 Hz fica diagnóstico manual e não alimenta o painel.

`screenshot-sequence-fixture.mjs` + `.test.mjs` testam apenas a política local com capturador fake: backpressure, limite de duração/quantidade, pausa em oculto, stop e descarte de resultado atrasado. Não chamam x86sim, não abrem device e não provam taxa ou carga real. O painel permanece oculto e sem polling.

```sh
node development/simbox-ios-panel/screenshot-sequence-fixture.test.mjs
```
