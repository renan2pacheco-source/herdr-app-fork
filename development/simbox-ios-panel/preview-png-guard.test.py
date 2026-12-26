#!/usr/bin/env python3
import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

GUARD = Path(__file__).with_name("preview-png-guard.py")


def png(path: Path, width: int, height: int, pixels: bytearray) -> None:
    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body) & 0xFFFFFFFF)

    rows = b"".join(b"\0" + pixels[y * width * 4:(y + 1) * width * 4] for y in range(height))
    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def main() -> None:
    width, height = 500, 400
    with tempfile.TemporaryDirectory(prefix="herdr-preview-png-test-") as temp:
        path = Path(temp) / "capture.png"
        pixels = bytearray(width * height * 4)
        for y in range(100, 280):
            for x in range(190, 310):
                i = (y * width + x) * 4
                pixels[i:i + 4] = b"\0\xff\0\xff"
        png(path, width, height, pixels)
        passed = subprocess.run([sys.executable, str(GUARD), str(path)], capture_output=True, text=True)
        assert passed.returncode == 0, passed.stderr

        # A modal leaves a narrow green edge; visible-pixel count alone used to pass it.
        for y in range(100, 280):
            for x in range(190, 290):
                i = (y * width + x) * 4
                pixels[i:i + 4] = b"\0\0\0\xff"
        png(path, width, height, pixels)
        blocked = subprocess.run([sys.executable, str(GUARD), str(path)], capture_output=True, text=True)
        assert blocked.returncode == 1, (blocked.returncode, blocked.stdout, blocked.stderr)
        assert "parcialmente obstruída" in blocked.stderr
    print("preview PNG guard: captura limpa passa; obstruída falha")


if __name__ == "__main__":
    main()
