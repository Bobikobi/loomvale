"""The grass pool: leaf sprouts of the valley plate, cut with their own alpha and packed into one sheet (game/painted/valley-v1.grass.png) with their places as data (valley-v1.grass.json).
Rule (measured, the same for every piece): a plate 'bush' object, 60..700 opaque px, 8..40 px tall and at most 40 wide, its largest connected part at least 92 percent of it, green (Lab hue 95..140)
over at least 85 percent of its px, lightness 40..80, no more than 1 percent of its px off the greens (flowers, a red berry, a brown twig), and none of the roundish shrubs (a piece 20 px or taller whose opaque px fill more than 72 percent of its box).
Run: python3 pool.py PLATE_DIR OUT_DIR"""
import sys, json, os
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plate import Plate, largest, lab, trim

def pick(P):
    out = []
    for i, o in enumerate(P.sc['objects']):
        if o['kind'] != 'bush': continue
        p, share = largest(P.piece(i)); m = p[..., 3] >= 128; n = int(m.sum())
        if not 60 <= n <= 700 or share < 0.92: continue
        t = trim(p); h, w = t.shape[:2]
        if not (8 <= h <= 40 and w <= 40): continue
        L = lab(t[..., :3][t[..., 3] >= 128]); hue = np.degrees(np.arctan2(L[:, 2], L[:, 1])) % 360
        green = ((hue > 95) & (hue < 140)).mean(); lm = L[:, 0].mean()
        if green < 0.85 or not 40 <= lm <= 80: continue
        if h >= 20 and (t[..., 3] >= 128).mean() > 0.72: continue
        if (L[:, 1] > 0).mean() > 0.01 or ((hue < 95) | (hue > 140)).mean() > 0.15: continue
        out.append(dict(src=i, w=w, h=h, px=n, green=round(float(green), 3), L=round(float(lm), 1), rgba=t))
    return out

def foot(t):
    """The first row under the sprout and the middle of its last two opaque rows."""
    al = t[..., 3] >= 128; ys = np.nonzero(al.any(1))[0]; y1 = int(ys.max())
    xs = np.nonzero(al[max(0, y1 - 1):y1 + 1])[1]
    return float(xs.mean() + 0.5), y1 + 1

def main(base, out):
    P = Plate(base); pool = pick(P); pool.sort(key=lambda r: (-r['h'], r['src']))
    # shelf pack, rows of at most 512 px
    x = y = rowh = 0; W = 512; pieces = []
    for r in pool:
        if x + r['w'] + 1 > W: x, y, rowh = 0, y + rowh + 1, 0
        pieces.append(dict(id=f"g{r['src']}", src=r['src'], sx=x, sy=y, w=r['w'], h=r['h'], fx=round(foot(r['rgba'])[0], 1), fy=foot(r['rgba'])[1]))
        r['at'] = (x, y); x += r['w'] + 1; rowh = max(rowh, r['h'])
    H = y + rowh; sheet = np.zeros((H, W, 4), np.uint8)
    for r in pool: sx, sy = r['at']; sheet[sy:sy + r['h'], sx:sx + r['w']] = r['rgba']
    sheet[sheet[..., 3] < 128, :3] = 0; sheet[..., 3] = np.where(sheet[..., 3] >= 128, 255, 0)
    os.makedirs(out, exist_ok=True)
    Image.fromarray(sheet).save(os.path.join(out, 'valley-v1.grass.png'), optimize=True)
    data = dict(format=1, scene='valley-v1', sheet=dict(w=W, h=int(H)), pieces=pieces)
    json.dump(data, open(os.path.join(out, 'valley-v1.grass.json'), 'w'), separators=(',', ':'))
    print(len(pieces), 'pieces; sheet', W, 'x', H, '; heights', sorted(p['h'] for p in pieces))
    return data

if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
