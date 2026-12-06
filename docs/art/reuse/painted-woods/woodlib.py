"""Cuts whole trees out of the valley's own painted plate (no drawing, no model): docs/art/REUSE.md, step 3.
Reads scene.json and the objects sheets of a built painted land (game/dist/painted/valley-v1, or the store's copy)."""
import json, os
import numpy as np
from PIL import Image

def scene(base):
    return json.load(open(os.path.join(base, 'scene.json')))

class Plate:
    def __init__(self, base):
        self.base = base; self.sc = scene(base); self.sheets = {}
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
    """The piece's own largest connected part (no stray bits of a neighbour)."""
    lab, sizes = components(rgba[..., 3])
    if len(sizes) < 2: return rgba, 1.0
    best = int(np.argmax(sizes[1:])) + 1; out = rgba.copy(); out[lab != best, 3] = 0
    return out, sizes[best] / max(1, sum(sizes[1:]))

def reduce(rgba, k):
    """Reduced by k on premultiplied colour, then the alpha is cut at 110/255 so the edge stays hard (the way the figure is reduced at build time)."""
    h, w = rgba.shape[:2]; nw, nh = max(1, round(w * k)), max(1, round(h * k))
    a = rgba[..., 3:4].astype(np.float64) / 255; pm = np.concatenate([rgba[..., :3] * a, a * 255], 2)
    ch = [np.array(Image.fromarray(pm[..., c].astype(np.float32), 'F').resize((nw, nh), Image.LANCZOS)) for c in range(4)]
    pm2 = np.stack(ch, 2); al = np.clip(pm2[..., 3], 0, 255)
    rgb = np.where(al[..., None] > 1, pm2[..., :3] / (al[..., None] / 255), 0)
    out = np.zeros((nh, nw, 4), np.uint8); on = al >= 110
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8); out[..., 3] = np.where(on, 255, 0)
    out[~on, :3] = 0
    return out

def foot(rgba):
    """Where the trunk stands: the last four opaque rows' centre, and the first row below the tree."""
    al = rgba[..., 3] >= 128; ys = np.nonzero(al.any(1))[0]; y1 = ys.max(); xs = np.nonzero(al.any(0))[0]
    rows = al[max(0, y1 - 3):y1 + 1]; cx = np.nonzero(rows)[1].mean() + 0.5
    return float(cx), int(y1 + 1), int(xs.min()), int(xs.max() - xs.min() + 1)

def stitch(plate, layer):
    """One whole-scene RGBA picture of a streamed layer ('ground', 'walls'): each unit pasted at its own place."""
    sc = plate.sc; out = np.zeros((sc['height'], sc['width'], 4), np.uint8)
    for u in plate.units:
        f = [l['file'] for l in u['layers'] if l['name'] == layer][0]
        a = np.array(Image.open(os.path.join(plate.base, f)).convert('RGBA'))
        h, w = a.shape[:2]; y, x = u['y'], u['x']; out[y:y + h, x:x + w] = a[:min(h, sc['height'] - y), :min(w, sc['width'] - x)]
    return out

def lab(rgb):
    c = rgb.astype(np.float64) / 255; c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    x = c @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / np.array([0.95047, 1.0, 1.08883])
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
