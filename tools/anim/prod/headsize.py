#!/usr/bin/env python3
"""Gate (i) head size on packed sheets: every cell's hair against the figure's own packed idle of the same view (gates.head_size_packed).
Run: python3 -I tools/anim/prod/headsize.py --idle human_idle_left.png --hair '#722c17,#8e3618,...' SHEET...   (square cells in one row; exit 1 when a sheet fails or cannot be judged)"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import gates  # noqa: E402


def cells(path):
    a = np.array(Image.open(path).convert("RGBA"))   # gates.load takes one square frame, this is a whole row
    h = a.shape[0]
    if a.shape[1] % h:
        sys.exit(f"{path}: {a.shape[1]} x {h} is not a row of square cells")
    return [a[:, x:x + h] for x in range(0, a.shape[1], h)]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("sheets", nargs="+")
    ap.add_argument("--idle", required=True, help="the packed idle sheet of the same figure and view")
    ap.add_argument("--hair", required=True, help="the hair ramp's steps, #rrggbb,#rrggbb,...")
    ap.add_argument("--crouch", help="the packed sheet of the same crouched move in another view: the height (gate c) of a move that never stands is read against it, not the stance")
    a = ap.parse_args(argv)
    hair = {tuple(bytes.fromhex(h.strip().lstrip("#"))) for h in a.hair.split(",")}
    idle, bad = cells(a.idle), 0
    low = cells(a.crouch) if a.crouch else None
    for s in a.sheets:
        ratios, med, verdict = gates.head_size_packed(cells(s), idle, hair)
        bad += verdict != "PASS"
        print(Path(s).name, "head", med, verdict, ratios)
        if low:
            mine, theirs, vc = gates.crouch_height(cells(s), low)
            bad += vc != "PASS"
            print(Path(s).name, f"against the crouch {Path(a.crouch).name}, not the stance: gate c height {mine:g} against {theirs:g} {vc} (the head stays read against her own view's idle: a crouch does not change its size)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
