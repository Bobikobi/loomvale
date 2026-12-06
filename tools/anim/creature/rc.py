#!/usr/bin/env python3
"""rc.py cut GRID VIEW OUT [--flip|--noflip] [--n 8] [--keep-gaps] [--flecks] : GRID -> OUT/raw (cut, one scale, unaligned) and OUT/f00..f07.png (128x128 kit frames)
   rc.py gate OUT VIEW [VERB]                         : gates on OUT/raw numbers (+ aligned extras) against the shipped idle of the view; VERB (walk, idle,
                                                       graze, drink, alert) is the first word of OUT's folder name when left out, and gate refuses to run without one
   rc.py cut GRID VIEW OUT --lead [--noflip] [--flecks] : a lead's grid of five figures (standing, three lowering, grazing); side view
                                                       also stands each figure by its rear hoof (see the lead's bars below)
   rc.py lead OUT VIEW                                : the five bars of a lead on OUT/f01..f03 of such a cut (view left or front)
   rc.py selftest VIEW                                : fake grid from the shipped idle strip, cut it, gate it (the cutter recovers it; idle passes)
Cuts a drawn grid of a roe clip into kit frames (public #1027). Run with python3 -I. Reference = content/kit/core/creatures/roe_idle_VIEW.png
(8 frames of 128). Cutting, aligning, scaling and stripping the background only: no pixel is drawn here.

The scale of a clip (one for all its frames):
  left        the back line (ground to the top of the back in the middle of the legs), which the head does not reach;
  front, back the hoof width and the torso width against the idle's, read on the raw grid, geometric mean of the two. In these views the
              top of the figure is the head, so a back line scale blew up a clip with the head down (drink back 1.64 times too wide) and
              shrank one with the head up (DECISIONS 2026-12-05).
With --flecks, drawn flecks of the world (grass, water drops) that touch the figure at the ground are stripped too: a cluster of at
most FLECK_MAX kit pixels in the bottom FLECK_BAND rows, on the figure's edge, holding a green or blue colour the animal's ramps do not
(gate d counts loose pieces only and cannot see an attached one). Stripped means made clear; no pixel is painted.

Test: python3 -I tools/anim/creature/test_rc.py"""
import json, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

R = Path(__file__).resolve().parents[3]
K = R / "content/kit/core/creatures"
sys.path.insert(0, str(R / "tools/anim/prod"))
import packclips as pc  # noqa: E402

ANCH = {"left": (64, 104), "front": (74, 122), "back": (59, 109)}


FLECK_BAND, FLECK_MAX = 16, 12
PLACE_BAR = 2

# Gate f, the head-down table, per view. "cells" holds what the shipped head-down loops read (graze, drink), accepted by the manager's eye
# and standing where their idle stands; the bar is a two-sided band HEAD_MARGIN outside them. Measures, against the shipped idle of the view:
#   drop    side view only: how far the head's top (the front 35% of the width) comes down, in back-line heights, in every frame;
#   differ  the pixels in the figure or the idle's first frame but not both, mean over the frames, over the idle's mean area. In the front
#           and back views after sliding the clip sideways to where it reads least (one shift for the clip, up to HEAD_SLIDE px): as the pixels lay,
#           a standing roe 2 px aside read 0.26, inside the band, and 2 px passes gate h. The side view is guarded by "drop" instead.
# What does not lower must fall outside: side idle, walk, alert read differ 0.05, 0.34, 0.30 (no drop); front 0.06, 0.16, 0.06. The front
# walk sits only 0.04 under the band (its single frames reach 0.20; the gate reads the clip's mean).
# The earlier front bar, 0.50, was met only through a sideways offset (DECISIONS 2026-12-05).
# The band says that the head is down and not more: legs, shape and reading stay with gate g and the eye.
HEAD_MARGIN = 0.25
HEAD_SLIDE = 16
HEAD_CELLS = {"left": {"drop": (0.351, 0.351), "differ": (0.695, 0.711)}, "front": {"differ": (0.273, 0.320)}}
# From behind no head-down cell is accepted (both parked): the old one-sided bar stays until one is, uncalibrated.
HEAD_BACK_FLOOR = 0.50


# The lead: the frames a sheet plays once, from standing into its loop (kit `creature_clip.lead`, public #1027). Its bars read the three
# lowering figures between S, the shipped idle's first frame, and G, the first frame of the grazing loop it hands over to:
#   place  side view: the rear hoof of each frame between S's and G's, +- LEAD_HOOF px (the legs of a lead stagger, which moves the hind-feet
#          centroid of gate h up to 5.6 px with the rear hoof dead on the idle's); front: gate h. Ground rows in the grid within 1.
#   size   gate g.
#   order  differs more from S and less from G at every frame; side view also the muzzle (the mean height of the leftmost 4 columns) comes
#          down at least LEAD_MUZZLE px a frame and ends no lower than the grazing loop's lowest (a figure's box cannot go below its back
#          line: box heights read 63 58 50 50 50 on a head that comes all the way down).
#   steps  the changed pixels between neighbours of S, the three frames and G, over the idle's mean area, inside LEAD_STEPS: from the
#          most the shipped idle changes in one frame (a lead that moves no more is frozen) to the most the shipped walk does.
#   legs   the bottom 12 rows of each frame share at least LEAD_LEGS with S's or G's (the rejected walk-to-graze frames read 0.07-0.40).
# A pass is not an acceptance: a front draw whose right hoof dropped 7 px in one frame passed legs at 0.58, and the best front draw
# (a 1 px miss on order) was parked on the player eye, which could not see the head go down (DECISIONS 2026-12-05). Only the side
# graze ships a lead.
LEAD_FRAMES = 3
LEAD_HOOF = 2
LEAD_MUZZLE = 5
LEAD_STEPS = {"left": (0.10, 0.41), "front": (0.06, 0.13)}
LEAD_LEGS = 0.45
LEAD_SHIFT = 12  # px a side lead cut may move a figure to its rear hoof; the six drawn grids needed 2-6, more means the wrong thing was read as the hoof


def strip_flecks(c, ground, ramps):
    """One kit frame (RGBA, 128) without the world's flecks that touch the figure at the ground. A fleck is a cluster (8-neighbour) of
    pixels the animal's `ramps` (RGB triples) do not hold that are green, blue or pale, holding at least one green or blue one, of at
    most FLECK_MAX pixels, all in the FLECK_BAND rows above and on `ground`, and on the figure's edge. Such pixels are made clear."""
    c = c.copy()
    own = {tuple(int(v) for v in p) for p in ramps}
    solid = c[..., 3] > 0
    rgb = c[..., :3].astype(int)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    foreign = np.array([[bool(solid[y, x]) and tuple(rgb[y, x]) not in own for x in range(c.shape[1])] for y in range(c.shape[0])])
    world = foreign & ((g > r) | (b > r))
    pale = foreign & (0.2126 * r + 0.7152 * g + 0.0722 * b > 150)
    lab, k = label(world | pale)
    pad = np.pad(solid, 1)
    for j in range(1, k + 1):
        m = lab == j
        ys, xs = np.nonzero(m)
        if len(ys) > FLECK_MAX or ys.min() <= ground - FLECK_BAND or not world[m].any():
            continue
        if any(not pad[y:y + 3, x:x + 3].all() for y, x in zip(ys, xs)):
            c[m] = 0
    # what a stripped fleck leaves hanging loose from the figure goes with it
    lab, k = label(c[..., 3] > 0)
    if k > 1:
        sizes = np.bincount(lab.ravel(), minlength=k + 1)[1:]
        for j in range(1, k + 1):
            if j != int(np.argmax(sizes)) + 1 and sizes[j - 1] <= FLECK_MAX and np.nonzero(lab == j)[0].min() > ground - FLECK_BAND:
                c[lab == j] = 0
    return c


def sheet_frames(path):
    a = np.array(Image.open(path).convert("RGBA"))
    return [a[:, i * 128:(i + 1) * 128] for i in range(a.shape[1] // 128)]


def label(mask):
    """8-connected components, numbered in the order their first pixel is met scanning rows (flat padded lists: numpy item access per pixel made this the slow spot of the tests)."""
    h, w = mask.shape
    pw = w + 2
    ys, xs = np.nonzero(mask)
    flat = ((ys + 1) * pw + xs + 1).tolist()
    on = bytearray((h + 2) * pw)
    for i in flat:
        on[i] = 1
    lab = [0] * ((h + 2) * pw)
    near = (-pw - 1, -pw, -pw + 1, -1, 1, pw - 1, pw, pw + 1)
    k = 0
    for i in flat:
        if lab[i]:
            continue
        k += 1
        lab[i] = k
        stack = [i]
        while stack:
            j = stack.pop()
            for o in near:
                n = j + o
                if on[n] and not lab[n]:
                    lab[n] = k
                    stack.append(n)
    return np.array(lab, np.int32).reshape(h + 2, pw)[1:-1, 1:-1].copy(), k


def bbox(m):
    ys, xs = np.nonzero(m)
    return xs.min(), xs.max(), ys.min(), ys.max()


def backline(m):
    """Height of the back above the ground: the top row of the middle third of the legs' span (head independent)."""
    x0, x1, y0, y1 = bbox(m)
    low = m[y1 - max(4, (y1 - y0) // 6):y1 + 1]
    lx = np.nonzero(low.any(0))[0]
    a, b = lx.min(), lx.max()
    lo, hi = a + (b - a) // 3, a + 2 * (b - a) // 3 + 1
    col = m[:, lo:hi].any(1)
    return int(y1 - np.nonzero(col)[0].min() + 1)


def feet(m, view):
    """(lowest row, foot x): the bottom 6 rows; side view = the centroid of the rear 55% (the muzzle of a grazing head sits in the band too),
    front and back = the middle of the band's extremes (a head between the front legs does not move them)."""
    x0, x1, y0, y1 = bbox(m)
    band = m[y1 - 5:y1 + 1]
    xs = np.nonzero(band)[1]
    if view == "left":  # the rear 55% of the body's width (hind hooves; the muzzle of a grazing head is outside it)
        xs = xs[xs >= x1 - 0.55 * (x1 - x0)]
    return int(y1), float(xs.mean() if view == "left" else (xs.min() + xs.max()) / 2)


def bodyx(m, view):
    """x of the torso at mid height (rows between 35% and 55% of the back line above the ground): side view = its rear edge (the rump), front/back = its middle."""
    x0, x1, y0, y1 = bbox(m)
    bl = backline(m)
    sub = m[y1 - int(0.55 * bl):y1 - int(0.35 * bl) + 1]
    xs = np.nonzero(sub)[1]
    return float(xs.max() if view == "left" else (xs.min() + xs.max()) / 2)


def runs(row):
    """Lengths of the runs of solid pixels in one row (or column)."""
    d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
    return np.nonzero(d == -1)[0] - np.nonzero(d == 1)[0]


def torso_width(m):
    """front/back: the widest solid run between 8% and 65% of the figure's own height above its lowest row (the haunches; scale free)."""
    x0, x1, y0, y1 = bbox(m)
    h = y1 - y0 + 1
    return int(max(runs(m[y]).max() for y in range(y1 - int(0.65 * h), y1 - int(0.08 * h) + 1) if m[y].any()))


def barrel_depth(m):
    """left view, kit pixels: the median solid run downward from the top of each column 18 to 30 px ahead of the rump (rear barrel;
    the head and neck of a grazing animal do not reach it, and it is not the back line the side view is scaled by)."""
    x0, x1, y0, y1 = bbox(m)
    rump = int(np.nonzero(m[y1 - 45:y1 - 27].any(0))[0].max())
    out = []
    for x in range(rump - 30, rump - 17):
        ys = np.nonzero(m[max(0, y1 - 60):y1 + 1, x])[0]
        if len(ys):
            out.append(int(runs(m[max(0, y1 - 60) + ys[0]:y1 + 1, x])[0]))
    return float(np.median(out))


def hoof_width(m, rows=5):
    """The widest solid run (3 px or more) in the bottom `rows` rows: one hoof."""
    y1 = bbox(m)[3]
    return int(max([r for y in range(y1 - rows + 1, y1 + 1) for r in runs(m[y]) if r >= 3] or [0]))


def torso_of(m, view):
    return barrel_depth(m) if view == "left" else float(torso_width(m))


def width_gate(frames, view):
    """Gate g, size: the clip's median torso and hoof against the shipped idle of the view, two-sided. The bar is the idle's own
    frame-to-frame spread as gate b took it: within max(1.5 px, 1.5 x that spread). frames: RGBA arrays of 128."""
    ref = sheet_frames(K / f"roe_idle_{view}.png")
    ok, parts, ratios = True, [], {}
    for name, f in (("torso", lambda m: torso_of(m, view)), ("hoof", hoof_width)):
        base = [f(a[..., 3] > 0) for a in ref]
        mid = float(np.median(base))
        tol = max(1.5, 1.5 * (max(base) - min(base)))
        got = [f(a[..., 3] > 0) for a in frames]
        med = float(np.median(got))
        ratios[name] = med / mid
        ok = ok and abs(med - mid) <= tol
        parts.append(f"{name} {med:g} px vs idle {mid:g} = {med / mid:.2f}x (bar {1 - tol / mid:.2f}-{1 + tol / mid:.2f}; frames {min(got) / mid:.2f}-{max(got) / mid:.2f})")
    return ("PASS" if ok else "FAIL", "; ".join(parts), ratios)


def stands_at(m, view):
    """Where a standing figure is, across: the side view its hind feet (a lowered head moves the box, not the feet), front and back
    the middle of its box."""
    if view == "left":
        return feet(m, view)[1]
    x0, x1 = bbox(m)[:2]
    return (x0 + x1) / 2


def place_gate(frames, view):
    """Gate h, place: the clip's median stands within PLACE_BAR px of the idle's, else the animal jumps sideways as it starts the clip.
    In the front and back views it reads the box's middle while the cutter aligns the torso's: a head or ear reaching far to one side
    would fail it with the body in place.
    tools/test/creature-placement.test.ts holds the packed sheets to the same bar in CI. A walk's stride moves both measures: N/A."""
    ref = sheet_frames(K / f"roe_idle_{view}.png")
    mid, got = (float(np.median([stands_at(f[..., 3] > 0, view) for f in fr])) for fr in (ref, frames))
    return ("PASS" if abs(got - mid) <= PLACE_BAR else "FAIL", f"{'hind feet' if view == 'left' else 'box middle'} x {got:.1f} vs idle {mid:.1f}: {got - mid:+.1f} px (bar {PLACE_BAR})")


def head_band(view, measure):
    lo, hi = HEAD_CELLS[view][measure]
    return round(lo * (1 - HEAD_MARGIN), 2), round(hi * (1 + HEAD_MARGIN), 2)


def head_measures(frames, view):
    """Gate f's two measures of a graze or drink loop (the table above): {"differ": x} and, in the side view, "drop"."""
    ref = ref_stats(view)
    idle = [f[..., 3] > 0 for f in ref["frames"]]
    ms = [f[..., 3] > 0 for f in frames]
    area = np.mean([m.sum() for m in idle])
    wide = ((0, 0), (HEAD_SLIDE, HEAD_SLIDE))
    still, padded = np.pad(idle[0], wide), [np.pad(m, wide) for m in ms]
    slides = (0,) if view == "left" else range(-HEAD_SLIDE, HEAD_SLIDE + 1)
    # the padding is as wide as the slide, so np.roll carries no pixel round the edge
    out = {"differ": float(min(np.mean([(np.roll(m, dx, 1) ^ still).sum() for m in padded]) for dx in slides) / area)}
    if view == "left":
        def head_top(m):
            ys, xs = np.nonzero(m)
            return ref["row"] - np.nonzero(m[:, xs.min():xs.min() + int(0.35 * (xs.max() - xs.min() + 1))].any(1))[0].min()
        out["drop"] = float((np.median([head_top(m) for m in idle]) - max(head_top(m) for m in ms)) / ref["bl"])
    return out


def head_gate(frames, view):
    got = head_measures(frames, view)
    if view == "back":
        return ("PASS" if got["differ"] >= HEAD_BACK_FLOOR else "FAIL", f"differs from the idle's first frame by {got['differ']:.2f} (bar at least {HEAD_BACK_FLOOR:.2f}, uncalibrated: no accepted cell from behind)")
    ok, text = True, []
    for name, value in got.items():
        lo, hi = head_band(view, name)
        ok = ok and lo <= round(value, 2) <= hi
        text.append(f"{name} {value:.2f} (band {lo:.2f}-{hi:.2f})")
    return ("PASS" if ok else "FAIL", "head down: " + "; ".join(text))


def rear_hoof(m):
    """Side view (facing left): the middle of the rearmost run of solid columns in the bottom 4 rows."""
    y1 = bbox(m)[3]
    cols = m[y1 - 3:y1 + 1].any(0)
    d = np.diff(np.concatenate([[0], cols.astype(np.int8), [0]]))
    return float(np.nonzero(d == 1)[0][-1] + np.nonzero(d == -1)[0][-1] - 1) / 2


def muzzle(m):
    """Side view (facing left): the mean height above the ground of the figure's leftmost 4 columns."""
    ys, xs = np.nonzero(m)
    return float(ys.max() - ys[xs <= xs.min() + 3].mean())


def loop_frames(view, verb):
    """The shipped sheet's looping frames: those after its `creature_clip.lead`."""
    row = json.loads((K.parent / "kit.json").read_text())["kit"]["sprites"][f"creatures/roe_{verb}_{view}"]
    return sheet_frames(K / f"roe_{verb}_{view}.png")[row["creature_clip"].get("lead", 0):]


def moved_aside(a, dx):
    """The picture moved dx px sideways, nothing wrapping round."""
    out = np.zeros_like(a)
    w = a.shape[1]
    if dx >= 0:
        out[:, dx:] = a[:, :w - dx]
    else:
        out[:, :w + dx] = a[:, -dx:]
    return out


def lead_bars(frames, view, rows=None, graze=None):
    """The lead's bars on its three frames (RGBA, 128), as {name: (verdict, text)}. `rows`: the three ground rows in the drawn grid
    (raw.json), when the cut is at hand; `graze`: the loop the lead hands over to, the shipped graze's when left out."""
    if view not in LEAD_STEPS:
        raise SystemExit(f"lead: no bars for the {view} view ({', '.join(LEAD_STEPS)})")
    if len(frames) != LEAD_FRAMES:
        raise SystemExit(f"lead: {len(frames)} frames, {LEAD_FRAMES} asked")
    idle = loop_frames(view, "idle")
    graze = loop_frames(view, "graze") if graze is None else graze
    L = [a[..., 3] > 0 for a in frames]
    S, G = sheet_frames(K / f"roe_idle_{view}.png")[0][..., 3] > 0, graze[0][..., 3] > 0
    area = float(np.mean([(a[..., 3] > 0).sum() for a in idle]))
    move = lambda a, b: float((a ^ b).sum()) / area
    out = {}
    if view == "left":
        ends = (rear_hoof(S), rear_hoof(G))
        lo, hi = min(ends) - LEAD_HOOF, max(ends) + LEAD_HOOF
        at = [rear_hoof(m) for m in L]
        ok, text = all(lo <= x <= hi for x in at), f"rear hoof x {at} (band {lo:.1f}-{hi:.1f}, idle {ends[0]:.1f}, graze {ends[1]:.1f})"
    else:
        verdict, text = place_gate(frames, view)
        ok = verdict == "PASS"
    if rows is not None:
        ok = ok and max(rows) - min(rows) <= 1
        text += f"; ground rows spread {max(rows) - min(rows):.1f} (bar 1)"
    out["place"] = (ok, text)
    verdict, text, _ = width_gate(frames, view)
    out["size"] = (verdict == "PASS", text)
    seq = [S, *L, G]
    from_s, to_g = [move(S, m) for m in seq[1:]], [move(G, m) for m in seq[:-1]]
    ok = all(a < b for a, b in zip(from_s, from_s[1:])) and all(a > b for a, b in zip(to_g, to_g[1:]))
    text = f"differs from S {[round(x, 2) for x in from_s]} rising, from G {[round(x, 2) for x in to_g]} falling"
    if view == "left":
        down = [round(muzzle(m)) for m in (S, *L)]
        floor = round(min(muzzle(a[..., 3] > 0) for a in graze))
        ok = ok and all(a - b >= LEAD_MUZZLE for a, b in zip(down, down[1:])) and down[-1] >= floor
        text += f"; muzzle {down} (at least {LEAD_MUZZLE} px down a frame, ending no lower than the loop's {floor})"
    out["order"] = (ok, text)
    lo, hi = LEAD_STEPS[view]
    steps = [move(a, b) for a, b in zip(seq, seq[1:])]
    out["steps"] = (all(lo <= round(x, 2) <= hi for x in steps), f"{[round(x, 2) for x in steps]} (band {lo:.2f}-{hi:.2f}; with no lead one step {move(S, G):.2f})")

    def legs(a, b):
        ground = bbox(a)[3]
        x, y = a[ground - 11:ground + 1], b[ground - 11:ground + 1]
        return float((x & y).sum()) / max(1, int((x | y).sum()))

    planted = [max(legs(S, m), legs(G, m)) for m in L]
    out["legs"] = (min(planted) >= LEAD_LEGS, f"bottom 12 rows shared with S or G {[round(p, 2) for p in planted]} (bar {LEAD_LEGS})")
    return {k: ("PASS" if v else "FAIL", t) for k, (v, t) in out.items()}


def lead(out, view):
    """The lead bars on OUT/f01..f03 of a five-figure cut; written to OUT/lead.json."""
    out = Path(out)
    frames = [np.array(Image.open(out / f"f{i:02d}.png").convert("RGBA")) for i in range(1, 1 + LEAD_FRAMES)]
    raw = json.loads((out / "raw.json").read_text())["frames"]
    if len(raw) != LEAD_FRAMES + 2:
        raise SystemExit(f"lead: {out} holds a cut of {len(raw)} figures, a lead cut holds {LEAD_FRAMES + 2}")
    res = lead_bars(frames, view, rows=[r["row"] for r in raw[1:1 + LEAD_FRAMES]])
    for k, (v, t) in res.items():
        print(k, v, t)
    (out / "lead.json").write_text(json.dumps(res, indent=1))
    return res


def ref_stats(view):
    fr = sheet_frames(K / f"roe_idle_{view}.png")
    ms = [f[..., 3] > 0 for f in fr]
    return {"bl": float(np.median([backline(m) for m in ms])), "foot": float(np.median([feet(m, view)[1] for m in ms])), "body": float(np.median([bodyx(m, view) for m in ms])),
            "row": int(np.median([feet(m, view)[0] for m in ms])), "h": float(np.median([bbox(m)[3] - bbox(m)[2] + 1 for m in ms])), "frames": fr}


AUTO = True
META = []


def cut(grid, view, out, flip=None, n=8, keep_gaps=False, flecks=False, as_lead=False):
    if as_lead and n != LEAD_FRAMES + 2:
        raise SystemExit(f"cut: a lead's grid holds {LEAD_FRAMES + 2} figures, --n {n} asked")
    out = Path(out)
    (out / "raw").mkdir(parents=True, exist_ok=True)
    for old in list(out.glob("f*.png")) + list((out / "raw").glob("r*.png")):
        old.unlink()
    im = np.array(Image.open(grid).convert("RGB")).astype(int)
    ref = ref_stats(view)

    def run(im):
        bg = np.median(np.concatenate([im[:4].reshape(-1, 3), im[-4:].reshape(-1, 3), im[:, :4].reshape(-1, 3), im[:, -4:].reshape(-1, 3)]), axis=0)
        fg = np.abs(im - bg).max(2) > 28
        if keep_gaps:
            alpha = fg
        else:
            lab, k = label(~fg)
            border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
            alpha = ~np.isin(lab, list(border))
        lab2, k2 = label(alpha)
        sz = np.bincount(lab2.ravel(), minlength=k2 + 1)
        for i in range(1, k2 + 1):
            if sz[i] < 40:
                alpha[lab2 == i] = False
        # the green grass tufts are the world's, not the animal's: out
        gr = (im[..., 1] > im[..., 0] + 12) & (im[..., 1] > im[..., 2] + 12)
        bl_ = (im[..., 2] > im[..., 0] + 15) & (im[..., 2] >= im[..., 1] - 6)
        alpha &= ~gr & ~bl_
        W = alpha.shape[1]
        cw = W / n
        if AUTO:  # frames = the big connected pieces, small pieces join the nearest in x; falls back to equal cells when it does not give 6-9
            lc, kc = label(alpha)
            sz = np.bincount(lc.ravel(), minlength=kc + 1)
            sz[0] = 0
            big = [c for c in range(1, kc + 1) if sz[c] >= 0.4 * sz.max()]
            if as_lead and len(big) != n:  # the seam split below would slice whatever is there into n
                raise SystemExit(f"cut: {len(big)} figures found, a lead's grid holds {n}")
            if 6 <= len(big) <= 9:
                if len(big) != n:
                    raise SystemExit(f"cut: {len(big)} figures found, {n} asked. Two merged into one piece or one split in two: fix the grid, or pass --n {len(big)} if it holds that many")
                cys = {c: np.nonzero(lc == c)[0].mean() for c in big}
                hs_ = float(np.median([np.ptp(np.nonzero(lc == c)[0]) + 1 for c in big]))
                order = sorted(big, key=lambda c: cys[c])
                rowof, r_ = {order[0]: 0}, 0
                for p, q in zip(order, order[1:]):
                    if cys[q] - cys[p] > 0.6 * hs_:
                        r_ += 1
                    rowof[q] = r_
                big.sort(key=lambda c: (rowof[c], np.nonzero(lc == c)[1].mean()))
                cxs = [np.nonzero(lc == c)[1].mean() for c in big]
                cyl = [cys[c] for c in big]
                owner = {c: i for i, c in enumerate(big)}
                for c in range(1, kc + 1):
                    if c not in owner and sz[c] > 0:
                        pc_x, pc_y = np.nonzero(lc == c)[1].mean(), np.nonzero(lc == c)[0].mean()
                        owner[c] = int(np.argmin([abs(pc_x - x) + 3 * abs(pc_y - y) for x, y in zip(cxs, cyl)]))
                META.clear()
                crops = []
                fidx = np.full(lc.shape, -1)
                for c, i in owner.items():
                    fidx[lc == c] = i
                cw = W / len(big)
                idx_in_row = {}
                for i, c in enumerate(big):
                    idx_in_row[i] = sum(1 for d in big[:i] if rowof[d] == rowof[c])
                for i in range(len(big)):
                    msk = fidx == i
                    ys, xs = np.nonzero(msk)
                    sub = np.dstack([im.astype(np.uint8), (msk * 255).astype(np.uint8)])[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
                    crops.append(sub)
                    META.append((int(ys.max()), xs.min() + feet(sub[..., 3] > 0, view)[1], rowof[big[i]], idx_in_row[i]))
                print("components:", len(big), "frames")
                return crops, [int(x) for x in cxs]
        per = alpha.sum(0)
        seams = [0]
        for j in range(1, n):
            c = int(round(j * cw))
            lo, hi = max(seams[-1] + 20, c - int(cw / 4)), min(W - 20, c + int(cw / 4))
            seams.append(lo + int(np.argmin(per[lo:hi])))
        seams.append(W)
        crops = []
        META.clear()
        for i in range(n):
            sub = np.dstack([im[:, seams[i]:seams[i + 1]].astype(np.uint8), (alpha[:, seams[i]:seams[i + 1]] * 255).astype(np.uint8)])
            ys = np.nonzero(sub[..., 3].any(1))[0]
            xs = np.nonzero(sub[..., 3].any(0))[0]
            cr = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            crops.append(cr)
            META.append((int(ys.max()), seams[i] + int(xs.min()) + feet(cr[..., 3] > 0, view)[1], 0, i))
        return crops, seams

    def scaled(crops):
        ms = [c[..., 3] > 0 for c in crops]
        if view == "left":
            return ref["bl"] / float(np.median([backline(m) for m in ms]))
        idle = [f[..., 3] > 0 for f in ref["frames"]]
        st = float(np.median([torso_width(m) for m in idle])) / float(np.median([torso_width(m) for m in ms]))
        rows = max(2, round(5 / st))  # the idle's 5 hoof rows, at the raw grid's size
        sh = float(np.median([hoof_width(m) for m in idle])) / float(np.median([hoof_width(m, rows) for m in ms]))
        print(f"scale from torso {st:.4f}, from hoof {sh:.4f}")
        return float(np.sqrt(st * sh))

    def build(crops):
        sc = scaled(crops)
        fr = []
        for c in crops:
            img = Image.fromarray(c, "RGBA").resize((max(1, round(c.shape[1] * sc)), max(1, round(c.shape[0] * sc))), Image.BOX)
            a = np.array(img)
            a[..., 3] = np.where(a[..., 3] > 127, 255, 0)
            fr.append(a)
        return fr, sc

    def place(a, dx, g=0):  # raw: feet band x centroid at ref foot; ground row at the ref's lowest row (the unaligned jitter is measured before this)
        m = a[..., 3] > 0
        row, fx = feet(m, view)
        canvas = np.zeros((128, 128, 4), np.uint8)
        dy, dxx = ref["row"] - row, int(round(ref["body"] - bodyx(m, view))) + g
        ys, xs = np.nonzero(m)
        for y, x in zip(ys, xs):
            ny, nx = y + dy, x + dxx
            if 0 <= ny < 128 and 0 <= nx < 128:
                canvas[ny, nx] = a[y, x]
        return canvas

    best = None
    for f in ([False, True] if flip is None else [flip]):
        crops, seams = run(im[:, ::-1] if f else im)
        fr, sc = build(crops)
        meta = list(META)
        # facing score: overlap of the leg band with the idle's (the legs and body are the same way round when the facing is right)
        rf = ref["frames"][0][..., 3] > 0
        sco = []
        for a in fr:
            m = place(a, ref["foot"])[..., 3] > 0
            lo = slice(ref["row"] - 30, ref["row"] + 1)
            sco.append((m[lo] & rf[lo]).sum() / max(1, (m[lo] | rf[lo]).sum()))
        score = float(np.mean(sco))
        print("flip", f, "facing score", round(score, 3), "seams", seams, "scale", round(sc, 3))
        if best is None or score > best[0]:
            best = (score, f, fr, sc, meta)
    score, f, fr, sc, meta = best
    raw = []
    for i, a in enumerate(fr):
        m = a[..., 3] > 0
        row, fx = feet(m, view)
        lab, k = label(m)
        szs = np.bincount(lab.ravel(), minlength=k + 1)[1:]
        rr = [q for q in meta if q[2] == meta[i][2]]
        bm = float(np.median([q[0] for q in rr]))
        k_, b_ = np.polyfit([q[3] for q in rr], [q[1] for q in rr], 1) if len(rr) > 2 else (0, 0)
        fdev = meta[i][1] - (k_ * meta[i][3] + b_)
        raw.append({"row": round((meta[i][0] - bm) * sc, 1), "fx": round(fdev * sc, 2), "bl": backline(m), "h": int(bbox(m)[3] - bbox(m)[2] + 1), "w": int(bbox(m)[1] - bbox(m)[0] + 1),
                    "specks": int((np.sort(szs)[:-1] <= 40).sum()) if k > 1 else 0, "comps": int(k)})
    (out / "raw.json").write_text(json.dumps({"flip": f, "score": score, "scale": sc, "frames": raw}, indent=1))
    pal = pc.palette_of(str(R / "tools/src/kit/palette.ts"), str(R / "content/kit/core"), [])
    ramps = json.loads((R / "tools/anim/creature/roe-pack.json").read_text())["ramps"]
    rp = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for r in ramps for h in r["steps"]], dtype=np.uint8)
    pal = np.concatenate([pal, rp])
    # one clip-wide shift. Side view: the median hind feet where the idle's are. Front and back: none, each frame already stands with its
    # body's middle on the idle's; their bottom rows hold one hoof of a standing roe and two of a head-down one, so they cannot be
    # compared (the front graze and drink sat 9 px left of the standing roe, DECISIONS 2026-12-05).
    g = int(round(ref["foot"] - float(np.median([feet(place(a, ref["foot"])[..., 3] > 0, view)[1] for a in fr])))) if view == "left" else 0
    print("clip-wide shift", g)
    for i, a in enumerate(fr):
        c = place(a, ref["foot"], g)
        m = c[..., 3] > 0
        lab, k = label(m)
        szs = np.bincount(lab.ravel(), minlength=k + 1)
        for j in range(1, k + 1):  # loose specks of 12 px or less go (as the figure lane's mv.py)
            if j != int(np.argmax(szs[1:])) + 1 and szs[j] <= 12:
                c[lab == j] = 0
        if not keep_gaps:
            c = pc.fill_specks(c)
        mm = c[..., 3] == 255
        px = pc.lab(c[..., :3][mm])
        c[..., :3][mm] = pal[((px[:, None] - pc.lab(pal)[None]) ** 2).sum(-1).argmin(1)]
        if flecks:
            was = int((c[..., 3] > 0).sum())
            c = strip_flecks(c, ref["row"], rp)
            print(f"frame {i + 1}: flecks stripped {was - int((c[..., 3] > 0).sum())} px")
        if as_lead and view == "left":
            # a lead joins two sheets: every figure but the last stands by its rear hoof where the idle's first frame has it, the
            # last (the grid's own grazing figure) where the grazing loop's first frame has it
            to = loop_frames(view, "graze")[0] if i == n - 1 else sheet_frames(K / f"roe_idle_{view}.png")[0]
            dx = int(np.floor(rear_hoof(to[..., 3] > 0) - rear_hoof(c[..., 3] > 0) + 0.5))
            moved = moved_aside(c, dx)
            if abs(dx) > LEAD_SHIFT or (moved[..., 3] > 0).sum() != (c[..., 3] > 0).sum():
                raise SystemExit(f"cut: figure {i + 1} would move {dx:+d} px to its rear hoof (at most {LEAD_SHIFT}, nothing off the frame): look at the grid")
            c = moved
            print(f"frame {i + 1}: rear hoof moved {dx:+d} px")
        Image.fromarray(c, "RGBA").save(out / f"f{i:02d}.png")
        Image.fromarray(a, "RGBA").save(out / "raw" / f"r{i:02d}.png")
    contact(out)


def contact(out):
    fs = sorted(Path(out).glob("f*.png"))
    sh = Image.new("RGBA", (128 * len(fs), 128), (200, 200, 200, 255))
    for i, f in enumerate(fs):
        sh.alpha_composite(Image.open(f).convert("RGBA"), (i * 128, 0))
    sh.convert("RGB").save(Path(out) / "contact.png")


def step(a, b):
    ma, mb = a[..., 3] > 0, b[..., 3] > 0
    d = (ma ^ mb) | (ma & mb & (np.abs(a[..., :3].astype(int) - b[..., :3].astype(int)).max(2) > 30))
    return int(d.sum())


VERBS = ("walk", "idle", "graze", "drink", "alert")  # CREATURE_CLIP_VERBS, schema/src/index.ts


def clip_verb(out, verb=None):
    """The verb the gates judge: the one given, else the first word of the job folder's name. Unknown: refused, so gate f cannot be skipped unseen."""
    v = verb or Path(out).resolve().name.split("-")[0]
    if v not in VERBS:
        raise SystemExit(f"gate: {v!r} is not a clip verb ({', '.join(VERBS)}): pass it as `rc.py gate OUT VIEW VERB`, or name the folder VERB-...")
    return v


def gate(out, view, verb=None):
    clip = clip_verb(out, verb)
    out = Path(out)
    ref = ref_stats(view)
    raw = json.loads((out / "raw.json").read_text())["frames"]
    fr = [np.array(Image.open(f).convert("RGBA")) for f in sorted(out.glob("f*.png"))]
    res = {}
    res["a_size"] = ("PASS" if all(f.shape == (128, 128, 4) for f in fr) else "FAIL", "frames 128x128 x %d" % len(fr))
    # b: feet. raw jitter (before alignment): lowest-row spread and foot-x spread, in px at the common scale
    rows = [r["row"] for r in raw]; fx = [r["fx"] for r in raw]
    rspread, xspread = max(rows) - min(rows), round(max(abs(x - float(np.median(fx))) for x in fx), 1)
    al = [feet(f[..., 3] > 0, view) for f in fr]
    drift = max(max(abs(r - ref["row"]), abs(x - ref["foot"])) for r, x in al)
    fxs = [a[1] for a in al]
    fdev = round(max(abs(x - float(np.median(fxs))) for x in fxs), 1)
    ifx = [feet(f[..., 3] > 0, view)[1] for f in ref["frames"]]
    ifdev = round(max(abs(x - float(np.median(ifx))) for x in ifx), 1)
    res["b_feet"] = ("PASS" if rspread <= 1 and fdev <= max(1.5, 1.5 * ifdev) else "FAIL", f"ground-row spread in the grid {rspread}; hind-feet x drift from the clip's median, torso held still {fdev} (the shipped idle's own {ifdev}; bar max(1.5, 1.5 x that)); where the clip stands against the idle is gate h")
    # c: body height (back line) within 10% of the idle, the head drop excluded
    bl = [r["bl"] for r in raw]
    dev = max(abs(b - ref["bl"]) / ref["bl"] for b in bl)
    if view == "left":
        res["c_height"] = ("PASS" if dev <= 0.10 else "FAIL", f"back line {min(bl)}-{max(bl)} vs idle {ref['bl']:.0f}: max dev {dev*100:.1f}% (bbox height {min(r['h'] for r in raw)}-{max(r['h'] for r in raw)} vs idle {ref['h']:.0f}, head drop allowed)")
    else:
        res["c_height"] = ("N/A", f"the top of the figure is the head in this view (bbox height {min(r['h'] for r in raw)}-{max(r['h'] for r in raw)} vs idle {ref['h']:.0f}); size is gate g")
    res["g_width"] = width_gate(fr, view)[:2]
    res["h_place"] = place_gate(fr, view) if clip != "walk" else ("N/A", "a stride moves the feet and the box")
    # d: specks (raw before the cleanup, and the kit frame after)
    rs = sum(r["specks"] for r in raw)
    fs = 0
    for f in fr:
        lab, k = label(f[..., 3] > 0)
        fs += max(0, k - 1)
    res["d_specks"] = ("PASS" if rs <= 3 and fs == 0 else "FAIL", f"raw loose pieces {rs}, in kit frames {fs}")
    # e: seam
    steps = [step(fr[i], fr[i + 1]) for i in range(len(fr) - 1)]
    seam = step(fr[-1], fr[0])
    res["e_seam"] = ("PASS" if seam <= max(steps) else "FAIL", f"last->first {seam} px changed vs largest step inside {max(steps)} (steps {steps})")
    # f: motion (graze, drink): the head must be lowered, not wobbling (public #1066). It tells a lowered head from a raised one and no more:
    # a drawing the eye rejected can pass it (codex/drink-front-1.png reads 0.26), so a pass is not an acceptance.
    res["f_motion"] = head_gate(fr, view) if clip in ("graze", "drink") else ("N/A", f"no lowered head is asked of {clip}")
    for k, (v, t) in res.items():
        print(k, v, t)
    (out / "gates.json").write_text(json.dumps(res, indent=1))
    return res


def selftest(view):
    ref = ref_stats(view)
    fr = ref["frames"]
    s = 5
    cells = []
    for f in fr:
        m = f[..., 3] > 0
        x0, x1, y0, y1 = bbox(m)
        c = Image.fromarray(f[y0:y1 + 1, x0:x1 + 1]).resize(((x1 - x0 + 1) * s, (y1 - y0 + 1) * s), Image.NEAREST)
        cells.append(c)
    cw = max(c.width for c in cells) + 120
    H = max(c.height for c in cells) + 100
    g = Image.new("RGBA", (cw * 8, H), (200, 200, 200, 255))
    for i, c in enumerate(cells):
        g.alpha_composite(c, (i * cw + (cw - c.width) // 2, H - 50 - c.height))
    p = Path(tempfile.mkdtemp(prefix="rc-selftest-%s-" % view))
    p.mkdir(parents=True, exist_ok=True)
    g.convert("RGB").save(p / "grid.png")
    cut(str(p / "grid.png"), view, str(p), flip=False)
    gate(str(p), view, "idle")
    print("compare to shipped idle: mean changed px per frame",
          np.mean([step(np.array(Image.open(p / f"f{i:02d}.png")), fr[i]) for i in range(8)]))


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "cut":
        fl = True if "--flip" in a else (False if "--noflip" in a else None)
        as_lead = "--lead" in a
        count = int(a[a.index("--n") + 1]) if "--n" in a else (LEAD_FRAMES + 2 if as_lead else 8)
        cut(a[1], a[2], a[3], fl, count, keep_gaps="--keep-gaps" in a, flecks="--flecks" in a, as_lead=as_lead)
    elif a[0] == "lead":
        lead(a[1], a[2])
    elif a[0] == "gate":
        gate(a[1], a[2], a[3] if len(a) > 3 else None)
    elif a[0] == "selftest":
        selftest(a[1])
