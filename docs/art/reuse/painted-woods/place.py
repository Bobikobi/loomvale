"""Where the woods' trees stand (scene px), under the owner's notes of 06.12: trees off the paths, none up toward the town, no bush over a crown.
Seeded and reproducible: python3 place.py PLATE_DIR OUT.json. The plate is a built painted land (game/dist/painted/valley-v1 or the store's copy).
Everything is read from the plate itself (ground colour for the paths, objects' alpha, walls' alpha, trunk feet) and from the kit props' positions in kitprops.txt
(world px, as the game places them on the painted base; scene px = (world - 16) * 4)."""
import json, random, sys
import numpy as np
import woodlib as W

PLATE = sys.argv[1]; OUT = sys.argv[2]
P = W.Plate(PLATE); sc = P.sc
RX0, RX1, RY0, RY1 = 700, 1275, 390, 740      # where a trunk may stand: x west to east, y no farther north than row 390 (the figure's row at the card spot is 410)
BOX = (600, 300, 1700, 830)                   # the part of the scene read (x0, y0, x1, y1)
FIG = (1203, 410)                              # the card spot's figure (feet), kept clear
# whole, clean drawings only (largest connected piece >= 0.99, no stray neighbour's part, read by eye on the contact sheet); `young` is the same drawing reduced
DRAW = {'oak': [106, 212, 255, 184, 248, 288, 349, 356, 388, 455, 421], 'pine': [628, 395]}
AGE = {'young': (0.34, 0.54, 0.50, 0.70), 'mid': (0.62, 0.78, 0.85, 1.0), 'old': (0.92, 1.05, 1.0, 1.0)}   # k for an oak, k for a pine
x0, y0, x1, y1 = BOX; H, Wd = y1 - y0, x1 - x0

g = W.stitch(P, 'ground'); L = W.lab(g[..., :3]); hue = np.degrees(np.arctan2(L[..., 2], L[..., 1])) % 360; C = np.hypot(L[..., 1], L[..., 2])
path_full = (hue > 40) & (hue < 82) & (C > 25) & (L[..., 0] > 40)   # dirt, cobbles and steps of the ground plate (what a trunk must not stand on)
path = path_full[y0:y1, x0:x1]

def paste(mask, a, ox, oy):
    """OR a boolean picture into mask at (ox, oy), clipped; returns the clipped slice's pixels count."""
    h, w = a.shape; ya, yb, xa, xb = max(0, oy), min(H, oy + h), max(0, ox), min(Wd, ox + w)
    if yb <= ya or xb <= xa: return
    mask[ya:yb, xa:xb] |= a[ya - oy:yb - oy, xa - ox:xb - ox]

occ = np.zeros((H, Wd), bool)          # what already stands: the plate's objects, its walls, the kit things' boxes
for i, o in enumerate(sc['objects']):
    if o['x0'] + o['w'] < x0 or o['x0'] > x1 or o['y0'] + o['h'] < y0 or o['y0'] > y1 or o['w'] * o['h'] > 40000: continue
    paste(occ, P.piece(i)[..., 3] >= 128, o['x0'] - x0, o['y0'] - y0)
wl = W.stitch(P, 'walls')[y0:y1, x0:x1, 3] >= 128; occ |= wl
feetm = np.zeros((H, Wd), bool)        # the trunk feet that stand (plate discs) and, below, the woods' own
yy, xx = np.mgrid[0:H, 0:Wd]
def disc(m, cx, cy, rx, ry):
    m |= ((xx - (cx - x0)) / rx) ** 2 + ((yy - (cy - y0)) / ry) ** 2 <= 1
for fx, fy, r in sc.get('feet', []): disc(feetm, fx, fy, r + 2, (r + 2) * 0.5)
bush = np.zeros((H, Wd), bool); kitbox = np.zeros((H, Wd), bool); kitfoot = np.zeros((H, Wd), bool)
for ln in open('kitprops.txt'):
    p = ln.split(); key = p[0]; wx, wy, dw, dh = float(p[1]), float(p[2]), float(p[3]) * 4, float(p[4]) * 4
    sx, sy = (wx - 16) * 4, (wy - 16) * 4
    if not (x0 - 100 < sx < x1 + 100 and y0 - 100 < sy < y1 + 100): continue
    if key.split('/')[1] in ('crossing_mark', 'dig_spot', 'mushroom_patch', 'herb_plant', 'grass_tall', 'reeds'): continue
    bw, bh = dw * 0.8, dh * 0.85
    m = np.zeros((H, Wd), bool); ya, yb, xa, xb = int(sy - bh - y0), int(sy - y0), int(sx - bw / 2 - x0), int(sx + bw / 2 - x0)
    m[max(0, ya):max(0, yb), max(0, xa):max(0, xb)] = True
    (bush if 'bush' in key else kitbox).__ior__(m)
    kitfoot[max(0, int(sy - y0 - 0.3 * bh)):max(0, int(sy - y0) + 4), max(0, int(sx - bw / 2 - 6 - x0)):max(0, int(sx + bw / 2 + 6 - x0))] = True
    disc(feetm, sx, sy, 10, 5)
kitocc = occ | kitbox | bush
fig = np.zeros((H, Wd), bool); disc(fig, FIG[0], FIG[1] - 18, 48, 44)

cuts = {}
def cut(i, k):
    key = (i, k)
    if key not in cuts:
        r, _ = W.largest(P.piece(i)); red = W.reduce(r, k); fx, fy, xm, wid = W.foot(red)
        cuts[key] = dict(rgba=red, alpha=red[..., 3] >= 128, fx=fx, fy=fy, w=wid, h=red.shape[0])
    return cuts[key]

FOOT = (((np.arange(-4, 5)[None, :] / 7.0) ** 2 + (np.arange(-4, 5)[:, None] / 3.5) ** 2) <= 1)   # a trunk foot: 9 x 9 window, ellipse 7 x 3.5
def foot_win(x, y):
    cx, cy = int(round(x)) - x0, int(round(y)) - y0; ya, yb, xa, xb = cy - 4, cy + 5, cx - 4, cx + 5
    if ya < 0 or xa < 0 or yb > H or xb > Wd: return None
    return (ya, yb, xa, xb), FOOT

def crown_win(c, x, y):
    a = c['alpha']; h, w = a.shape; ox, oy = int(round(x - c['fx'])) - x0, int(round(y - c['fy'])) - y0
    ya, yb, xa, xb = max(0, oy), min(H, oy + h), max(0, ox), min(Wd, ox + w)
    if yb <= ya or xb <= xa: return None
    return (ya, yb, xa, xb), a[ya - oy:yb - oy, xa - ox:xb - ox]

def sl(m, box): return m[box[0]:box[1], box[2]:box[3]]

def run(seed, tries=6000):
    rnd = random.Random(seed); out = []; crowns = np.zeros((H, Wd), bool); foots = feetm.copy()
    for _ in range(tries):
        x = rnd.triangular(RX0, RX1, RX0); y = rnd.randint(RY0, RY1); east = min(1.0, max(0.0, (x - RX0) / (RX1 - RX0)))
        w = [0.34 + 0.45 * east, 0.36 - 0.14 * east, 0.30 * (1 - east) ** 1.5 + 0.02]; age = rnd.choices(['young', 'mid', 'old'], w)[0]
        kind = 'pine' if rnd.random() < 0.16 else 'oak'; i = rnd.choice(DRAW[kind]); lo, hi, plo, phi = AGE[age]
        if kind == 'pine' and (age == 'old' or sum(1 for o in out if o['kind'] == 'pine') >= 3): continue
        k = round(rnd.uniform(plo, phi) if kind == 'pine' else rnd.uniform(lo, hi), 2)
        c = cut(i, k); gap = (35 + 67 * east ** 1.3 + 0.4 * c['h']) * rnd.uniform(0.75, 1.35)
        if any(((x - o['x']) ** 2 + (1.6 * (y - o['y'])) ** 2) ** 0.5 < gap for o in out): continue
        fw = foot_win(x, y); cw = crown_win(c, x, y)
        if fw is None or cw is None: continue
        fb, ft = fw; cb, a = cw; n = int(a.sum())
        if n == 0: continue
        if (sl(path, fb) & ft).any() or (sl(occ, fb) & ft).any() or (sl(kitfoot, fb) & ft).any() or (sl(bush, fb) & ft).any() or (sl(fig, fb) & ft).any(): continue    # the foot on dirt, on a wall or a prop, or in the figure's spot: no
        if (a & sl(path, cb)).sum() > 0.025 * n: continue                                                  # a crown over a path (2.5% of its own pixels at most)
        if (a & sl(fig, cb)).any() or (a & sl(bush, cb)).any(): continue                                   # never over the figure's spot, never over a bush
        if (a & (sl(occ, cb) | sl(kitbox, cb))).sum() > 0.12 * n: continue                                 # over what stands: a part of a crown at most
        if (a & sl(foots, cb)).any() or (sl(crowns, fb) & ft).any(): continue                              # a crown over another's trunk foot, or over a foot of the plate
        near = sorted(out, key=lambda o: (x - o['x']) ** 2 + (y - o['y']) ** 2)[:2]
        if any(o['id'] == i and abs(o['h'] - c['h']) < 0.22 * c['h'] for o in near): continue
        if (a & sl(crowns, cb)).sum() > 0.08 * n: continue
        out.append(dict(id=i, kind=kind, age=age, k=k, x=int(round(x)), y=int(round(y)), h=c['h'], w=c['w'], fx=round(c['fx'], 1), n=n))
        sl(crowns, cb)[:] |= a; sl(foots, fb)[:] |= ft
    return out, crowns

best = None
for s in range(80):
    o, cr = run(s); sc_ = len(o) + 4 * min(sum(1 for p in o if p['age'] == a) for a in AGE) + 2 * min(5, sum(1 for p in o if p['age'] == 'mid'))
    if best is None or sc_ > best[0]: best = (sc_, s, o, cr)
_, seed, trees, crowns = best
trees.sort(key=lambda t: (t['y'], t['x']))
for n, t in enumerate(trees): t['n'] = n
reg = np.zeros((H, Wd), bool); reg[RY0 - y0:RY1 - y0, RX0 - x0:RX1 - x0 + 200] = True
print('seed', seed, len(trees), 'trees; ages', {a: sum(1 for t in trees if t['age'] == a) for a in AGE}, 'kinds', {k: sum(1 for t in trees if t['kind'] == k) for k in ('oak', 'pine')})
print('heights (art px)', sorted(t['h'] for t in trees))
print('crown px on path: %.2f%% of crown px; path px covered: %.2f%% of the region path px' % (100 * (crowns & path).sum() / crowns.sum(), 100 * (crowns & path & reg).sum() / max(1, (path & reg).sum())))
print('region open ground (no crown, no object, no wall): %.0f%%' % (100 * (~(crowns | occ | kitbox) & reg).sum() / reg.sum()))
json.dump(dict(seed=seed, trees=trees), open(OUT, 'w'))
