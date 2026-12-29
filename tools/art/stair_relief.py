#!/usr/bin/env python3
"""A relief for the painted stairs: a contact shade at the foot of every riser, written into the ground plate's relief (ground-n) and nowhere else.

  python3 tools/art/stair_relief.py --tiles <scene>/tiles --out <dir>           write the ground-n tiles the stairs change
  python3 tools/art/stair_relief.py --tiles <scene>/tiles --check               print each flight's risers found in its own picture, change nothing

The stairs of valley-v1 are painted into the ground plate: a lit tread, a thin dark riser, and a flat relief, so the light of the hour (and the night's pool) cannot tell a step
from a slab. For each flight (FLIGHTS: its box in scene px and the way its steps run) the risers are found from the plate's own luma, never typed: along the steps, the
median luma across the flight is a rhythm of bright treads and dark risers, and a run of rows under THR is a riser. On the tread just past each riser (the side the riser faces) the
relief's normal is tilted by `TILT` toward the side the valley's suns never stand on, fading over `DEPTH` px: the existing light pipeline then dims that strip at every hour by what the
hour's sun and ambient give it, so the foot of a riser is in shade and the tread beyond is not. Pixels outside a flight's box, and the colour plate, are written back unchanged.
The relief channels are (right, up, toward the viewer); the painting is untouched and no pixel is drawn.
Needs numpy and Pillow (tools/requirements-art.txt); the tiles are lossless WebP.
"""
import argparse
import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plate_soften import GRID, UNIT_H, UNIT_W, load, write_image  # noqa: E402

THR = 130          # median luma under which a row (column) across a flight is a riser
CONTRAST = 25      # levels a segmented flight's riser line must be darker than the rows beside it
DEEP = 100         # a riser one px wide counts when it is this dark (a narrow flight's seam)
SEGMENTED = ('R2', 'R4')   # flights whose steps do not run the whole box: shade and tilt exist only along the stretch where the plate itself paints the riser's line, a few px fade at each stretch's ends
TAPER_OF = {'R4': 6}   # px over which the shade fades in at the two ends of a flight whose ends are not stone-to-grass (a flight that runs on into paving)
THR_OF = {'R2': 150}   # a flight painted lighter and softer has its own
DEPTH = 4          # px of tread past a riser that take the shade
TILT = 0.55        # tilt of the relief's normal at the riser's foot (0 none, 1 = 45 degrees)
STEP = 0.065       # tilt added to a whole tread for each step it lies below the top tread: the flight climbs
TREAD_DIR = (0.5, 0.6)   # a whole tread turns more toward north than east: the morning sun stands south, the evening's west, and this evens the climb at the three hours
OVERRIDE = 0.85    # how much of the painted joints' own relief the shade replaces at its darkest, so it runs unbroken across them

# name: (axis the steps run along 'y' or 'x', first, last along it, first, last across it, the way the riser faces along its axis: +1 or -1, tilt (right, up) unit direction)
FLIGHTS = {
    'T1': ('y', 272, 327, 1040, 1090, +1, (0.7, 0.7)),
    'T2': ('y', 275, 322, 1405, 1450, +1, (0.7, 0.7)),
    'R1': ('y', 1446, 1504, 1140, 1260, +1, (0.7, 0.7)),
    'R2': ('y', 1357, 1400, 1412, 1482, +1, (0.7, 0.7)),
    'R4': ('x', 720, 818, 1522, 1722, -1, (0.7, 0.7)),
}


def luma(rgb):
    return 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]


def risers(prof, thr=THR):
    """[(first, last)] index runs of a profile under `thr`, two long or more, or one px under DEEP."""
    low = prof < thr
    out, i = [], 0
    while i < len(low):
        if low[i]:
            j = i
            while j + 1 < len(low) and low[j + 1]:
                j += 1
            if j - i >= 1 or prof[i] < DEEP:
                out.append((i, j))
            i = j + 1
        else:
            i += 1
    return out


def stoneness(rgb):
    """1 on stone, 0 where grass covers it: green over red, by a ramp of 20 levels (the shade stops where the grass is, and fades there)."""
    rgb = rgb.astype(float)
    return np.clip(1 - (rgb[..., 1] - rgb[..., 0]) / 20.0, 0, 1)


def presence(plate_luma, flight, run, thr):
    """Per px across the flight, 0..1: how much of the riser run `run` (first, last along the steps) is painted there (its median luma under thr, over 5 px, so a stretch fades over a few px at its ends)."""
    ax, a0, a1, c0, c1, face, _ = flight
    first, last = run
    line = np.median(plate_luma[a0 + first:a0 + last + 1, c0:c1], axis=0) if ax == 'y' else np.median(plate_luma[c0:c1, a0 + first:a0 + last + 1], axis=1)
    # a riser line is painted where it is both dark and darker than the rows on either side of it (earth or shadow that is merely dark has no such step)
    def around(lo, hi):
        # the window may reach past the flight's box into the plate, so a riser at the box's edge still has rows beside it
        return np.median(plate_luma[a0 + lo:a0 + hi, c0:c1], axis=0) if ax == 'y' else np.median(plate_luma[c0:c1, a0 + lo:a0 + hi], axis=1)
    beside = np.minimum(around(first - 3, first), around(last + 1, last + 4))
    on = ((line < thr) & (line < beside - CONTRAST)).astype(float)
    return np.convolve(np.pad(on, 2, mode='edge'), np.ones(5) / 5, mode='valid')


def flight_parts(plate_luma, flight, depth=DEPTH, thr=THR, segmented=False):
    """(strip, treads): strip = (ys, xs, weight 0..1) of the shade past each riser; treads = (ys, xs, step) of every tread pixel, its step counted from the top of the flight (0 = the top tread)."""
    ax, a0, a1, c0, c1, face, _ = flight
    prof = np.median(plate_luma[a0:a1, c0:c1], axis=1) if ax == 'y' else np.median(plate_luma[c0:c1, a0:a1], axis=0)
    rs = risers(prof, thr)
    n = len(prof)

    def px(i):
        cs = np.arange(c0, c1)
        return (np.full(len(cs), a0 + i), cs) if ax == 'y' else (cs, np.full(len(cs), a0 + i))

    sy, sx, sw = [], [], []
    # a run of dark rows with no tread on its high side is the flight's top lip, not a riser: no shade below it
    rs_all = rs
    if rs and ((face > 0 and rs[0][0] <= 1) or (face < 0 and rs[-1][1] >= n - 2)):
        rs = rs[1:] if face > 0 else rs[:-1]
    pres = {r: presence(plate_luma, flight, r, thr) if segmented else None for r in rs}
    for first, last in rs:
        start = last + 1 if face > 0 else first - 1
        for k in range(depth):
            i = start + face * k
            if not 0 <= i < n or prof[i] < thr:
                break
            ys, xs = px(i)
            w = (1 - k / depth) ** 1.5
            sy.append(ys); sx.append(xs); sw.append((np.full(len(ys), w) if not segmented else w * pres[(first, last)]))
    # treads: the runs between risers, plus the run on the high side of the first riser (the top tread); the run past the last riser is the floor
    edges = [(first, last) for first, last in rs]
    ty, tx, tk, tw = [], [], [], []
    if not edges:
        bounds = []
    elif face > 0:
        bounds = [(0, edges[0][0] - 1)] + [(edges[j - 1][1] + 1, edges[j][0] - 1) for j in range(1, len(edges))]
    else:
        m = len(edges)
        bounds = [(edges[m - 1][1] + 1, n - 1)] + [(edges[m - 1 - j][1] + 1, edges[m - j][0] - 1) for j in range(1, m)]
    for step, (lo, hi) in enumerate(bounds):
        # the riser on the tread's high side (its foot is the tread's start): none for the top tread
        if step == 0 or not segmented:
            w = None
        else:
            w = pres[edges[step - 1] if face > 0 else edges[len(edges) - step]]
        for i in range(lo, hi + 1):
            if 0 <= i < n:
                ys, xs = px(i)
                ty.append(ys); tx.append(xs); tk.append(np.full(len(ys), step)); tw.append(np.ones(len(ys)) if w is None else w)
    cat = lambda l, dt: np.concatenate(l).astype(dt) if l else np.zeros(0, dt)  # noqa: E731
    return (cat(sy, int), cat(sx, int), cat(sw, float)), (cat(ty, int), cat(tx, int), cat(tk, int), cat(tw, float))


def apply(relief, plate_luma, tilt=TILT, depth=DEPTH, only=None, step=STEP, rgb=None):
    out = relief.copy()
    for name, flight in FLIGHTS.items():
        if only and name not in only:
            continue
        (sy, sx, sw), (ty, tx, tk, tw) = flight_parts(plate_luma, flight, depth, THR_OF.get(name, THR), name in SEGMENTED)
        t = np.zeros(relief.shape[:2])
        m = np.zeros(relief.shape[:2])
        np.add.at(t, (ty, tx), step * tk * tw)
        np.add.at(m, (sy, sx), sw)
        ax, a0, a1, c0, c1, face, d = flight
        stone = stoneness(rgb) if rgb is not None else np.ones(relief.shape[:2])
        box = np.zeros(relief.shape[:2], bool)
        if ax == 'y':
            box[a0:a1 + 8, c0:c1] = True
        else:
            box[c0:c1, a0 - 8:a1] = True
        taper = TAPER_OF.get(name)
        if taper:
            cross = np.arange(relief.shape[1] if ax == 'y' else relief.shape[0])
            ramp = np.clip(np.minimum(cross - c0 + 1, c1 - cross) / taper, 0, 1)
            stone = stone * (ramp[None, :] if ax == 'y' else ramp[:, None])
        stripw = tilt * np.minimum(m, 1) * stone
        treadw = t * stone
        touch = box & ((stripw + treadw) > 0)
        ys, xs = np.nonzero(touch)
        if not len(ys):
            continue
        n = relief[ys, xs].astype(float) / 255 * 2 - 1
        keep = 1 - np.minimum(1, OVERRIDE * m[ys, xs] * stone[ys, xs])
        dv = np.array(d)
        n[:, 0] = n[:, 0] * keep + stripw[ys, xs] * dv[0] + treadw[ys, xs] * TREAD_DIR[0]
        n[:, 1] = n[:, 1] * keep + stripw[ys, xs] * dv[1] + treadw[ys, xs] * TREAD_DIR[1]
        n /= np.linalg.norm(n, axis=1, keepdims=True)
        out[ys, xs] = np.rint((n * 0.5 + 0.5) * 255).astype(np.uint8)
    return out


def check_base(tiles, manifest):
    """Refuse a base that is not the land the manifest names (once the manifest holds the relief's own output, give the tool the manifest from before it: `git show origin/develop:game/painted/valley-v1.json`, so a result is never stacked on itself): every ground and ground-n tile's sha256 must equal its manifest entry (a relief written over an older plate would take later work out of the land)."""
    want = {f['path']: f['sha256'] for f in json.load(open(manifest))['files']}
    bad = []
    for name in ('ground', 'ground-n'):
        for ux in range(GRID[0]):
            for uy in range(GRID[1]):
                rel = f'tiles/{name}-{ux}-{uy}.webp'
                have = hashlib.sha256(open(f'{tiles}/{name}-{ux}-{uy}.webp', 'rb').read()).hexdigest()
                if want.get(rel) != have:
                    bad.append(rel)
    return bad


def save_changed(before, after, name, out):
    written = []
    for ux in range(GRID[0]):
        for uy in range(GRID[1]):
            cut = np.s_[uy * UNIT_H:(uy + 1) * UNIT_H, ux * UNIT_W:(ux + 1) * UNIT_W]
            if (before[cut] != after[cut]).any():
                f = f'{name}-{ux}-{uy}.webp'
                write_image(after[cut], f'{out}/{f}', lossless=True, quality=100, method=4)
                written.append(f)
    return written


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--tiles', required=True)
    ap.add_argument('--out')
    ap.add_argument('--manifest', help="the land's manifest (game/painted/<scene>.json): the base tiles must match its sha256 values, or nothing is written")
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--tilt', type=float, default=TILT)
    ap.add_argument('--depth', type=int, default=DEPTH)
    ap.add_argument('--step', type=float, default=STEP)
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    if a.manifest:
        bad = check_base(a.tiles, a.manifest)
        if bad:
            print('the base is not the land the manifest names: ' + ', '.join(bad), file=sys.stderr)
            return 1
    elif not a.check:
        ap.error('--manifest is needed to write (it refuses a base that is not the manifest\'s land)')
    day, rel = load(a.tiles, 'ground'), load(a.tiles, 'ground-n')
    pl = luma(day.astype(float))
    if a.check:
        for name, fl in FLIGHTS.items():
            (ys, xs, ws), (ty, tx, tk, tw) = flight_parts(pl, fl, a.depth, THR_OF.get(name, THR), name in SEGMENTED)
            print(f'{name}: {len(ys)} px of shade, {len(ty)} px of tread in {int(tk.max()) + 1 if len(tk) else 0} steps')
        return 0
    if not a.out:
        ap.error('--out is needed')
    os.makedirs(a.out, exist_ok=True)
    after = apply(rel, pl, a.tilt, a.depth, set(filter(None, a.only.split(','))), a.step, day)
    for f in save_changed(rel, after, 'ground-n', a.out):
        print(f)
    print(f'{int((after != rel).any(axis=-1).sum())} px changed')
    return 0


if __name__ == '__main__':
    sys.exit(main())
