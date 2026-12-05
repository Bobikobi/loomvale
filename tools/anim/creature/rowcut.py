#!/usr/bin/env python3
"""A creature's drawn row of figures -> its kit frames, for a clip that leaves the ground or rears up (public #1118).

  rowcut.py KIND GRID VIEW VERB OUT [--flip]     (run from the repo root)

KIND is hare or roe, VIEW left, front or back, VERB run or alert; GRID is one row of figures on flat grey. OUT gets KIND_VERB_VIEW_fNN.png
(128x128 kit frames) and numbers.json. rc.py stands every figure on the ground row and sizes it against the idle; a bound has frames in
the air and a rearing animal grows taller than its idle, so this cutter differs from it in two things and draws no pixel either way:
  - one scale for the whole row. run: the square root of the shipped walk's median opaque area over the row's. alert: halfway (geometric)
    between "as tall as the standing animal" and "as big as it", read off the row's first figure, which repeats the idle pose;
  - place. run: the figure's middle of mass on the walk's; the row's common ground line (the 75th percentile of the figures' bottoms) is
    the ground row, and a figure drawn above it keeps its height above it. alert: every figure on the idle's ground row; from the side the
    rear edge of the lowest rows on the idle's, from the front and back the middle of the lowest rows on the idle's.
Colours are taken to the nearest colour (CIELAB) of the kind's walk and idle sheets, all views."""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "tools/anim/creature"))
sys.path.insert(0, str(ROOT / "tools/anim/prod"))
from rc import label, sheet_frames  # noqa: E402
import packclips as pc  # noqa: E402

K = ROOT / "content/kit/core/creatures"
FRAME = 128
FLOOR_ROWS = 6  # the lowest rows of a figure: its haunch and feet


def colours_of(kind):
    cols = set()
    for f in sorted(list(K.glob(f"{kind}_walk_*.png")) + list(K.glob(f"{kind}_idle_*.png"))):
        a = np.array(Image.open(f).convert("RGBA"))
        cols |= {tuple(int(v) for v in p) for p in a[a[..., 3] > 0][:, :3]}
    return np.array(sorted(cols), np.uint8)


def figures(grid, flip=False):
    """The figures of a row, left to right: RGBA crops with the grey around and between the legs cleared."""
    im = np.array(Image.open(grid).convert("RGB")).astype(int)
    if flip:
        im = im[:, ::-1]
    bg = np.median(np.concatenate([im[:4].reshape(-1, 3), im[-4:].reshape(-1, 3)]), axis=0)
    fg = np.abs(im - bg).max(2) > 30
    lab, _ = label(~fg)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    alpha = ~np.isin(lab, list(border))
    # a grey pocket enclosed by a figure (between the legs) stays clear
    hole, holes = label(alpha & ~fg)
    for j in range(1, holes + 1):
        if (hole == j).sum() > 60:
            alpha[hole == j] = False
    lab, k = label(alpha)
    size = np.bincount(lab.ravel(), minlength=k + 1)
    size[0] = 0
    big = sorted((c for c in range(1, k + 1) if size[c] >= 0.35 * size.max()), key=lambda c: np.nonzero(lab == c)[1].mean())
    out = []
    for c in big:
        m = lab == c
        ys, xs = np.nonzero(m)
        box = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
        px = np.dstack([im[box].astype(np.uint8), (m[box] * 255).astype(np.uint8)])
        out.append({"px": px, "bottom": int(ys.max()), "h": int(ys.max() - ys.min() + 1), "area": int(m.sum())})
    return out


def scale_down(figure, s, colours):
    a = figure["px"].astype(float)
    al = a[..., 3:] / 255
    w, h = max(1, round(a.shape[1] * s)), max(1, round(a.shape[0] * s))
    box = lambda c: np.array(Image.fromarray(c.astype(np.float32)).resize((w, h), Image.BOX))
    # premultiplied box filter, so the grey does not bleed into the edge colours
    cover = box(al[..., 0])
    rgb = np.dstack([box((a[..., i:i + 1] * al)[..., 0]) / np.maximum(cover, 1e-6) for i in range(3)])
    m = cover > 0.5
    out = np.zeros((h, w, 4), np.uint8)
    px = pc.lab(np.clip(rgb[m], 0, 255).astype(np.uint8))
    out[m, :3] = colours[((px[:, None] - pc.lab(colours)[None]) ** 2).sum(-1).argmin(1)]
    out[m, 3] = 255
    return out


def bounds(m):
    ys, xs = np.nonzero(m)
    return int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())


def floor_xs(m):
    bottom = bounds(m)[3]
    return np.nonzero(m[max(0, bottom - FLOOR_ROWS + 1):bottom + 1])[1]


def place_x(m, view, verb, idle, walk):
    if verb == "run":
        return int(round(float(np.mean([np.nonzero(w)[1].mean() for w in walk])) - np.nonzero(m)[1].mean()))
    mine, theirs = floor_xs(m), floor_xs(idle)
    if view == "left":
        return int(theirs.max() - mine.max())
    return int(round((theirs.min() + theirs.max()) / 2 - (mine.min() + mine.max()) / 2))


def cut(kind, grid, view, verb, out, flip=False):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    colours = colours_of(kind)
    figs = figures(grid, flip)
    idle = sheet_frames(K / f"{kind}_idle_{view}.png")[0][..., 3] > 0
    walk = [f[..., 3] > 0 for f in sheet_frames(K / f"{kind}_walk_{view}.png")]
    _, _, top, floor = bounds(idle)
    if verb == "alert":
        tall = (floor - top + 1) / figs[0]["h"]
        s = tall * float((idle.sum() / (figs[0]["area"] * tall ** 2)) ** 0.25)
    else:
        s = float(np.sqrt(np.median([w.sum() for w in walk]) / np.median([f["area"] for f in figs])))
    ground = float(np.percentile([f["bottom"] for f in figs], 75))
    numbers = {"scale": s, "frames": []}
    for n, f in enumerate(figs):
        a = scale_down(f, s, colours)
        m = a[..., 3] > 0
        lift = max(0, round((ground - f["bottom"]) * s)) if verb == "run" else 0
        ys, xs = np.nonzero(m)
        c = np.zeros((FRAME, FRAME, 4), np.uint8)
        c[ys + floor - lift - bounds(m)[3], xs + place_x(m, view, verb, idle, walk)] = a[ys, xs]
        lab, k = label(c[..., 3] > 0)
        if k > 1:  # specks the downscale left beside the figure
            size = np.bincount(lab.ravel(), minlength=k + 1)
            for j in range(1, k + 1):
                if j != int(np.argmax(size[1:])) + 1 and size[j] <= 4:
                    c[lab == j] = 0
        Image.fromarray(c, "RGBA").save(out / f"{kind}_{verb}_{view}_f{n:02d}.png")
        x0, x1, y0, y1 = bounds(c[..., 3] > 0)
        numbers["frames"].append({"w": x1 - x0 + 1, "h": y1 - y0 + 1, "area": int((c[..., 3] > 0).sum()), "lift": lift, "pieces": int(label(c[..., 3] > 0)[1])})
    numbers["idle"] = {"h": floor - top + 1, "area": int(idle.sum())}
    numbers["walk_area_median"] = float(np.median([w.sum() for w in walk]))
    (out / "numbers.json").write_text(json.dumps(numbers, indent=1) + "\n")
    return numbers


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--flip"]
    if len(args) != 5:
        raise SystemExit(__doc__)
    print(json.dumps(cut(*args, flip="--flip" in sys.argv)))
