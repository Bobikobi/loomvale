#!/usr/bin/env python3
"""A difference hash of each picture: reads paths on stdin (one a line), prints `<path>\t<16 hex>` for the ones it could read.

The picture is laid on mid grey (a transparent sprite and a plain one hash alike), shrunk to 9x8 grey, and each of the 8 rows
gives 8 bits: is a pixel brighter than its right neighbour. Used by `pnpm art:drafts tag` to find near-duplicate takes; the
hash is written into the index so a second run needs no picture.
"""
import sys

from PIL import Image

for line in sys.stdin:
    path = line.rstrip("\n")
    if not path:
        continue
    try:
        with Image.open(path) as im:
            rgba = im.convert("RGBA")
            flat = Image.new("RGBA", rgba.size, (128, 128, 128, 255))
            flat.alpha_composite(rgba)
            grey = flat.convert("L").resize((9, 8), Image.BOX)
            px = list(grey.getdata())
    except Exception:
        continue
    bits = 0
    for y in range(8):
        for x in range(8):
            bits = (bits << 1) | (1 if px[y * 9 + x] > px[y * 9 + x + 1] else 0)
    print(f"{path}\t{bits:016x}")
