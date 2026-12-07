#!/usr/bin/env python3
"""Import Ghostty themes and Rex Rune palettes as personal Herdr themes."""
import argparse
import json
import os
import re
import urllib.request
from pathlib import Path

CATALOG = "https://raw.githubusercontent.com/shuv1337/rex-rune/HEAD/src/chrome_theme/catalog.rs"
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
DEFAULT = ["#000000", "#cc0000", "#00cc00", "#cccc00", "#0000cc", "#cc00cc", "#00cccc", "#cccccc",
           "#555555", "#ff5555", "#55ff55", "#ffff55", "#5555ff", "#ff55ff", "#55ffff", "#ffffff"]


def slug(value):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", value.lower())).strip("-")


def write(theme_dir, name, data, dry, tally):
    path = theme_dir / (slug(name) + ".json")
    if path.exists():
        tally["collision"] += 1
        return False
    if not dry:
        theme_dir.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    tally["written"] += 1
    return True


def ghostty(path):
    values, ansi = {}, DEFAULT[:]
    for line in path.read_text(errors="replace").splitlines():
        match = re.match(r"\s*([-\w]+)\s*=\s*(.*?)\s*$", line)
        if not match:
            continue
        key, value = match.groups()
        if key == "palette":
            entry = re.match(r"(\d+)\s*=\s*(#[0-9a-fA-F]{6})", value)
            if entry and int(entry[1]) < 16:
                ansi[int(entry[1])] = entry[2].lower()
        elif key in ("background", "foreground", "cursor-color", "selection-background") and HEX.fullmatch(value):
            values[key] = value.lower()
    if not HEX.fullmatch(values.get("background", "")) or not HEX.fullmatch(values.get("foreground", "")):
        return None
    return {
        "background": values["background"],
        "foreground": values["foreground"],
        "selection": values.get("selection-background", values["foreground"]),
        "cursor": values.get("cursor-color", values["foreground"]),
        "ansi": ansi,
    }


def preset_rows(text):
    for start in (m.start() for m in re.finditer(r"preset!\(", text)):
        depth, quoted, escaped = 1, False, False
        index = start + len("preset!(")
        begin = index
        while index < len(text) and depth:
            char = text[index]
            if quoted:
                if escaped:
                    escaped = False
                elif char == "\\":
                    escaped = True
                elif char == '"':
                    quoted = False
            elif char == '"':
                quoted = True
            elif char == "(":
                depth += 1
            elif char == ")":
                depth -= 1
            index += 1
        if depth == 0:
            yield text[begin:index - 1]


def array_tokens(text):
    """One preset row's bracketed arrays, with None/Some(0x..)/0x.. kept as slots."""
    arrays = []
    for match in re.finditer(r"\[([^\[\]]*)\]", text):
        slots = []
        for token in match.group(1).split(","):
            token = token.strip()
            if not token or token == "None":
                slots.append(None)
                continue
            found = re.search(r"0x([0-9a-fA-F]{6})", token)
            slots.append("#%06x" % int(found[1], 16) if found else None)
        arrays.append(slots)
    return arrays


def rex_theme(row):
    strings = re.findall(r'"([^"]*)"', row)
    if len(strings) < 3:
        return None, None
    name = strings[2]
    arrays = array_tokens(row)
    if len(arrays) < 5:
        return None, None
    surf, ink, detail, terminal, ansi = (arrays + [[], [], [], [], []])[:5]
    at = lambda values, index: values[index] if len(values) > index and values[index] else None
    ground = at(surf, 0) or "#0c1119"
    sidebar = at(surf, 1) or ground
    popover = at(surf, 2) or ground
    fg = at(terminal, 0) or at(ink, 0) or "#e6ebf2"
    cursor = at(terminal, 1) or fg
    selection = at(terminal, 3) or at(ink, 8) or sidebar
    palette = DEFAULT[:]
    if len(ansi) == 16 and all(ansi):
        palette = ansi
    colors = {
        "canvas": ground,
        "chrome": sidebar,
        "surface": ground,
        "popover": popover,
        "raised": at(detail, 2) or popover,
        "hover": at(detail, 2) or popover,
        "selected": selection,
        "border": at(detail, 0) or at(detail, 1) or sidebar,
        "input": at(detail, 1) or at(detail, 0) or sidebar,
        "foreground": fg,
        "muted": at(ink, 1) or "#94a3b8",
        "dim": at(ink, 1) or "#64748b",
        "accent": at(ink, 2) or "#60a5fa",
        "accent_foreground": at(ink, 7) or ground,
        "solid": at(ink, 2) or "#60a5fa",
        "solid_foreground": at(ink, 7) or ground,
        "selection": selection,
        "working": at(ink, 4) or "#34d399",
        "blocked": at(ink, 6) or "#f87171",
        "done": at(ink, 4) or "#34d399",
        "idle": at(ink, 1) or "#94a3b8",
        "unknown": at(ink, 1) or "#94a3b8",
        "terminal_cursor": cursor,
    }
    return name, {
        "background": ground,
        "foreground": fg,
        "selection": selection,
        "cursor": cursor,
        "ansi": palette,
        "colors": colors,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--home", default=os.environ.get("HERDR_APP_HOME", "/home/renan/.config/herdr-app"))
    parser.add_argument("--themes-dir")
    parser.add_argument("--ghostty", default="/usr/share/ghostty/themes")
    parser.add_argument("--catalog", default=CATALOG)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    dest = Path(args.themes_dir) if args.themes_dir else Path(args.home) / "themes"
    tally = {"ghostty": 0, "rex": 0, "collision": 0, "unreadable": 0, "written": 0}
    files = sorted(p for p in Path(args.ghostty).iterdir() if p.is_file()) if Path(args.ghostty).is_dir() else []
    if args.limit is not None:
        files = files[:args.limit]
    for path in files:
        data = ghostty(path)
        if data is None:
            tally["unreadable"] += 1
            continue
        if write(dest, path.name, data, args.dry_run, tally):
            tally["ghostty"] += 1
    try:
        text = (urllib.request.urlopen(args.catalog).read().decode()
                if args.catalog.startswith(("http://", "https://"))
                else Path(args.catalog).read_text())
    except Exception as error:
        parser.error(f"cannot read catalog: {error}")
    for row in preset_rows(text):
        name, data = rex_theme(row)
        if not name or not data:
            continue
        if write(dest, "rex-" + name, data, args.dry_run, tally):
            tally["rex"] += 1
    print("Ghostty: {ghostty}; Rex: {rex}; collisions: {collision}; unreadable: {unreadable}; written: {written}".format(**tally))


if __name__ == "__main__":
    main()
