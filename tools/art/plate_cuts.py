#!/usr/bin/env python3
"""Find and mend straight cuts in a painted land's ground plate, from the plate's own pixels (no AI, no repaint).

  python3 tools/art/plate_cuts.py --tiles <scene>/tiles --check            exit 1 and one line per straight cut, 0 when there is none
  python3 tools/art/plate_cuts.py --tiles <scene>/tiles --out <dir> --mend  write the files the mend changes (ground, relief, water, meadow)

A straight cut is a seam a patch left in the plate: along one row or one column the colour steps (Lab distance between the 3 px on each
side, CUT['step'] or more) over CUT['run'] px or more in a row, and the step stands out against every parallel line 4 to 10 px away by
CUT['lone'] times. A drawn edge (a shoreline, a slab, a cliff) wanders or comes with texture beside it; on the valley-v1 plate this
reading finds the one cut below and nothing else (shorelines, paving edges and the plate's own border measured and passed by eye, 08.12).

The cut it was written for (valley-v1, the camp's river bank, scene px column 668, rows about 740 to 860, with a step of the water line at
row 860): a hole in the plate was filled with the raw ground layer by its object's box plus a 12 px feather (the oak at 680,755, 77 x 94:
DECISIONS 2026-12-01), and the raw ground there is grass where the painting has a sand bank, and its shore sits some 20 px further east
than the painting's. The mend (CAMP): the water slides east by a smooth ramp, so the upper water line meets the lower one, and along the
new line lies a stretch of the same bank from just above (water's foam, sand, the first grass), mirrored and then moved down, never
stretched. Every pixel comes from the same plate. The relief (ground-n) takes the same mapping, and so do the still water's baked field,
base and tone, so its moving light follows the new line, and the meadow
mask, so no grass blade grows on the new sand. Pixels outside the mend's box are written back unchanged, and only the tiles
whose pixels changed are written.
Needs numpy and Pillow (tools/requirements-art.txt); the tiles are lossless WebP.
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plate_soften import GRID, UNIT_H, UNIT_W, lab, load  # noqa: E402

CUT = {'step': 12.0, 'run': 32, 'lone': 1.8, 'near': 4, 'far': 10, 'band': 3}

# the camp's mend, in scene px (valley-v1)
CAMP = {
    'y0': 738,          # first row replaced: above the patch's box, where the painting is whole
    'y1': 934,          # one past the last row replaced: below it the lower shore and its sand are the painting's again
    'donor': 640,       # rows donor..y0 of the same bank are whole painted shore, and are the source for the rows below y0, never stretched:
    'shift': 176,       # first mirrored (row y0 continues exactly), then the same rows again moved `shift` px down
    'over': (808, 834), # rows over which the mirrored copy crosses into the moved one
    'bottom': 673.0,    # x of the water's edge of the lower shore where the upper one meets it
    'ease': (752, 884), # rows over which the water's edge moves from where the painting leaves it to `bottom`
    'join': (872, 900), # rows over which the line goes over to the lower shore's own water line
    'fade': 48,         # px east of the slide's start over which the water's slide grows from nothing
    'west': (16, 6),    # the donor's bank fades in from `west[0]` to `west[1]` px left of the water's edge
    'east': (30, 40),   # and out from `east[0]` to `east[1]` px right of it: the sand strip, as wide as the beach above
    'wander': (5.0, 2.5),
    'seed': 8,
    'tail': 20,         # rows over which it fades out above y1
}

def steps(L, axis):
    """The Lab step across every line along `axis` (0: rows, a line between y and y+1; 1: columns), band px each side, as [line, along]."""
    b = CUT['band']
    a = np.moveaxis(L, axis, 0)
    c = np.cumsum(np.pad(a, ((1, 0), (0, 0), (0, 0))), axis=0)
    n = a.shape[0]
    before = (c[b:n - b + 1] - c[0:n - 2 * b + 1]) / b
    after = (c[2 * b:n + 1] - c[b:n - b + 1]) / b
    return np.linalg.norm(before - after, axis=-1), b - 1


def lone(s):
    side = np.zeros_like(s)
    for k in range(CUT['near'], CUT['far'] + 1):
        side = np.maximum(side, np.roll(s, k, 0))
        side = np.maximum(side, np.roll(s, -k, 0))
    return s >= np.maximum(CUT['step'], CUT['lone'] * side)


def cuts(rgb, size=None, margin=6):
    """Every straight cut in a plate: (kind, line, start, end, mean step); `kind` is 'col' or 'row', `line` the last px before the cut.
    `size` (w, h) is the scene's own size when the tiles are padded past it: its border is not a cut."""
    if size:
        rgb = rgb[:size[1], :size[0]]
    L = lab(rgb)
    out = []
    for axis, kind in ((1, 'col'), (0, 'row')):
        s, off = steps(L, axis)
        m = lone(s)
        n_lines = m.shape[0]
        for i in range(n_lines):
            line = i + off
            if line < margin or line >= L.shape[axis] - margin:
                continue    # the plate's own border is not a cut
            d = np.diff(np.concatenate([[0], m[i].astype(np.int8), [0]]))
            for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]):
                if b - a >= CUT['run']:
                    out.append((kind, int(line), int(a), int(b), round(float(s[i, a:b].mean()), 1)))
    return out


def smooth_noise(n, sigma, rng):
    """A smooth random curve of length n, std 1, by a Gaussian blur of white noise."""
    w = rng.standard_normal(n + 6 * int(sigma) + 2)
    k = np.exp(-0.5 * (np.arange(-3 * int(sigma), 3 * int(sigma) + 1) / sigma) ** 2)
    c = np.convolve(w, k / k.sum(), mode='valid')[:n]
    return (c - c.mean()) / (c.std() + 1e-9)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def is_water(rgb):
    return rgb[..., 2].astype(int) > rgb[..., 0].astype(int) + 40


def water_edge(day, rows, x0=600, x1=720):
    """x of the first px that is not water, per row, eastward from x0 (which lies in the water), smoothed over 9 rows."""
    dry = ~is_water(day[:, x0:x1])
    first = np.array([x0 + int(np.argmax(dry[y])) for y in range(rows[0] - 4, rows[1] + 4)], float)
    return np.convolve(first, np.ones(9) / 9, mode='valid')


def camp_map(day, p=CAMP):
    """The mend as two moves read off the day plate, inside the box (y0, y1, x0, x1): `slide`, the source x per px of the water pushed
    east (same row) so the upper water meets the lower; then the donor's bank (source row, source x, weight 0..1) laid along the new
    water line."""
    y0, y1, lo = p['y0'], p['y1'], p['donor']
    ys = np.arange(y0, y1)
    edge = water_edge(day, (lo, p['y1'] - p['shift'] + 1))  # the donor's water line, by row from `lo`
    here = water_edge(day, (y0, y1))                        # the painting's line in the rows replaced
    top = float(edge[y0 - lo])
    a, b = p['ease']
    ramp = top + (p['bottom'] - top) * smooth((ys - a) / (b - a))
    j = smooth((ys - p['join'][0]) / (p['join'][1] - p['join'][0]))
    line = ramp * (1 - j) + here * j
    # two copies of the donor, each laid along the new line by the slow part of its water line, so its own wiggle stays
    rows = (np.maximum(2 * y0 - ys, lo), np.maximum(ys - p['shift'], lo))
    k = np.ones(21) / 21
    slow = np.convolve(np.pad(edge, 10, mode='edge'), k, mode='valid')
    moves = [(line - np.interp(r, np.arange(lo, lo + len(edge)), slow)) * smooth((ys - y0) / 14.0) for r in rows]
    cross = smooth((ys - p['over'][0]) / (p['over'][1] - p['over'][0]))
    w0, w1 = p['west']
    e0, e1 = p['east']
    push = np.clip(line - here, 0, None)
    x0 = int(line.min()) - w0 - p['fade'] - int(push.max()) - 1
    x1 = int(np.ceil(line.max())) + e1 + 1
    xs = np.arange(x0, x1)[None, :]
    slide = xs - push[:, None] * smooth((xs - x0) / p['fade'])
    rel = xs - line[:, None]
    # the sand's landward edge wanders like the bank's own, over a few px, so it neither runs straight nor fades like paint spray
    rng = np.random.default_rng(p['seed'])
    wander = p['wander'][0] * smooth_noise(len(ys), 6.0, rng) + p['wander'][1] * smooth_noise(len(ys), 1.5, rng)
    weight = smooth((rel + w0) / (w0 - w1)) * (1 - smooth((rel - wander[:, None] - e0) / (e1 - e0)))
    weight *= (1 - smooth((ys - (y1 - 1 - p['tail'])) / p['tail']))[:, None]
    # east of the new line the slide stops: what the donor does not cover there stays as it was
    slide = np.where(rel > 0, xs + 0.0, slide)
    copies = [(rows[0].astype(float), xs - moves[0][:, None], 1.0 - cross, True), (rows[1].astype(float), xs - moves[1][:, None], cross, False)]
    return (y0, y1, x0, x1), slide, copies, weight


def sample(a, src_y, src_x):
    """a[src_y, src_x] bilinear, src_y per row and src_x per px."""
    yf = np.floor(src_y).astype(int)
    xf = np.floor(src_x).astype(int)
    fy = (src_y - yf)[:, None, None]
    fx = (src_x - xf)[..., None]
    top = a[yf[:, None], xf] * (1 - fx) + a[yf[:, None], xf + 1] * fx
    bottom = a[yf[:, None] + 1, xf] * (1 - fx) + a[yf[:, None] + 1, xf + 1] * fx
    return top * (1 - fy) + bottom * fy


def apply_map(arr, box, slide, copies, weight, relief=False):
    """`relief`: arr is the normal map; a mirrored copy's up-down slope (green) turns over."""
    y0, y1, x0, x1 = box
    out = arr.copy()
    a = arr.astype(np.float64)
    pushed = sample(a, np.arange(y0, y1).astype(float), slide)
    bank = np.zeros_like(pushed)
    for src_y, src_x, share, mirrored in copies:
        part = sample(a, src_y, src_x)
        if relief and mirrored:
            part[..., 1] = 255 - part[..., 1]
        bank += part * share[:, None, None]
    k = weight[..., None]
    out[y0:y1, x0:x1] = np.clip(np.rint(bank * k + pushed * (1 - k)), 0, 255).astype(np.uint8)
    return out


def mend(day, night):
    m = camp_map(day)
    return apply_map(day, *m), apply_map(night, *m, relief=True)


ART = 4                                      # scene px per cell of the baked water field and its base (game/src/waterfield.ts)
LUMA = np.array([0.2126, 0.7152, 0.0722])


def shore_distance(water, ys, xs, reach=64):
    """The field's red channel (game/src/waterfield.ts fieldPixels) over cells ys x xs: four times the distance to the nearest dry cell."""
    out = np.zeros((len(ys), len(xs)), np.int64)
    y0, x0 = max(0, ys[0] - reach), max(0, xs[0] - reach)
    dry = np.argwhere(~water[y0:ys[-1] + reach + 1, x0:xs[-1] + reach + 1]) + [y0, x0]
    for i, y in enumerate(ys):
        near = dry[np.abs(dry[:, 0] - y) <= reach]
        for j, x in enumerate(xs):
            if water[y, x]:
                d = ((near - [y, x]) ** 2).sum(1).min() if len(near) else reach * reach
                out[i, j] = min(255, int(round(4 * float(np.sqrt(d)))))
    return out


def mend_water(m, mended_day, field, base):
    """The still water's baked field and base (RGBA, one px per ART x ART scene px) after the mend `m`, so the water's moving light follows
    the new line: the water mask is moved with the same mapping, the distance to the shore is counted again where the mask changed, and the
    painting's brightness is read from the mended ground."""
    box, _, _, _ = m
    h, w = field.shape[:2]
    old = field[..., 3] > 0
    full = np.zeros(mended_day.shape, np.uint8)
    full[:h * ART, :w * ART] = np.repeat(np.repeat(old, ART, 0), ART, 1)[..., None] * 255
    moved = apply_map(full, *m)[:h * ART, :w * ART, 0].reshape(h, ART, w, ART).mean((1, 3)) >= 127.5
    ys = np.arange(box[0] // ART, -(-box[1] // ART))
    xs = np.arange(box[2] // ART, -(-box[3] // ART))
    water = old.copy()
    water[np.ix_(ys, xs)] = moved[np.ix_(ys, xs)]
    out = field.copy()
    for y in ys:                              # a cell that turned wet takes the distance to standing things from the water west of it
        for x in xs:
            if water[y, x] and not old[y, x]:
                west = np.nonzero(old[y, :x])[0]
                out[y, x, 1] = field[y, west[-1], 1] if len(west) else 255
    wide_y = np.arange(max(0, ys[0] - 24), min(h, ys[-1] + 25))
    wide_x = np.arange(max(0, xs[0] - 24), min(w, xs[-1] + 25))
    before, after = shore_distance(old, wide_y, wide_x), shore_distance(water, wide_y, wide_x)
    area = np.ix_(wide_y, wide_x)
    changed = (before != after) | (old[area] != water[area])
    part = out[area]
    part[..., 0] = np.where(changed, after, part[..., 0])
    part[..., 2] = np.where(changed, np.minimum(part[..., 0], part[..., 1]), part[..., 2])
    part[..., 3] = np.where(water[area], 255, 0)
    part[~water[area]] = 0
    out[area] = part
    luma = (mended_day[:h * ART, :w * ART] @ LUMA).reshape(h, ART, w, ART).mean((1, 3))
    out_base = base.copy()
    cells = np.ix_(ys, xs)
    out_base[..., 0][cells] = np.rint(luma[cells]).astype(np.uint8)
    return out, out_base


def mend_mask(m, mask):
    """The meadow mask (255 where grass blades may grow) moved with the same mapping, so no blade stands on the new sand or water."""
    moved = apply_map(np.repeat(mask[..., None], 3, -1), *m)[..., 0]
    return np.where(moved == mask, mask, np.where(moved >= 128, 255, 0)).astype(np.uint8)


def load_tiles(tiles, name, mode):
    full = Image.new(mode, (UNIT_W * GRID[0], UNIT_H * GRID[1]))
    for ux in range(GRID[0]):
        for uy in range(GRID[1]):
            full.paste(Image.open(f'{tiles}/{name}-{ux}-{uy}.png').convert(mode), (ux * UNIT_W, uy * UNIT_H))
    return np.array(full)


def save_changed(before, after, name, ext, out):
    """Write only the units whose px changed, so every other tile keeps its bytes and its place in the manifest."""
    written = []
    for ux in range(GRID[0]):
        for uy in range(GRID[1]):
            cut = np.s_[uy * UNIT_H:(uy + 1) * UNIT_H, ux * UNIT_W:(ux + 1) * UNIT_W]
            if (before[cut] != after[cut]).any():
                f = f'{name}-{ux}-{uy}.{ext}'
                Image.fromarray(after[cut]).save(f'{out}/{f}', lossless=True, quality=100, method=4, optimize=True)
                written.append(f)
    return written


def has_camp_cut(day, p=CAMP):
    """Whether the plate still holds the cut the mend was written for: a second mend of a mended plate would warp the bank again."""
    x, y0, y1 = 668, p['y0'], p['y1']
    return any(c[0] == 'col' and abs(c[1] - x) <= 2 and c[3] > y0 and c[2] < y1 for c in cuts(day))


def write_mend(tiles, out):
    """Every file the mend changes, into `out` under its own name; returns their names."""
    day, night = load(tiles, 'ground'), load(tiles, 'ground-n')
    if not has_camp_cut(day):
        return [], day
    m = camp_map(day)
    d2, n2 = apply_map(day, *m), apply_map(night, *m, relief=True)
    written = save_changed(day, d2, 'ground', 'webp', out) + save_changed(night, n2, 'ground-n', 'webp', out)
    if os.path.exists(f'{tiles}/still-field.png'):
        field, base = (np.array(Image.open(f'{tiles}/still-{k}.png').convert('RGBA')) for k in ('field', 'base'))
        f2, b2 = mend_water(m, d2, field, base)
        for k, a, b in (('field', field, f2), ('base', base, b2)):
            if (a != b).any():
                Image.fromarray(b).save(f'{out}/still-{k}.png', optimize=True)
                written.append(f'still-{k}.png')
        tone = load_tiles(tiles, 'still-tone', 'RGBA')
        t2 = tone.copy()
        t2[..., :3] = apply_map(tone[..., :3], *m)
        written += save_changed(tone, t2, 'still-tone', 'png', out)
    if os.path.exists(f'{tiles}/grass-0-0.png'):
        mask = load_tiles(tiles, 'grass', 'L')
        written += save_changed(mask, mend_mask(m, mask), 'grass', 'png', out)
    return written, d2


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--tiles', required=True, help="the scene's tiles folder (ground-*, ground-n-*)")
    ap.add_argument('--check', action='store_true', help='list the straight cuts of the ground plate; exit 1 when there is one')
    ap.add_argument('--mend', action='store_true', help='write the mended ground and relief tiles to --out')
    ap.add_argument('--out', help='where the mended tiles are written')
    a = ap.parse_args()
    scene = os.path.join(a.tiles, '..', 'scene.json')
    size = None
    if os.path.exists(scene):
        with open(scene) as f:
            sc = json.load(f)
        size = (int(sc['width']), int(sc['height']))
    if a.mend:
        if not a.out:
            ap.error('--mend needs --out')
        os.makedirs(a.out, exist_ok=True)
        written, day = write_mend(a.tiles, a.out)
        print('mended: ' + ' '.join(written) if written else 'nothing to mend: the camp cut is not in this plate')
    else:
        day = load(a.tiles, 'ground')
    if a.check or a.mend:
        found = cuts(day, size)
        for c in found:
            print(f'straight cut: {c[0]} {c[1]}, {c[2]} to {c[3]} ({c[3] - c[2]} px), mean step {c[4]}')
        print(f'{len(found)} straight cut(s) in the ground plate')
        if a.check and found:
            sys.exit(1)


if __name__ == '__main__':
    main()
