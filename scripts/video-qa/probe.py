"""Measure playback and changing video pixels in an isolated Herdr X11 panel."""
import hashlib
import json
import os
import re
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import ImageGrab

assert Path.cwd() == Path("/tmp/qa") and os.environ["HC_SESSION"] == "test-video-qa"
assert [name for _, name in socket.if_nameindex()] == ["lo"]
assert not Path("/tmp/qa/runtime/herdr-browser.sock").exists()
movie = Path("test.mp4").read_bytes()
page = b"""<!doctype html><title>VideoQA</title><style>
body{margin:0;background:#262626}button{display:block;background:#12ed83;
height:64px;width:480px;border:0;border-radius:0;padding:0;color:black}
video {display:block;width:480px;height:270px;background:black}
</style><button id="start">Play</button><video id="clip" preload="metadata" muted playsinline src="test.mp4"></video>
<script>
let frames=0, trusted=false, result="waiting";
const v=document.getElementById('clip');
function step(){frames++;v.requestVideoFrameCallback(step)}
if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(step);
document.getElementById('start').onclick=e=>{
 trusted=e.isTrusted;
 v.play().then(()=>result="playing",err=>result=String(err));
};
window.state=()=>({trusted,result,frames,clock:v.currentTime,paused:v.paused,
ready:v.readyState,network:v.networkState,width:v.videoWidth,height:v.videoHeight,
duration:v.duration,src:v.currentSrc,codec:v.canPlayType('video/mp4; codecs="avc1.42E01E"'),
quality:v.getVideoPlaybackQuality?.().totalVideoFrames,error:v.error?.message||v.error?.code||null})
</script>"""


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/", "/test.mp4"):
            return self.send_error(404)
        body = movie if self.path == "/test.mp4" else page
        size = len(body)
        requested = self.headers.get("Range")
        status = 200
        if requested:
            match = re.fullmatch(r"bytes=(\d+)-(\d*)", requested)
            if not match:
                return self.send_error(416)
            start = int(match[1])
            end = min(int(match[2] or size - 1), size - 1)
            if start > end:
                return self.send_error(416)
            body = body[start:end + 1]
            status = 206
        self.send_response(status)
        if requested:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Type", "video/mp4" if self.path == "/test.mp4" else "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            if self.command != "HEAD":
                self.wfile.write(body)
            print(self.path, requested, status, "bytes", len(body) if self.command == "GET" else 0)
        except (BrokenPipeError, ConnectionResetError):
            print("client disconnected", self.path, requested)

    do_HEAD = do_GET


def run(*args):
    result = subprocess.run(args, timeout=10, text=True, stdout=subprocess.PIPE)
    if result.returncode:
        print("command failed", args[0:3], result.stdout)
        result.check_returncode()
    return result.stdout


def display():
    return ImageGrab.grab(xdisplay=os.environ["DISPLAY"]).convert("RGB")


def find_button(img):
    pixels = img.tobytes()
    for shade in (bytes([18, 237, 131]), bytes([17, 237, 131]), bytes([18, 237, 130])):
        offset = pixels.find(shade * 100)
        if offset >= 0:
            return offset // 3 % img.width, offset // 3 // img.width
    return None


def sample(tab_id, anchor, out, phase, i, start):
    time.sleep(max(0, start + i - time.monotonic()))
    reply = json.loads(run("herdr-browser", "eval", "--tab", tab_id, "JSON.stringify(state())"))
    s = json.loads(reply["value"])
    s["elapsed"] = round(time.monotonic() - start, 3)
    s["phase"] = phase
    if anchor:
        x, y = anchor
        area = display().crop((x + 20, y + 84, x + 455, y + 310))
        s["colors"] = len(area.getcolors(area.width * area.height))
        s["pixels"] = hashlib.sha256(area.tobytes()).hexdigest()
    out.write(json.dumps(s) + "\n")
    out.flush()
    print(phase, i, "clock", round(s["clock"], 3), "frames", s["frames"],
          "quality", s.get("quality"), "trusted", s["trusted"], "result", s["result"],
          "colors", s.get("colors"), "error", s["error"])
    return s


with ThreadingHTTPServer(("127.0.0.1", 8765), Handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    app = subprocess.Popen(["herdr-app"], stdout=open("window.log", "w"), stderr=subprocess.STDOUT)
    for _ in range(100):
        if Path("app/herdr-app.sock").is_socket() and subprocess.run(["herdr-app", "status"], timeout=6).returncode == 0:
            break
        assert app.poll() is None
        time.sleep(.2)
    run("herdr-app", "do", "space.new", "--name", "QA", "--folder", "/tmp/qa/home",
        "--argv", '["/bin/sleep","90"]')
    time.sleep(1)
    assert not Path("runtime/herdr-browser.sock").exists()
    run("herdr-app", "do", "tab.new", "--mod", "herdr-browser-startup",
        "--props", '{"url":"http://127.0.0.1:8765/"}')
    for _ in range(60):
        if Path("runtime/herdr-browser.sock").is_socket():
            tabs = json.loads(run("herdr-browser", "tabs"))
            if len(tabs) == 1 and tabs[0]["title"] == "VideoQA":
                break
        time.sleep(.25)
    else:
        raise RuntimeError("cold open failed")
    tab = tabs[0]
    assert tab["profile_id"].startswith("ws-")
    print("cold", tab["title"], tab["profile_id"], "mode", os.environ.get("HERDR_BROWSER_QA_VIDEO"))
    time.sleep(1)
    anchor = find_button(display())
    print("panel anchor", anchor)

    assert anchor, "No play button in the Herdr panel"
    x, y = anchor
    # Xvfb has no window manager to give focus to the Desktop window.
    window = run("xdotool", "search", "--onlyvisible", "--pid", str(app.pid)).splitlines()[-1]
    print("app window", window, run("xdotool", "getwindowname", window))
    run("xdotool", "windowfocus", "--sync", window)
    time.sleep(.3)
    run("xdotool", "mousemove", "--sync", str(x + 80), str(y + 30))
    time.sleep(.3)
    pointer = run("xdotool", "getmouselocation", "--shell")
    print("pointer", pointer)
    target = re.search(r"WINDOW=(\d+)", pointer)[1]
    print(run("xprop","-id",target,"_NET_WM_PID","WM_CLASS"))
    run("xdotool", "mousedown", "1", "sleep", "0.12", "mouseup", "1")
    time.sleep(.4)
    state = json.loads(run("herdr-browser", "eval", "--tab", tab["id"], "JSON.stringify(state())"))
    clicked = json.loads(state["value"])["trusted"]
    phase = "panel" if clicked else "rpc"
    if not clicked:
        run("herdr-browser", "mouse", "click", "80", "30", "--tab", tab["id"])
    start = time.monotonic()
    with open("samples.jsonl", "w") as out:
        samples = [sample(tab["id"], anchor, out, phase, i, start) for i in range(6)]
    status = json.loads(run("herdr-app", "status"))
    Path("status.json").write_text(json.dumps(status))
    run("herdr-app", "do", "app.quit")
    assert not status["errors"]
    first, last = samples[0], samples[-1]
    assert last["trusted"] and last["result"] == "playing" and not last["paused"]
    assert last["ready"] >= 2 and (last["width"], last["height"]) == (480, 270)
    assert all(not s["error"] for s in samples)
    assert last["clock"] - first["clock"] > 4 and last["quality"] > first["quality"]
    assert len({s["pixels"] for s in samples if s["colors"] > 100}) >= 5
    print("VIDEO PASS", phase)
    assert clicked, "RPC playback passed but the panel click did not reach the player"
