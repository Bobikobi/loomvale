#!/usr/bin/env python3
"""straight_edges.py: a built piece of a painted land cut along a straight line through the ground. A check only: it measures, it never cuts or mends.

A painted land's pieces are cut out of one painting. Where the cut ran a ruled line through the ground in front of a house or a ruin, the piece keeps a band
of grass, path or paving above a level bottom edge: in the game the blades stop and the light changes along a straight line (the owner, 14.12; his order of
13.12 for a systematic check, so a re-cut or a new land cannot bring it back).

The measure, per built piece (house, hut, stall, well, arch, ruin, terrace):
  stretch  the longest near-level run of the piece's bottom outline with no ink at the edge: columns side by side, gaps up to 3 columns, each column's lowest
           piece row within 2 of the run's median row, and no pixel darker than INK_L (Lab L) in the rows just above, at and below that column's lowest row
  share    of the piece's own pixels in the 8 rows above the run, the part that matches the plate's ground 4 to 30 rows below it (Lab distance under MATCH)
A piece fails when its stretch is at least MIN_RUN art px AND its share is at least SHARE (the manager's line of 14.12, OPEN: read from the 15 real cuts
against 14 built bases on the valley; a base, a plinth or a stall counter ends on a straight line too, but what sits above it is the thing itself).

A run the manager has looked at and called a built base is listed in straight_edges.exceptions.json, per scene id, by the piece's id (the land's
<scene>.pieces.json), with the run as it was called (px, x0, x1, row), the call and its date. It holds only while the piece's run is exactly that run, so a
changed cut is looked at again; an exception that matches no failing piece fails too.

    python3 tools/art/straight_edges.py --scene <painted scene folder> --pieces <scene>.pieces.json [--check]
            a fetched land as the game loads it (scene.json and its tiles); one line a built piece, exit 1 on a failing piece or an unused exception
    python3 tools/art/straight_edges.py --folder <dir> [--check]
            a flat folder: scene.json (objects with sx, sy on objects.png), objects.png and ground.png; no exceptions

Needs numpy and Pillow (tools/requirements-art.txt); the tiles are lossless WebP.
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

INK_L = 26.0
MIN_RUN = 12
SHARE = 0.55
MATCH = 8.0
ABOVE = 8
BELOW = (4, 30)
BUILT = ('house', 'hut', 'stall', 'well', 'arch', 'ruin', 'terrace')
FIELDS = ('run', 'call', 'date')
EXCEPTIONS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'straight_edges.exceptions.json')


def lab(rgb):
    """CIE Lab (D65) of sRGB uint8 pixels, the standard formulae."""
    c = np.asarray(rgb, np.float64) / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.412453, 0.357580, 0.180423], [0.212671, 0.715160, 0.072169], [0.019334, 0.119193, 0.950227]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16.0 / 116.0)
    L = np.where(xyz[..., 1] > 0.008856, 116.0 * np.cbrt(xyz[..., 1]) - 16.0, 903.3 * xyz[..., 1])
    return np.stack([L, 500.0 * (f[..., 0] - f[..., 1]), 200.0 * (f[..., 1] - f[..., 2])], -1)


def clip(o, crop, H, W):
    """(the piece's RGBA crop clipped to the land, its corner (ax, ay))."""
    x0, y0 = o['x0'], o['y0']
    ax, ay, bx, by = max(0, x0), max(0, y0), min(W, x0 + o['w']), min(H, y0 + o['h'])
    return crop[ay - y0:by - y0, ax - x0:bx - x0], (ax, ay)


def composite(objects, crops, ground):
    """The land as drawn: the plate with every piece laid on it in foot order."""
    H, W = ground.shape[:2]
    paint = ground.copy()
    for k in sorted(range(len(objects)), key=lambda k: objects[k]['fy']):
        part, (ax, ay) = clip(objects[k], crops[k], H, W)
        m = part[..., 3] >= 128
        paint[ay:ay + part.shape[0], ax:ax + part.shape[1]][m] = part[..., :3][m]
    return paint


def stretch(alpha, corner, L):
    """Longest near-level inkless run of the bottom outline: (px, x0, x1, row) in land px; (0, 0, 0, 0) when none."""
    ax, ay = corner
    H = L.shape[0]
    prof = []
    for u in np.nonzero(alpha.any(0))[0]:
        v = np.nonzero(alpha[:, u])[0].max()
        x, y = ax + int(u), ay + int(v)
        prof.append((x, y, bool(L[max(0, y - 1):min(H, y + 2), x].min() >= INK_L)))
    best = (0, 0, 0, 0)
    for a in range(len(prof)):
        if not prof[a][2]: continue
        rows, last, gap = [prof[a][1]], a, 0
        for b in range(a + 1, len(prof)):
            x, y, ok = prof[b]
            if ok and abs(y - np.median(rows)) <= 2 and x - prof[b - 1][0] == 1:
                rows.append(y); last = b; gap = 0
            else:
                gap += 1
                if gap > 3: break
        if len(rows) > best[0]: best = (len(rows), prof[a][0], prof[last][0], int(np.median(rows)))
    return best


def share(part, corner, run, ground_lab):
    """The part of the piece's pixels in the ABOVE rows over the run that match the plate's ground BELOW it."""
    n, x0, x1, row = run
    if not n: return 0.0
    ax, ay = corner
    H = ground_lab.shape[0]
    alpha = part[..., 3] >= 128
    bg = ground_lab[min(H - 2, row + BELOW[0]):min(H, row + BELOW[1]), x0:x1 + 1].reshape(-1, 3)
    if not len(bg): return 0.0
    bg = bg[::max(1, len(bg) // 1500)]
    px = []
    for x in range(x0, x1 + 1):
        u = x - ax
        ys = np.nonzero(alpha[:, u])[0]
        if not len(ys): continue
        v = ys.max()
        px += [part[k, u, :3] for k in range(max(0, v - ABOVE + 1), v + 1) if alpha[k, u]]
    if not px: return 0.0
    px = lab(np.array(px, np.uint8)[None])[0]
    d = np.sqrt(((px[:, None] - bg[None]) ** 2).sum(-1)).min(1)
    return float((d < MATCH).mean())


def measure(objects, crops, ground):
    """[(i, kind, px, x0, x1, row, share, fails)] for every built piece; `crops[k]` is object k's RGBA picture, `ground` the plate (RGB)."""
    H, W = ground.shape[:2]
    L = lab(composite(objects, crops, ground))[..., 0]
    glab = lab(ground)
    out = []
    for k, o in enumerate(objects):
        if o['kind'] not in BUILT: continue
        part, corner = clip(o, crops[k], H, W)
        if not part.size: continue
        run = stretch(part[..., 3] >= 128, corner, L)
        s = share(part, corner, run, glab) if run[0] >= MIN_RUN else 0.0
        out.append((o.get('i', k), o['kind']) + tuple(run) + (round(s, 2), bool(run[0] >= MIN_RUN and s >= SHARE)))
    return out


def read_scene(folder):
    """(scene, crops, ground) of a fetched painted land: the ground from its tiles, each piece's picture from its unit's object sheet."""
    scene = json.load(open(os.path.join(folder, 'scene.json')))
    t = scene['tiles']
    W, H = scene['width'], scene['height']
    ground = np.zeros((H, W, 3), np.uint8)
    sheets = []
    for u in t['units']:
        files = {lay['name']: lay['file'] for lay in u['layers']}
        g = np.array(Image.open(os.path.join(folder, files['ground'])).convert('RGB'))
        h, w = min(u['h'], H - u['y'], g.shape[0]), min(u['w'], W - u['x'], g.shape[1])
        ground[u['y']:u['y'] + h, u['x']:u['x'] + w] = g[:h, :w]
        sheets.append(np.array(Image.open(os.path.join(folder, files['objects'])).convert('RGBA')))
    crops = []
    for o, (ui, sx, sy) in zip(scene['objects'], t['pieces']):
        crops.append(sheets[ui][sy:sy + o['h'], sx:sx + o['w']])
    return scene, crops, ground


def read_folder(folder):
    """(scene, crops, ground) of a flat folder: scene.json, objects.png (each object at sx, sy) and ground.png."""
    scene = json.load(open(os.path.join(folder, 'scene.json')))
    sheet = np.array(Image.open(os.path.join(folder, 'objects.png')).convert('RGBA'))
    ground = np.array(Image.open(os.path.join(folder, 'ground.png')).convert('RGB'))
    return scene, [sheet[o['sy']:o['sy'] + o['h'], o['sx']:o['sx'] + o['w']] for o in scene['objects']], ground


def exceptions(scene_id, path=EXCEPTIONS):
    """{piece id: exception} for the scene; every exception carries FIELDS."""
    if not os.path.exists(path): return {}
    listed = json.load(open(path)).get(scene_id, {})
    for pid, e in listed.items():
        missing = [f for f in FIELDS if not e.get(f)]
        if missing: raise SystemExit('straight_edges.exceptions.json: %s %s lacks %s' % (scene_id, pid, ', '.join(missing)))
    return listed


def check(rows, ids, scene_id, path=EXCEPTIONS):
    """(failing, excused, unused): failing and excused rows of `measure`, and the listed piece ids that match no failing piece. `ids` maps a scene number to its piece id."""
    listed = exceptions(scene_id, path) if ids else {}
    failing, excused, used = [], [], set()
    for r in rows:
        if not r[7]: continue
        pid = ids.get(str(r[0])) if ids else None
        e = listed.get(pid) if pid else None
        if e and list(e['run']) == list(r[2:6]): excused.append(r); used.add(pid)
        else: failing.append(r)
    return failing, excused, sorted(set(listed) - used)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--scene'); ap.add_argument('--pieces'); ap.add_argument('--folder'); ap.add_argument('--check', action='store_true')
    a = ap.parse_args(argv)
    if bool(a.scene) == bool(a.folder): ap.error('give --scene (with --pieces) or --folder')
    if a.scene:
        scene, crops, ground = read_scene(a.scene)
        ids = json.load(open(a.pieces))['pieces'] if a.pieces else {}
    else:
        scene, crops, ground = read_folder(a.folder); ids = {}
    rows = measure(scene['objects'], crops, ground)
    failing, excused, unused = check(rows, ids, scene.get('id'))
    if not a.check:
        for r in rows: print('%4d %-8s run %3d px x %d-%d row %d share %.2f%s' % (r[0], r[1], r[2], r[3], r[4], r[5], r[6], '  FAILS' if r[7] else ''))
    for r in excused: print('excused: %s #%d run %d px x %d-%d row %d, share %.2f (straight_edges.exceptions.json)' % (r[1], r[0], r[2], r[3], r[4], r[5], r[6]))
    for r in failing: print('straight cut: %s #%d keeps ground above a straight cut: run %d px x %d-%d row %d, share %.2f' % (r[1], r[0], r[2], r[3], r[4], r[5], r[6]))
    for p in unused: print('unused exception: %s matches no failing piece' % p)
    print('%d straight cut(s) over ground, %d excused, %d unused exception(s), %d built pieces' % (len(failing), len(excused), len(unused), len(rows)))
    return 1 if failing or unused else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
