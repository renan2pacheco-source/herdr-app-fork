#!/usr/bin/env python3
"""Reject a blank or occluded offline green-frame capture."""
import struct
import sys
import zlib
from pathlib import Path


def inspect(path: Path) -> tuple[int, int, int, tuple[int, int], float, float]:
    data = path.read_bytes()
    if len(data) > 64 * 1024 * 1024 or data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG or exceeds 64 MiB")
    pos, compressed = 8, bytearray()
    width = height = depth = color = 0
    while pos + 12 <= len(data):
        size = struct.unpack_from(">I", data, pos)[0]
        kind = data[pos + 4:pos + 8]
        end = pos + 12 + size
        if end > len(data):
            raise ValueError("truncated PNG chunk")
        body = data[pos + 8:pos + 8 + size]
        crc = struct.unpack_from(">I", data, pos + 8 + size)[0]
        if zlib.crc32(kind + body) & 0xFFFFFFFF != crc:
            raise ValueError("PNG CRC mismatch")
        if kind == b"IHDR":
            width, height, depth, color = struct.unpack_from(">IIBB", body)
            if len(body) != 13 or body[12] != 0:
                raise ValueError("expected non-interlaced PNG")
        elif kind == b"IDAT":
            compressed.extend(body)
        elif kind == b"IEND":
            break
        pos = end
    if not width or not height or depth != 8 or color != 6:
        raise ValueError("expected PNG RGBA8")
    raw = zlib.decompress(compressed)
    stride = width * 4
    if len(raw) != height * (stride + 1):
        raise ValueError("invalid PNG scanline size")

    prior = bytearray(stride)
    offset = green = min_x = min_y = 0
    max_x = max_y = -1
    for y in range(height):
        filt = raw[offset]
        offset += 1
        row = bytearray(raw[offset:offset + stride])
        offset += stride
        for i in range(stride):
            a = row[i - 4] if i >= 4 else 0
            b = prior[i]
            c = prior[i - 4] if i >= 4 else 0
            if filt == 1:
                row[i] = (row[i] + a) & 255
            elif filt == 2:
                row[i] = (row[i] + b) & 255
            elif filt == 3:
                row[i] = (row[i] + (a + b) // 2) & 255
            elif filt == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                predictor = a if pa <= pb and pa <= pc else b if pb <= pc else c
                row[i] = (row[i] + predictor) & 255
            elif filt != 0:
                raise ValueError(f"invalid PNG filter {filt}")
        for x in range(width):
            i = x * 4
            if row[i] < 48 and row[i + 1] > 180 and row[i + 2] < 48 and row[i + 3] > 200:
                green += 1
                if max_x < 0:
                    min_x = max_x = x
                    min_y = max_y = y
                else:
                    min_x, max_x = min(min_x, x), max(max_x, x)
                    min_y, max_y = min(min_y, y), max(max_y, y)
        prior = row

    if not green:
        return width, height, green, (0, 0), 0.0, 0.0
    box_width, box_height = max_x - min_x + 1, max_y - min_y + 1
    aspect = box_width / box_height
    density = green / (box_width * box_height)
    return width, height, green, (box_width, box_height), aspect, density


def main() -> int:
    try:
        width, height, green, box, aspect, density = inspect(Path(sys.argv[1]))
    except (IndexError, OSError, ValueError, zlib.error, struct.error) as error:
        print(f"preview PNG inválida: {error}", file=sys.stderr)
        return 2
    fraction = green / (width * height)
    aspect_error = abs(aspect - (120 / 180)) / (120 / 180)
    print(f"PNG {width}x{height}: green={green} ({fraction:.1%}), box={box[0]}x{box[1]}, aspect={aspect:.3f}, density={density:.1%}")
    if fraction < 0.06 or aspect_error > 0.12 or density < 0.92:
        print("captura insuficiente: fixture ausente ou parcialmente obstruída", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
