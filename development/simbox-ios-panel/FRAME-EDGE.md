# Contrato local da borda Rust/GPUI

`frame-edge/` é crate de desenvolvimento, fora do workspace raiz, defaults e palette. Define somente o contrato que um adaptador futuro poderia implementar após o x86sim documentar uma API suportada. Não implementa transporte, subprocesso, decoder, input, painel ou controle de lifecycle.

Integração Herdr concreta: a fronteira de renderização existente aceita RGBA via mod `videoFrame(width, height, rgba)`; o shell valida dimensões até 4096 e até 8 MiB. O modelo Rust Android também já representa frame decodificado como dimensões + RGBA e consome o frame mais recente. iOS não reutiliza sessão/protocolo Android. A futura ponte fica entre uma implementação autorizada de `FrameSource` e o consumidor GPUI, com `DeviceIdentity` exata (ID + home + path).

Contrato de stop: `cancel()` idempotente interrompe só o worker de captura; `join(timeout)` precisa confirmar saída e liberação de recursos. Timeout não equivale a stop bem sucedido: manter sessão sob ownership e reportar falha. Sucesso garante que nenhum frame apareça depois. A interface nunca para/boota o simulador.

Não há fake em teste: sem implementação real/documentada, um fake só provaria a semântica do próprio mock. O crate pode ser compilado isoladamente:

```sh
cargo check --manifest-path development/simbox-ios-panel/frame-edge/Cargo.toml
```

O painel continua oculto. Não executar `simbox`, x86sim, o viewer ou capturas para validar este contrato.
