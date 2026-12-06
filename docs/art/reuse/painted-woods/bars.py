"""The woods' bars, read from the committed data and the plate, not from the placement run: python3 bars.py PLATE_DIR [shrink]
 B1 no trunk foot on a path; B2 crown px over a path (as a share of the region's path px); B3 no young tree up toward the town (no foot north of row NORTH);
 B4 the bushes: their height before and after, and the px of each over a crown standing behind it (plate trees, the kit's oaks, the woods' trees)."""
import json, sys
import numpy as np
import woodlib as W

PLATE = sys.argv[1]; SHRINK = float(sys.argv[2]) if len(sys.argv) > 2 else 36 / 50
NORTH = 390
P = W.Plate(PLATE); sc = P.sc; woods = json.load(open('../../../../game/painted/valley-v1.woods.json'))
sheet = np.array(__import__('PIL.Image', fromlist=['Image']).open('../../../../game/painted/valley-v1.woods.png').convert('RGBA'))
x0, y0, x1, y1 = 600, 300, 1700, 830; H, Wd = y1 - y0, x1 - x0
g = W.stitch(P, 'ground'); L = W.lab(g[..., :3]); hue = np.degrees(np.arctan2(L[..., 2], L[..., 1])) % 360; C = np.hypot(L[..., 1], L[..., 2])
path = ((hue > 40) & (hue < 82) & (C > 25) & (L[..., 0] > 40))[y0:y1, x0:x1]
def crown(t):
    m = np.zeros((H, Wd), bool); a = sheet[t['sy']:t['sy'] + t['h'], t['sx']:t['sx'] + t['w'], 3] >= 128
    ox, oy = int(round(t['x'] - t['fx'])) - x0, int(round(t['y'] - t['fy'])) - y0
    ya, yb, xa, xb = max(0, oy), min(H, oy + t['h']), max(0, ox), min(Wd, ox + t['w']); m[ya:yb, xa:xb] = a[ya - oy:yb - oy, xa - ox:xb - ox]; return m
trees = woods['trees']; crowns = [crown(t) for t in trees]; allc = np.any(crowns, 0)
yy, xx = np.mgrid[0:H, 0:Wd]
onpath = [bool(path[int(t['y']) - y0 - 2:int(t['y']) - y0 + 2, int(t['x']) - x0 - int(t['r']):int(t['x']) - x0 + int(t['r']) + 1].any()) for t in trees]
reg = np.zeros((H, Wd), bool); reg[min(t['y'] for t in trees) - y0 - 60:max(t['y'] for t in trees) - y0, min(t['x'] for t in trees) - x0 - 40:max(t['x'] for t in trees) - x0 + 200] = True
print('trees', len(trees), {a: sum(1 for t in trees if t['age'] == a) for a in ('young', 'mid', 'old')}, '| heights', min(t['h'] for t in trees), '-', max(t['h'] for t in trees))
print('B1 feet on a path:', sum(onpath), 'of', len(trees))
print('B2 crown px over a path: %d of %d crown px (%.2f%%); %.2f%% of the region path px (%d)' % ((allc & path).sum(), allc.sum(), 100 * (allc & path).sum() / allc.sum(), 100 * (allc & path & reg).sum() / (path & reg).sum(), (path & reg).sum()))
print('B3 northmost foot row:', min(t['y'] for t in trees), '(limit %d)' % NORTH, '| young trees north of it:', sum(1 for t in trees if t['age'] == 'young' and t['y'] < NORTH))
# bushes: the kit bush's frame 52 x 51 px at the old height 50; box = the drawn part (0.8 x 0.85 of the frame), set on its foot, scaled by SHRINK
behind = []   # (mask, foot row)
for i, o in enumerate(sc['objects']):
    if o['x0'] + o['w'] < x0 or o['x0'] > x1 or o['y0'] + o['h'] < y0 or o['y0'] > y1 or o['w'] * o['h'] > 40000 or o['kind'] not in ('oak', 'pine'): continue
    m = np.zeros((H, Wd), bool); a = P.piece(i)[..., 3] >= 128; ox, oy = o['x0'] - x0, o['y0'] - y0
    ya, yb, xa, xb = max(0, oy), min(H, oy + o['h']), max(0, ox), min(Wd, ox + o['w']); m[ya:yb, xa:xb] = a[ya - oy:yb - oy, xa - ox:xb - ox]; behind.append((m, o['fy'], 'plate %d' % i))
for t, c in zip(trees, crowns): behind.append((c, t['y'], 'woods ' + t['id']))
for ln in open('kitprops.txt'):
    p = ln.split()
    if p[0] != 'props/tree_oak': continue
    sx, sy = (float(p[1]) - 16) * 4, (float(p[2]) - 16) * 4; w, h = float(p[3]) * 4 * 0.8, float(p[4]) * 4 * 0.85
    m = np.zeros((H, Wd), bool); m[max(0, int(sy - h - y0)):max(0, int(sy - y0)), max(0, int(sx - w / 2 - x0)):max(0, int(sx + w / 2 - x0))] = True; behind.append((m, sy, 'kit oak'))
for ln in open('kitprops.txt'):
    p = ln.split()
    if p[0] != 'props/bush_berry': continue
    sx, sy = (float(p[1]) - 16) * 4, (float(p[2]) - 16) * 4
    if not (x0 < sx < x1 and y0 < sy < y1): continue
    out = []
    for k in (1.0, SHRINK):
        w, h = float(p[3]) * 4 * 0.8 * k, float(p[4]) * 4 * 0.85 * k
        b = np.zeros((H, Wd), bool); b[max(0, int(sy - h - y0)):int(sy - y0), max(0, int(sx - w / 2 - x0)):max(0, int(sx + w / 2 - x0))] = True
        over = sum(int((b & m).sum()) for m, fy, nm in behind if fy < sy)       # a crown whose foot is north of the bush's: the bush is drawn over it
        out.append((int(h), over, int(b.sum())))
    print('B4 bush at scene (%d,%d): height %d -> %d art px; px over a crown behind it %d of %d -> %d of %d' % (sx, sy, out[0][0], out[1][0], out[0][1], out[0][2], out[1][1], out[1][2]))
