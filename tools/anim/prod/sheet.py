#!/usr/bin/env python3
"""Contact sheet of a clip for the eye read: frames in a grid, numbered, optionally with the kept stance as the first cell.
  sheet.py OUT.png CLIP_DIR [--kept-stance PNG] [--cols 6] [--zoom 2] [--crop X0,Y0,X1,Y1]
           [--stand front|left|back --face cool-eyes|sockets|none [--light-edge]]
--stand reads gate (j) on every frame (gates.stand: loose pieces, ground on the edge, holes in the head, the face) and leaves with exit code 1 when one fails;
the sheet is written either way, so the failing frame can be looked at."""
import argparse, glob, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gates


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("out"); ap.add_argument("clip")
    ap.add_argument("--kept-stance", default=""); ap.add_argument("--cols", type=int, default=6); ap.add_argument("--zoom", type=int, default=2)
    ap.add_argument("--crop", default="20,12,108,124"); ap.add_argument("--bg", default="70,96,58")
    ap.add_argument("--stand", default="", choices=["", "front", "left", "back"]); ap.add_argument("--face", default="", choices=["", "cool-eyes", "sockets", "none"])
    ap.add_argument("--light-edge", action="store_true", dest="light_edge")
    a = ap.parse_args(argv)
    if bool(a.stand) != bool(a.face):
        ap.error("--stand and --face go together")
    x0, y0, x1, y1 = [int(v) for v in a.crop.split(",")]
    files = sorted(glob.glob(str(Path(a.clip) / "f[0-9]*.png"))) or sorted(glob.glob(str(Path(a.clip) / "*.png")))
    cells = ([("kept", a.kept_stance)] if a.kept_stance else []) + [(str(i), f) for i, f in enumerate(files)]
    if a.stand and not files:
        print("gate (j) stand: FAIL no frames in", a.clip)
        return 1
    w, h = (x1 - x0) * a.zoom, (y1 - y0) * a.zoom
    rows = -(-len(cells) // a.cols)
    sheet = Image.new("RGBA", (w * a.cols, h * rows), tuple(int(v) for v in a.bg.split(",")) + (255,))
    d = ImageDraw.Draw(sheet)
    for k, (label, f) in enumerate(cells):
        arr = gates.load(f)[y0:y1, x0:x1]
        cx, cy = (k % a.cols) * w, (k // a.cols) * h
        sheet.alpha_composite(Image.fromarray(gates.scale(arr, a.zoom)), (cx, cy))
        d.text((cx + 3, cy + 2), label, fill=(255, 255, 255, 255))
        d.line([(cx, cy), (cx, cy + h)], fill=(0, 0, 0, 255))
    sheet.convert("RGB").save(a.out)
    print(a.out, sheet.size)
    if not a.stand:
        return 0
    failed = 0
    for i, f in enumerate(files):
        m, bad = gates.stand(gates.load(f), a.stand, a.face, a.light_edge)
        failed += bool(bad)
        print(f"gate (j) stand, frame {i}: {'FAIL ' + ', '.join(bad) if bad else 'PASS'} {m}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
