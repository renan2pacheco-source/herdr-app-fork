# Validação focal: captura Pixbuf durante rolagem

Fonte: commit `061f474e6de145b8bc26341e07a9cc824a469c98` do espelho parity. O binário `herdr-browser-bench` é instrumentado e foi excluído; este patch altera apenas a conversão RGBA/RGB Pixbuf para BGRA em `engine/webkit.rs`.

## Depois do build aprovado

Use o binário compilado desta cópia, sem chamar `herdr-app` nem o daemon instalado. Um runtime curto evita o limite de caminho de socket Unix; o state home separado mantém perfil e log isolados:

```bash
export XDG_RUNTIME_DIR="$HOME/Downloads/hbr"
export XDG_STATE_HOME="$HOME/Downloads/hbs"
mkdir -p "$XDG_RUNTIME_DIR" "$XDG_STATE_HOME"
chmod 700 "$XDG_RUNTIME_DIR" "$XDG_STATE_HOME"
```

Crie o perfil e uma página local alta (marcadores facilitam perceber saltos/linhas trocadas), depois abra com o binário construído nesta cópia:

```bash
mkdir -p "$XDG_STATE_HOME/herdr-browser"
cat > "$XDG_STATE_HOME/scroll.html" <<'HTML'
<meta charset="utf-8"><style>body{margin:0;font:32px sans-serif}section{height:900px;padding:32px}section:nth-child(odd){background:#fee}section:nth-child(even){background:#def}</style>
<section>TOPO A</section><section>MEIO B</section><section>FUNDO C</section>
HTML
./target/debug/herdr-browser profile create --id pixbuf-scroll --name "Pixbuf scroll test"
./target/debug/herdr-browser open "file://$XDG_STATE_HOME/scroll.html" --profile pixbuf-scroll --wait
./target/debug/herdr-browser open "file://$XDG_STATE_HOME/scroll.html" --profile pixbuf-scroll --wait
./target/debug/herdr-browser tabs
```

Use uma aba recém-aberta para CLI e a outra para IPC; substitua `CLI_TAB` e `IPC_TAB` pelos ids de `tabs`:

```bash
./target/debug/herdr-browser scroll 200 300 0 500 --tab CLI_TAB
./target/debug/herdr-browser eval 'window.scrollY' --tab CLI_TAB
python3 - <<'PY'
import json, os, socket
s = socket.socket(socket.AF_UNIX)
s.connect(os.path.join(os.environ["XDG_RUNTIME_DIR"], "herdr-browser.sock"))
reader = s.makefile("rb")
for req in [
    {"id": 7, "method": "page.scroll", "params": {"tab_id": "IPC_TAB", "x": 200, "y": 300, "dx": 0, "dy": 500}},
    {"id": 8, "method": "page.eval", "params": {"tab_id": "IPC_TAB", "expression": "window.scrollY"}},
]:
    s.sendall((json.dumps(req) + "\n").encode())
    print(reader.readline().decode().rstrip())
PY
```

Confirme `ok: true`, valores equivalentes de `window.scrollY`, marcadores e capturas sem linhas trocadas. Repita roladas curtas e contínuas; registre FPS/tempo de captura pelo fluxo normal do app. Este roteiro não usa nem instala o helper benchmark.
