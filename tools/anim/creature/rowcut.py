#!/usr/bin/env python3
"""A creature's drawn row of figures -> its kit frames, for a clip that leaves the ground or rears up (public #1118).

  rowcut.py KIND GRID VIEW VERB OUT [--flip] [--n N] [--lead L] [--marks FILE]     (run from the repo root)

KIND is hare, roe, sparrow or crow, VIEW left, front or back, VERB run, alert, graze or drink; GRID is one row of figures on flat grey, N of them (8 for a run, graze or drink, 5 for an
alert when left out; the hare's graze and drink from the side have 10, so `--n 10`), and any other count stops the cut. A graze or drink from the
side also needs `--lead L`, how many of its first figures are played once (3 for the hare). `fly` is for the sparrow and crow in all views, with exactly six figures and `--lead 2`. --flip mirrors each figure of a row drawn facing right and keeps their order.
OUT gets KIND_VERB_VIEW_fNN.png (128x128 kit frames, replacing an earlier cut's) and numbers.json. rc.py stands every figure on the ground row and sizes it against the idle; a bound has frames in
the air and a rearing animal grows taller than its idle, so this cutter differs from it in two things and draws no pixel either way:
  - one scale for the whole row. run: the square root of the shipped walk's median opaque area over the row's. alert: halfway (geometric)
    between "as tall as the standing animal" and "as big as it", read off the row's first figure, which repeats the idle pose; graze, drink: as big as the
    standing animal by area, read off the same first figure (a head-down animal is lower, not smaller); fly: the idle's torso width over figure 1's;
  - place. run: the figure's middle of mass on the walk's; the row's common ground line (the 75th percentile of the figures' bottoms) is
    the ground row, and a figure drawn above it keeps its height above it. alert, graze, drink: every figure on the idle's ground row; from the side the
    rear edge of the lowest rows on the idle's (graze, drink: the hind feet on the idle's, as the placement test reads them), from the front and back the middle of the lowest rows on the idle's.
    Fly: register every chest to the idle's chest, with no ground patch. --marks is JSON with `idle` [x,y] in the first idle frame,
    `figures` as six [x,y] chest points in the original grey row (before --flip), and `idle_width` and `first_width` in pixels.
    Measure the widths across the torso only, leaving out the wings, feet and ground patch.
Colours are taken to the nearest colour (CIELAB) of the kind's walk and idle sheets, all views."""
import argparse
import json
import sys
from functools import lru_cache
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
KINDS, VIEWS = ("hare", "roe", "sparrow", "crow"), ("left", "front", "back")
# The bird sheets seen from the side carry a patch of ground colour under the feet (the bottom 3 rows of the figure); a drawn row has none, so
# the cut copies the standing sheet's own patch pixels into the cells the figure leaves clear.
PATCH = {"sparrow": (129, 108, 86), "crow": (139, 119, 108)}
PATCH_ROWS = 3
FIGURES = {"run": 8, "alert": 5, "graze": 8, "drink": 8, "fly": 6}


@lru_cache(maxsize=None)
def colours_of(kind):
    cols = set()
    for f in sorted(list(K.glob(f"{kind}_walk_*.png")) + list(K.glob(f"{kind}_idle_*.png"))):
        a = np.array(Image.open(f).convert("RGBA"))
        cols |= {tuple(int(v) for v in p) for p in a[a[..., 3] > 0][:, :3]}
    return np.array(sorted(cols), np.uint8)


def figures(grid, count, flip=False):
    """The `count` figures of a row, left to right: RGBA crops with the grey around and between the legs cleared, mirrored with `flip`.
    A piece too small to be a figure but more than a speck (a loose ear or leg), or another count of figures, stops the cut."""
    im = np.array(Image.open(grid).convert("RGB")).astype(int)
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
    loose = [int(size[c]) for c in range(1, k + 1) if c not in big and size[c] >= 0.01 * size.max()]
    if loose:
        raise SystemExit(f"{grid}: loose pieces beside the figures ({loose} px): a part of a figure would be dropped")
    if len(big) != count:
        raise SystemExit(f"{grid}: {len(big)} figures, {count} expected (two that touch read as one)")
    out = []
    for c in big:
        m = lab == c
        ys, xs = np.nonzero(m)
        box = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
        px = np.dstack([im[box].astype(np.uint8), (m[box] * 255).astype(np.uint8)])
        if flip:
            px = px[:, ::-1]
        out.append({"px": px, "left": int(xs.min()), "top": int(ys.min()), "bottom": int(ys.max()),
                    "h": int(ys.max() - ys.min() + 1), "area": int(m.sum())})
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


def rear_hoof(m):
    """The middle of the rearmost run of solid columns in the bottom 4 rows of a figure that faces left (the placement test's reading)."""
    ys, xs = np.nonzero(m)
    cols = set(xs[ys >= ys.max() - 3].tolist())
    end = max(cols)
    start = end
    while start - 1 in cols:
        start -= 1
    return (start + end) / 2


def hind_feet(m):
    """The mean column of the hind feet of a figure that faces left: the bottom 6 rows of its rear 55% (the placement test's reading)."""
    ys, xs = np.nonzero(m)
    feet = xs[(ys >= ys.max() - 5) & (xs >= xs.max() - 0.55 * (xs.max() - xs.min()))]
    return float(feet.mean())


def place_x(m, view, verb, idle, walk, idles=None, lead=False):
    if verb in ("graze", "drink") and view == "left" and lead:  # the figures played once keep the standing animal's rear hoof, as the placement test reads a lead
        return int(round(rear_hoof(idle) - rear_hoof(m)))
    if verb in ("graze", "drink") and view == "left":  # a head-down animal keeps its hind feet where the standing one has them (the rear edge moved with its haunch)
        return int(round(float(np.median([hind_feet(i) for i in idles])) - hind_feet(m)))
    if verb == "run":
        return int(round(float(np.mean([np.nonzero(w)[1].mean() for w in walk])) - np.nonzero(m)[1].mean()))
    mine, theirs = floor_xs(m), floor_xs(idle)
    if view == "left":
        return int(theirs.max() - mine.max())
    return int(round((theirs.min() + theirs.max()) / 2 - (mine.min() + mine.max()) / 2))


def flight_registration(marks, figs, idle, flip):
    """The standing chest, each cropped chest, and the single torso scale for the row."""
    def point(p):
        return isinstance(p, list) and len(p) == 2 and all(type(v) is int for v in p)

    target = marks.get("idle")
    chest = marks.get("figures")
    if not point(target) or not isinstance(chest, list) or len(chest) != len(figs) or not all(map(point, chest)):
        raise SystemExit("fly needs an idle chest mark and one chest mark per figure")
    iw, fw = marks.get("idle_width"), marks.get("first_width")
    if type(iw) is not int or type(fw) is not int or not 0 < iw <= FRAME or not 0 < fw <= figs[0]["px"].shape[1]:
        raise SystemExit("fly needs the idle and first figure's torso widths in pixels")
    tx, ty = target
    if not (0 <= tx < FRAME and 0 <= ty < FRAME and idle[ty, tx]):
        raise SystemExit("fly idle chest mark is outside the idle figure")
    local = []
    for n, ((x, y), f) in enumerate(zip(chest, figs), 1):
        h, w = f["px"].shape[:2]
        x, y = x - f["left"], y - f["top"]
        if flip:
            x = w - 1 - x
        if not (0 <= x < w and 0 <= y < h and f["px"][y, x, 3]):
            raise SystemExit(f"fly figure {n} chest mark is outside the figure")
        local.append((x, y))
    return target, local, iw / fw


def cut(kind, grid, view, verb, out, flip=False, count=None, lead=0, marks=None):
    if kind not in KINDS or view not in VIEWS or verb not in FIGURES:
        raise SystemExit(f"KIND is one of {KINDS}, VIEW of {VIEWS}, VERB of {tuple(FIGURES)}; got {kind} {view} {verb}")
    flying = verb == "fly"
    if flying and kind not in PATCH:
        raise SystemExit("fly is for sparrow and crow only")
    if flying and (count not in (None, 6) or lead != 2):
        raise SystemExit("fly needs exactly six figures and --lead 2")
    if flying and not isinstance(marks, dict):
        raise SystemExit("fly needs --marks for torso registration")
    if marks is not None and not flying:
        raise SystemExit("--marks is for fly only")
    side_lead = verb in ("graze", "drink") and view == "left"
    if side_lead and lead < 1:
        raise SystemExit(f"a {verb} from the side needs --lead: the figures played once (the shipped hare's has 3 of 10)")
    if lead and not (side_lead or flying):
        raise SystemExit(f"--lead is read for fly, or a graze or drink from the side; got {verb} {view}")
    if lead and lead >= (count or FIGURES[verb]):
        raise SystemExit(f"--lead {lead} leaves no figure for the loop of {count or FIGURES[verb]}")
    colours = colours_of(kind)
    figs = figures(grid, count or FIGURES[verb], flip)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob(f"{kind}_{verb}_{view}_f*.png"):
        old.unlink()
    idle_sheet = sheet_frames(K / f"{kind}_idle_{view}.png")
    idles = [f[..., 3] > 0 for f in idle_sheet]
    idle = idles[0]
    patch = np.zeros((FRAME, FRAME), bool)
    if not flying and kind in PATCH and view == "left":
        low = slice(int(np.nonzero(idle)[0].max()) - PATCH_ROWS + 1, None)
        patch[low] = (idle_sheet[0][low, :, :3] == PATCH[kind]).all(-1) & idle[low]
    walk = [f[..., 3] > 0 for f in sheet_frames(K / f"{kind}_walk_{view}.png")]
    _, _, top, floor = bounds(idle)
    if flying:
        target, chest, s = flight_registration(marks, figs, idle, flip)
    elif verb == "alert":
        tall = (floor - top + 1) / figs[0]["h"]
        s = tall * float((idle.sum() / (figs[0]["area"] * tall ** 2)) ** 0.25)
    elif verb in ("graze", "drink"):  # the body keeps the standing animal's size: the row's first figure repeats the idle pose, so scale by its area
        s = float(np.sqrt(idle.sum() / figs[0]["area"]))
    else:
        s = float(np.sqrt(np.median([w.sum() for w in walk]) / np.median([f["area"] for f in figs])))
    ground = float(np.percentile([f["bottom"] for f in figs], 75))
    numbers = {"scale": s, "frames": []}
    if flying:
        numbers.update({"chest": target, "lead": lead, "torso_width": [marks["idle_width"], marks["first_width"]]})
    for n, f in enumerate(figs):
        a = scale_down(f, s, colours)
        m = a[..., 3] > 0
        lift = max(0, round((ground - f["bottom"]) * s)) if verb == "run" else 0
        ys, xs = np.nonzero(m)
        c = np.zeros((FRAME, FRAME, 4), np.uint8)
        if flying:
            sx, sy = chest[n]
            h, w = f["px"].shape[:2]
            dx = target[0] - round((sx + 0.5) * a.shape[1] / w - 0.5)
            dy = target[1] - round((sy + 0.5) * a.shape[0] / h - 0.5)
        else:
            dx = place_x(m, view, verb, idle, walk, idles, n < lead)
            dy = floor - lift - bounds(m)[3]
        ys_at, xs_at = ys + dy, xs + dx
        if ys_at.min() < 0 or xs_at.min() < 0 or ys_at.max() >= FRAME or xs_at.max() >= FRAME:
            raise SystemExit(f"{grid}: figure {n} lands outside the {FRAME} px frame (x {xs_at.min()}..{xs_at.max()}, y {ys_at.min()}..{ys_at.max()})")
        c[ys_at, xs_at] = a[ys, xs]
        if not flying and kind in PATCH and view == "left":
            c[patch & (c[..., 3] == 0)] = (*PATCH[kind], 255)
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


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kind", choices=KINDS)
    ap.add_argument("grid")
    ap.add_argument("view", choices=VIEWS)
    ap.add_argument("verb", choices=tuple(FIGURES))
    ap.add_argument("out")
    ap.add_argument("--flip", action="store_true")
    ap.add_argument("--n", type=int, help="figures in the row")
    ap.add_argument("--lead", type=int, default=0, help="fly: two take-off figures; side graze or drink: first figures stand by the rear hoof")
    ap.add_argument("--marks", type=Path, help="fly: JSON with the chest marks and torso widths")
    a = ap.parse_args(argv)
    marks = json.loads(a.marks.read_text()) if a.marks else None
    print(json.dumps(cut(a.kind, a.grid, a.view, a.verb, a.out, flip=a.flip, count=a.n, lead=a.lead, marks=marks)))


if __name__ == "__main__":
    main(sys.argv[1:])
