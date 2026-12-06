"""Cuts the leaf sprouts out of the valley's own painted plate (no drawing, no model): docs/art/REUSE.md, step 3.
Reads scene.json and the objects sheets of a built painted land (game/dist/painted/valley-v1, or the store's copy)."""
import json, os
import numpy as np
from PIL import Image

class Plate:
    def __init__(self, base):
        self.base = base; self.sc = json.load(open(os.path.join(base, 'scene.json'))); self.sheets = {}
        self.units = self.sc['tiles']['units']
    def sheet(self, u):
        if u not in self.sheets:
            f = [l['file'] for l in self.units[u]['layers'] if l['name'] == 'objects'][0]
            self.sheets[u] = np.array(Image.open(os.path.join(self.base, f)).convert('RGBA'))
        return self.sheets[u]
    def piece(self, i):
        o = self.sc['objects'][i]; u, sx, sy = self.sc['tiles']['pieces'][i]
        return self.sheet(u)[sy:sy + o['h'], sx:sx + o['w']].copy()

def components(alpha, thr=128):
    h, w = alpha.shape; on = alpha >= thr; lab = np.zeros((h, w), np.int32); sizes = [0]; n = 0
    for y in range(h):
        for x in range(w):
            if on[y, x] and not lab[y, x]:
                n += 1; st = [(y, x)]; lab[y, x] = n; c = 0
                while st:
                    a, b = st.pop(); c += 1
                    for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        p, q = a + da, b + db
                        if 0 <= p < h and 0 <= q < w and on[p, q] and not lab[p, q]: lab[p, q] = n; st.append((p, q))
                sizes.append(c)
    return lab, sizes

def largest(rgba):
    """The piece's own largest connected part (no stray bit of a neighbour), and its share of the opaque px."""
    lab, sizes = components(rgba[..., 3])
    if len(sizes) < 2: return rgba, 1.0
    best = int(np.argmax(sizes[1:])) + 1; out = rgba.copy(); out[lab != best, 3] = 0
    return out, sizes[best] / max(1, sum(sizes[1:]))

def lab(rgb):
    c = np.asarray(rgb, float) / 255; c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    x = (c[..., 0] * 0.4124 + c[..., 1] * 0.3576 + c[..., 2] * 0.1805) / 0.95047
    y = c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722
    z = (c[..., 0] * 0.0193 + c[..., 1] * 0.1192 + c[..., 2] * 0.9505) / 1.08883
    f = lambda t: np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)
    fx, fy, fz = f(x), f(y), f(z)
    return np.stack([116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)], -1)

def trim(rgba):
    al = rgba[..., 3] >= 128; ys = np.nonzero(al.any(1))[0]; xs = np.nonzero(al.any(0))[0]
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1].copy()
