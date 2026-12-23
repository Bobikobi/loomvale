#!/usr/bin/env python3
"""Soften two kinds of hard edge on a painted land's ground plate, from the plate's own pixels (no AI, no repaint).

  python3 tools/art/plate_soften.py --tiles <scene>/tiles --out <dir> [--metric]
  python3 tools/art/plate_soften.py --tiles <scene>/tiles --out <dir> --feet [--seed N]

The valley-v1 plate (DECISIONS 2026-12-07, tracker issue #1180) had, in the fix desk's 13:24 frame of 05.12 (art px 928,716 to 1568,1076):
  1. two pale slabs (paving remnants) with a cut-out outline against the grass;
  2. dark-grass masses and light clearings whose contours are one hard step (a camouflage look).
Two passes, both only inside that frame, and the ground and the night ground get the same choices:
  - overgrow: a slab pixel within R px of the slab's rim is replaced by a grass pixel of the same plate, nearby outside the slab, with a probability that falls from the rim inward;
  - feather: along each thin hard contour between two grass areas (Lab step of 12 or more across 4 px bands, straight over 12 px) the low frequencies are blurred over +-7 px and the high
    frequencies (the grass texture) are kept as drawn, fading out over the 32 px inside the frame's border so no seam stands where it ends.
Every pixel outside the frame is written back unchanged. Needs numpy and Pillow (tools/requirements-art.txt); the tiles are lossless WebP.

--metric prints the thin hard edge count (Lab step of T or more, T = 12, 16, 20) before and after, whole plate, frame, slab box and outside the frame (the last two must not rise).
"""
import argparse
import os

import numpy as np
from PIL import Image

UNIT_W, UNIT_H = 1280, 896
GRID = (2, 2)
SLAB_BOX = (1100, 890, 1320, 1010)   # x0, y0, x1, y1 in scene art px
WIN = (928, 716, 1568, 1076)


# ---------- colour ----------
_M = np.array([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]])
_WHITE = np.array([0.95047, 1, 1.08883])


def lab(rgb):
    c = rgb.astype(np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xyz = c @ _M.T / _WHITE
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def lab2rgb(L):
    fy = (L[..., 0] + 16) / 116
    f = np.stack([fy + L[..., 1] / 500, fy, fy - L[..., 2] / 200], -1)
    xyz = np.where(f ** 3 > 216 / 24389, f ** 3, (116 * f - 16) * 27 / 24389) * _WHITE
    c = np.clip(xyz @ np.linalg.inv(_M).T, 0, 1)
    s = np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055)
    return np.clip(np.rint(s * 255), 0, 255).astype(np.uint8)


# ---------- small image operations ----------
def box(a, k, axis):
    """mean over a window of k along an axis (edge-padded, same size)"""
    pad = [(0, 0)] * a.ndim
    left = k // 2
    pad[axis] = (left, k - 1 - left)
    c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis)
    c = np.concatenate([np.zeros_like(np.take(c, [0], axis=axis)), c], axis=axis)
    n = a.shape[axis]
    return (np.take(c, range(k, k + n), axis=axis) - np.take(c, range(0, n), axis=axis)) / k


def box2(a, k):
    return box(box(a, k, 0), k, 1)


def erode(m):
    p = np.pad(m, 1, constant_values=False)
    return m & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]


def dilate(m):
    p = np.pad(m, 1, constant_values=False)
    return m | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]


def components(m, minsize):
    h, w = m.shape
    seen = np.zeros((h, w), bool)
    out = []
    for y in range(h):
        for x in range(w):
            if m[y, x] and not seen[y, x]:
                seen[y, x] = True
                stack, pts = [(y, x)], []
                while stack:
                    cy, cx = stack.pop()
                    pts.append((cy, cx))
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
                if len(pts) >= minsize:
                    out.append(np.array(pts))
    return out


# ---------- the measure ----------
def hard_edges(L, run=12, w=4, T=14):
    """thin straight hard edges: the Lab step across a w px band each side, averaged over `run` px along the edge, kept where it is a local maximum across the edge"""
    def step(axis):
        along = box(L, run, 1 - axis)
        side = box(along, w, axis)
        off = w // 2 + 1
        return np.linalg.norm(np.roll(side, -off, axis) - np.roll(side, off, axis), axis=-1)
    h, v = step(0), step(1)
    nh = (h >= T) & (h >= np.roll(h, 1, 0)) & (h > np.roll(h, -1, 0))
    nv = (v >= T) & (v >= np.roll(v, 1, 1)) & (v > np.roll(v, -1, 1))
    return nh | nv


# ---------- the plate ----------
def load(tiles, prefix):
    full = Image.new('RGB', (UNIT_W * GRID[0], UNIT_H * GRID[1]))
    for ux in range(GRID[0]):
        for uy in range(GRID[1]):
            full.paste(Image.open(f'{tiles}/{prefix}-{ux}-{uy}.webp').convert('RGB'), (ux * UNIT_W, uy * UNIT_H))
    return np.array(full)


def composite(tiles, ground_dir):
    """ground (from ground_dir) with the walls layer over it, as the game's plate"""
    full = Image.new('RGBA', (UNIT_W * GRID[0], UNIT_H * GRID[1]))
    for ux in range(GRID[0]):
        for uy in range(GRID[1]):
            full.alpha_composite(Image.open(f'{ground_dir}/ground-{ux}-{uy}.webp').convert('RGBA'), (ux * UNIT_W, uy * UNIT_H))
            full.alpha_composite(Image.open(f'{tiles}/walls-{ux}-{uy}.webp').convert('RGBA'), (ux * UNIT_W, uy * UNIT_H))
    return np.array(full)[..., :3]


def overgrow_plan(rgb, region, R=4, spacing=6, seed=7, minsize=300):
    """[(y, x, from_y, from_x)]: slab pixels that take a nearby grass pixel's colour, in tufts.

    A tuft is one blob (an ellipse a little taller than wide, the plate's grass clumps are 4 to 8 px) laid on the slab's rim, and every pixel of it is copied from ONE translated place on the
    grass beside the slab, so it carries the plate's own blades as drawn and never stands as a loose dot. Seeds go along the rim every `spacing` px, jittered up to R px inward."""
    x0, y0, x1, y1 = region
    S = box2(lab(rgb[y0:y1, x0:x1]), 3)
    slab = (S[..., 1] > -12) & (S[..., 0] > 52)     # pale and not green
    green = (S[..., 1] < -8) & ~slab
    near_slab = dilate(dilate(slab))
    Lg = lab(rgb[y0:y1, x0:x1])[..., 0]
    H, W = slab.shape
    rng = np.random.default_rng(seed)
    plan, taken = [], np.zeros(slab.shape, bool)
    for pts in components(slab, minsize):
        M = np.zeros(slab.shape, bool)
        M[pts[:, 0], pts[:, 1]] = True
        depth = np.zeros(slab.shape, np.int32)
        cur, d = M.copy(), 0
        while cur.any() and d < R + 1:
            d += 1
            nxt = erode(cur)
            depth[cur & ~nxt] = d
            cur = nxt
        rim = np.argwhere(depth == 1)
        # outward direction of the rim at each point: away from the slab's mass, from a blurred mask
        gy, gx = np.gradient(box2(M.astype(np.float64)[..., None], 9)[..., 0])
        order = rng.permutation(len(rim))
        placed = []
        for i in order:
            y, x = rim[i]
            if any((y - py) ** 2 + (x - px) ** 2 < spacing ** 2 for py, px in placed):
                continue
            placed.append((y, x))
            nrm = np.array([gy[y, x], gx[y, x]])
            nl = np.hypot(*nrm)
            out = nrm / nl if nl > 1e-6 else np.array([-1.0, 0.0])
            out = -out   # gradient points into the slab; out points to the grass
            rx = rng.uniform(2.4, 3.6)
            ry = rx * rng.uniform(1.1, 1.5)
            inward = rng.uniform(0, R - 2)
            cy, cx = y - out[0] * inward, x - out[1] * inward
            yy, xx = np.mgrid[0:H, 0:W]
            blob = (((yy - cy) / ry) ** 2 + ((xx - cx) / rx) ** 2 <= 1) & M & ~taken
            if blob.sum() < 8:
                continue
            by, bx = np.nonzero(blob)
            # the grass beside this tuft: its own brightness is the one the copy must match (a tuft on the shaded side must not come from the sunlit side)
            ring = green & (np.hypot(yy - cy, xx - cx) <= max(rx, ry) + 6) & ~blob
            if ring.sum() < 6:
                continue
            want = Lg[ring].mean()
            src, best = None, 6.0
            for mag in (7, 9, 11, 13, 15, 18):
                for turn in (0, 25, -25, 50, -50, 80, -80, 120, -120, 180):
                    ang = np.arctan2(out[0], out[1]) + np.radians(turn)
                    dy, dx = int(round(np.sin(ang) * mag)), int(round(np.cos(ang) * mag))
                    sy, sx = by + dy, bx + dx
                    if sy.min() < 1 or sx.min() < 1 or sy.max() >= H - 1 or sx.max() >= W - 1:
                        continue
                    if green[sy, sx].all() and not near_slab[sy, sx].any():
                        d = abs(Lg[sy, sx].mean() - want)
                        if d < best:
                            src, best = (dy, dx), d
            if not src:
                continue
            taken |= blob
            for yb, xb in zip(by, bx):
                plan.append((y0 + yb, x0 + xb, y0 + yb + src[0], x0 + xb + src[1]))
    return plan


def apply_overgrow(rgb, plan):
    out = rgb.copy()
    for y, x, sy, sx in plan:
        out[y, x] = rgb[sy, sx]
    return out


# ---------- growth round a tree's foot on paving ----------
# The roots' line on the ground (painting px, left to right) of the trees that stand on paving, and where the plate's own growth on that paving is copied from (x0, y0, x1, y1).
FEET = {
    'oak-20-22': dict(line=[(1226, 1390), (1231, 1389), (1238, 1397), (1247, 1394), (1256, 1391), (1264, 1394), (1270, 1388)], donors=[(1236, 1418, 1284, 1444), (1354, 1490, 1406, 1544)]),
    'tree-21-23': dict(line=[(1284, 1415), (1290, 1416), (1297, 1415)], donors=[(1236, 1418, 1284, 1444), (1354, 1490, 1406, 1544)]),
    'oak-21-24': dict(line=[(1290, 1516), (1298, 1514), (1304, 1521), (1315, 1518), (1327, 1521), (1333, 1514)], donors=[(1354, 1490, 1406, 1544)]),
}


def feet_plan(rgb, covered, feet=None, seed=11, clump=9, bare=0.35, reach=5):
    """([(y, x, from_y, from_x)], {place: (tufts, px)}): paving px along the roots' line that take the plate's own growth.

    Clumps of 2 to 4 tufts stand along the line about `clump` px apart, `bare` of the places left empty, so no row of equal tufts forms. A clump leans to the darkest px near it, where a joint
    between the slabs is and growth would root. Each tuft is copied from ONE translated place on the RIM of the plate's growth and only its green px are taken, so its edge is the edge the plate drew,
    not an ellipse. `covered` marks px that the walls layer hides: nothing is laid there."""
    H, W = rgb.shape[:2]
    rng = np.random.default_rng(seed)
    plan, report = [], {}
    taken = np.zeros((H, W), bool)
    for name, foot in (feet or FEET).items():
        pool = []
        for x0, y0, x1, y1 in foot['donors']:
            g = box2(lab(rgb[y0:y1, x0:x1]), 3)[..., 1] < -8
            for y, x in np.argwhere(g & ~erode(erode(erode(g)))):
                pool.append((y + y0, x + x0, (x0, y0, g)))
        tufts, px = 0, 0
        if not pool:
            report[name] = (0, 0)
            continue
        pts = np.array(foot['line'], float)
        seg = np.hypot(*np.diff(pts, axis=0).T)
        along = np.concatenate([[0], np.cumsum(seg)])
        s = rng.uniform(0, clump / 2)
        while s < along[-1]:
            cx, cy = np.interp(s, along, pts[:, 0]), np.interp(s, along, pts[:, 1])
            s += clump * rng.uniform(0.6, 1.5)
            if rng.random() < bare:
                continue
            ix, iy = int(round(cx)), int(round(cy))
            near = lab(rgb[iy - 1:iy + reach + 1, ix - 4:ix + 5])[..., 0]
            dy, dx = np.unravel_index(np.argmin(near), near.shape)
            cy, cx = iy - 1 + dy, ix - 4 + dx
            for _ in range(int(rng.integers(2, 5))):
                ty, tx = int(round(cy + rng.normal(0, 1.4))), int(round(cx + rng.normal(0, 3.2)))
                rx, ry = rng.uniform(2.2, 4.2), rng.uniform(1.8, 3.4)
                sy, sx, (gx0, gy0, g) = pool[int(rng.integers(len(pool)))]
                n = 0
                for oy in range(-4, 5):
                    for ox in range(-5, 6):
                        y, x, fy, fx = ty + oy, tx + ox, sy + oy, sx + ox
                        if (oy / ry) ** 2 + (ox / rx) ** 2 > 1 or not (0 <= y < H and 0 <= x < W) or taken[y, x] or covered[y, x]:
                            continue
                        if not (0 <= fy - gy0 < g.shape[0] and 0 <= fx - gx0 < g.shape[1]) or not g[fy - gy0, fx - gx0]:
                            continue
                        plan.append((y, x, fy, fx))
                        taken[y, x] = True
                        n += 1
                tufts, px = tufts + (n > 0), px + n
        report[name] = (tufts, px)
    return plan, report


def feather_weights(rgb, win, T=12, band=6, gmin=0.9, taper=32):
    x0, y0, x1, y1 = win
    m = 16
    X0, Y0, X1, Y1 = max(0, x0 - m), max(0, y0 - m), min(rgb.shape[1], x1 + m), min(rgb.shape[0], y1 + m)
    L = lab(rgb[Y0:Y1, X0:X1])
    grass = (box2(L[..., 1], 3) < -8) & (box2(L[..., 2], 3) > 25)
    e = hard_edges(L, T=T) & (box2(grass.astype(np.float64), 11) >= gmin)   # grass to grass only: never a path, a stone, a wall or a shore
    dist = np.full(e.shape, 99, np.int32)
    cur = e.copy()
    dist[cur] = 0
    for d in range(1, band + 1):
        nxt = dilate(cur)
        dist[nxt & ~cur] = d
        cur = nxt
    w = np.where(dist <= band, 1 - dist / (band + 1.0), 0.0)
    yy, xx = np.mgrid[0:e.shape[0], 0:e.shape[1]]
    dx = np.minimum(xx - (x0 - X0), (x1 - X0 - 1) - xx)
    dy = np.minimum(yy - (y0 - Y0), (y1 - Y0 - 1) - yy)
    edge = np.minimum(dx, dy)
    t = np.clip(edge / float(taper), 0, 1)
    inside = np.where(edge >= 0, t * t * (3 - 2 * t), 0.0)
    full = np.zeros(rgb.shape[:2])
    full[Y0:Y1, X0:X1] = w * inside
    return full, (X0, Y0, X1, Y1)


def apply_feather(rgb, weights, ext, big=15, small=3):
    X0, Y0, X1, Y1 = ext
    L = lab(rgb[Y0:Y1, X0:X1])
    w = weights[Y0:Y1, X0:X1]
    new = L + w[..., None] * (box2(L, big) - box2(L, small))   # the low frequencies spread, the texture stays
    out = rgb.copy()
    part = out[Y0:Y1, X0:X1]
    sel = w > 0
    part[sel] = lab2rgb(new)[sel]
    return out


def soften(day, night):
    plan = overgrow_plan(day, SLAB_BOX)
    day, night = apply_overgrow(day, plan), apply_overgrow(night, plan)
    weights, ext = feather_weights(day, WIN)
    return apply_feather(day, weights, ext), apply_feather(night, weights, ext), len(plan), int((weights > 0).sum())


def save(arr, prefix, out):
    for ux in range(GRID[0]):
        for uy in range(GRID[1]):
            Image.fromarray(arr[uy * UNIT_H:(uy + 1) * UNIT_H, ux * UNIT_W:(ux + 1) * UNIT_W]).save(f'{out}/{prefix}-{ux}-{uy}.webp', lossless=True, quality=100, method=4)


def region(e, b):
    x0, y0, x1, y1 = b
    return int(e[y0:y1, x0:x1].sum())


def metric(tiles, out):
    before, after = composite(tiles, tiles), composite(tiles, out)
    print('plate px changed', int((before != after).any(-1).sum()))
    for T in (12, 16, 20):
        a, b = hard_edges(lab(before), T=T), hard_edges(lab(after), T=T)
        print(f'T={T}: whole {int(a.sum())} -> {int(b.sum())} | frame {region(a, WIN)} -> {region(b, WIN)} | slab box {region(a, SLAB_BOX)} -> {region(b, SLAB_BOX)}'
              f' | outside the frame {int(a.sum()) - region(a, WIN)} -> {int(b.sum()) - region(b, WIN)}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--tiles', required=True, help="the scene's tiles folder (ground-*, ground-n-*, walls-*)")
    ap.add_argument('--out', required=True, help='where the new ground-* and ground-n-* tiles are written')
    ap.add_argument('--metric', action='store_true')
    ap.add_argument('--feet', action='store_true', help='only the growth round the trees that stand on paving (FEET); the plate already carries the two passes above')
    ap.add_argument('--seed', type=int, default=11, help='with --feet: another throw of the same tufts')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    day, night = load(a.tiles, 'ground'), load(a.tiles, 'ground-n')
    if a.feet:
        walls = Image.new('L', (UNIT_W * GRID[0], UNIT_H * GRID[1]))
        for ux in range(GRID[0]):
            for uy in range(GRID[1]):
                walls.paste(Image.open(f'{a.tiles}/walls-{ux}-{uy}.webp').convert('RGBA').getchannel('A'), (ux * UNIT_W, uy * UNIT_H))
        plan, report = feet_plan(day, np.array(walls) > 0, seed=a.seed)
        save(apply_overgrow(day, plan), 'ground', a.out)
        save(apply_overgrow(night, plan), 'ground-n', a.out)
        for name, (tufts, px) in report.items():
            print(f'{name}: {tufts} tufts, {px} px')
        print('tiles touched:', ' '.join(sorted({f'{x // UNIT_W}-{y // UNIT_H}' for y, x, _, _ in plan})))
        return
    day2, night2, swapped, feathered = soften(day, night)
    save(day2, 'ground', a.out)
    save(night2, 'ground-n', a.out)
    print(f'slab pixels given to grass: {swapped}; feathered pixels: {feathered}; day px changed {int((day2 != day).any(-1).sum())}, night {int((night2 != night).any(-1).sum())}')
    if a.metric:
        metric(a.tiles, a.out)


if __name__ == '__main__':
    main()
