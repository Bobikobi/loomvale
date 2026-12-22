"""Masks for things cut out of the valley's own painting. No pixel is drawn: a mask only decides which of the painting's pixels belong to the thing.
`cut`: hand outlines, then from the outside in every px like the bare ground near it goes. `wood`: grows from a seed over the warm wood colours and takes the dark edge that touches it."""
import numpy as np
from PIL import Image, ImageDraw

class Painting:
    def __init__(self, path):
        self.px = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)

def lab(a):
    a = a / 255.; a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
    m = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]); x = a @ m.T / np.array([.9505, 1, 1.089])
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)

def parts(m):
    """The mask's connected parts (8 ways): their labels and sizes."""
    h, w = m.shape; lab_ = np.zeros((h, w), int); n = 0; sizes = []
    for y in range(h):
        for x in range(w):
            if not m[y, x] or lab_[y, x]: continue
            n += 1; st = [(y, x)]; lab_[y, x] = n; c = 0
            while st:
                a, b = st.pop(); c += 1
                for p in range(max(0, a - 1), min(h, a + 2)):
                    for q in range(max(0, b - 1), min(w, b + 2)):
                        if m[p, q] and not lab_[p, q]: lab_[p, q] = n; st.append((p, q))
            sizes.append(c)
    return lab_, sizes

def outline(box, pts):
    x0, y0, x1, y1 = box; im = Image.new('L', (x1 - x0, y1 - y0))
    ImageDraw.Draw(im).polygon([(x - x0, y - y0) for x, y in pts], fill=1, outline=1)
    return np.asarray(im).astype(bool)

def taken(c, mask, box):
    """The masked pixels as RGBA, trimmed, and where their top left corner lies in the painting."""
    ys, xs = np.nonzero(mask); a, b, e, f = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    r = np.dstack([c.astype(np.uint8), (mask * 255).astype(np.uint8)])[a:b, e:f].copy(); r[r[..., 3] == 0] = 0
    return r, (box[0] + int(e), box[1] + int(a))

# ripple and foam at a reed's foot: blue or white, never a blade
WATER = lambda L: (L[..., 2] < 2) & (L[..., 1] < 4)

def cut(p, box, polys, t=9, drop=None, r=5, keep=()):
    x0, y0, x1, y1 = box; c = p.px[y0:y1, x0:x1]; L = lab(c); m = np.zeros(c.shape[:2], bool)
    for q in polys: m |= outline(box, q)
    h, w = m.shape; bg = ~m; like = np.zeros_like(m)
    for y, x in zip(*np.nonzero(m)):
        a, b, e, f = max(0, y - r - 3), y + r + 4, max(0, x - r - 3), x + r + 4
        s = L[a:b, e:f][bg[a:b, e:f]]
        if len(s) < 4: continue
        d = np.sqrt(((s - L[y, x]) ** 2 * np.array([.6, 1, 1])).sum(1)); like[y, x] = np.sort(d)[3] < t
    if drop is not None: like |= drop(L) & m
    near = ((0, 1), (1, 0), (0, -1), (-1, 0)); out = m.copy()
    st = [(y, x) for y, x in zip(*np.nonzero(m & like)) if any(not (0 <= y + i < h and 0 <= x + j < w) or not m[y + i, x + j] for i, j in near)]
    for q in st: out[q] = False
    while st:
        y, x = st.pop()
        for i, j in near:
            a, b = y + i, x + j
            if 0 <= a < h and 0 <= b < w and out[a, b] and like[a, b]: out[a, b] = False; st.append((a, b))
    k, s = parts(out); out &= k == int(np.argmax(s)) + 1
    for x, y in keep: out[y - y0, x - x0] = True   # the thing's own px at its rim that read as ground (scene px, seen by eye)
    return taken(c, out, box)

def wood(p, box, seed, lo=6):
    x0, y0, x1, y1 = box; c = p.px[y0:y1, x0:x1]; L = lab(c)
    ok = (L[..., 1] > lo) & (L[..., 2] > 10) & (L[..., 0] > 17)
    k, _ = parts(ok); out = k == k[seed[1] - y0, seed[0] - x0]; n = np.zeros_like(out)
    n[1:] |= out[:-1]; n[:-1] |= out[1:]; n[:, 1:] |= out[:, :-1]; n[:, :-1] |= out[:, 1:]
    out |= n & (L[..., 0] < 26) & (L[..., 1] > -3)
    return taken(c, out, box)

def grown(o):
    n = o.copy(); n[1:] |= o[:-1]; n[:-1] |= o[1:]; n[:, 1:] |= o[:, :-1]; n[:, :-1] |= o[:, 1:]
    return n

def shrunk(o): return ~grown(~o)

def round_(cx, cy, rx, ry):
    return [(cx + rx * np.cos(a), cy + ry * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 40, endpoint=False)]

def bole(cx, foot, h, w=9, r=17):
    """A rough outline of a trunk with its root flare: its middle, its lowest row, its height, half its width and half its flare."""
    return [(cx - w - 6, foot - h), (cx + w + 6, foot - h), (cx + w, foot - 12), (cx + r, foot - 4), (cx + r - 3, foot + 2), (cx - r + 3, foot + 2), (cx - r, foot - 4), (cx - w, foot - 12)]

def tree(p, crown, trunk, box, ta=-20, wa=6, peel=0):
    """A leaf tree: the px greener than any grass inside the crown's outline, the wood inside the trunk's, one ring of the dark edge that touches them, the holes no way from outside reaches."""
    x0, y0, x1, y1 = box; c = p.px[y0:y1, x0:x1]; L = lab(c); mc, mt = outline(box, crown), outline(box, trunk)
    leaf = mc & ((L[..., 1] < ta) | (L[..., 0] < 30) & (L[..., 1] < -5) & (L[..., 2] < 18))
    leaf |= shrunk(grown(leaf)); k, s = parts(leaf); leaf = k == 1 + int(np.argmax(s))
    wood_ = mt & (L[..., 1] > wa) & (L[..., 2] > 4); out = leaf | wood_
    out |= grown(out) & (mc | mt) & (L[..., 0] < 27)
    hue = np.degrees(np.arctan2(L[..., 2], L[..., 1])); grass = (hue > 90) & (hue < 113) & (L[..., 0] > 30) & (L[..., 0] < 62) & ~mt
    for _ in range(8): out &= ~(out & ~shrunk(out) & grass)
    k, _ = parts(~out); rim = set(k[0]) | set(k[-1]) | set(k[:, 0]) | set(k[:, -1])
    out |= (k > 0) & ~np.isin(k, list(rim)) & mc
    out |= shrunk(grown(out)); core = grown(shrunk(out)); out = core | (out & (wood_ | mt))
    # grass seen between the leaves at the crown's edge (`peel` px of it) goes as well
    for _ in range(peel): out &= ~(out & ~shrunk(out) & (hue > 88) & (hue < 116) & (L[..., 0] > 24) & (L[..., 0] < 66) & (L[..., 1] > -26) & ~wood_)
    # a stray leaf that hangs on by a corner is not the tree's
    k, s = parts(out & (grown(shrunk(out)) | mt)); out = k == 1 + int(np.argmax(s))
    return taken(c, out, box)

def unlab(L):
    fy = (L[..., 0] + 16) / 116; f = np.stack([fy + L[..., 1] / 500, fy, fy - L[..., 2] / 200], -1)
    x = np.where(f > .206893, f ** 3, (f - 16 / 116) / 7.787) * np.array([.9505, 1, 1.089])
    r = np.clip(x @ np.linalg.inv(np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]])).T, 0, 1)
    return np.clip(np.where(r <= .0031308, 12.92 * r, 1.055 * r ** (1 / 2.4) - .055) * 255, 0, 255)

def in_wood_of(rgba, trees, rows=26, k=61):
    """A drawing in the painted trunks' own colours: each px keeps its rank of lightness and takes the colour the trunks' wood has at that rank (a mean of `k` neighbours)."""
    px = np.concatenate([t[-rows:][t[-rows:][..., 3] > 0][:, :3] for t in trees]).astype(float); w = lab(px[None])[0]
    w = w[w[:, 1] > 4]; w = w[np.argsort(w[:, 0], kind='stable')]
    w = np.stack([np.convolve(np.pad(w[:, i], k // 2, 'edge'), np.ones(k) / k, 'valid') for i in range(3)], 1)
    m = rgba[..., 3] > 0; v = lab(rgba[..., :3].astype(float))[m][:, 0]
    q = (np.argsort(np.argsort(v, kind='stable')) / max(1, len(v) - 1) * (len(w) - 1)).astype(int)
    out = rgba.copy(); out[m, :3] = np.round(unlab(w[q][None])[0]).astype(np.uint8)
    return out

def reduced(rgba, k):
    """Reduced by `k` on premultiplied colour, the alpha cut at 110/255 so the edge stays hard (the valley's young woods are made the same way, docs/art/reuse/painted-woods/woodlib.py)."""
    h, w = rgba.shape[:2]; size = (max(1, round(w * k)), max(1, round(h * k))); a = rgba[..., 3:4].astype(np.float64) / 255
    pm = np.stack([np.array(Image.fromarray(ch.astype(np.float32), 'F').resize(size, Image.LANCZOS)) for ch in np.moveaxis(np.concatenate([rgba[..., :3] * a, a * 255], 2), 2, 0)], 2)
    on = pm[..., 3] >= 110; out = np.zeros((*on.shape, 4), np.uint8); out[on, 3] = 255
    out[on, :3] = np.clip(pm[on][:, :3] / (pm[on][:, 3:] / 255), 0, 255).astype(np.uint8)
    return out

def _berries(rgba):
    L = lab(rgba[..., :3].astype(float)); m = rgba[..., 3] > 0; red = m & (L[..., 1] > -5) & (L[..., 0] > 16)
    k, s = parts(red)
    return np.isin(k, [i + 1 for i, n in enumerate(s) if n >= 2]), m, L

def picked(rgba):
    """A bush with its berries gone, the outline kept. Each berry's px take the px of a leafy patch of the same bush, the patch whose surround is most like the berry's own; where the bush has none that
    fits, the berry's px keep their rank of lightness and take the leaves' colours."""
    red, m, L = _berries(rgba); out = rgba.copy()
    all_ = red | (grown(red) & m & (L[..., 1] > -14) & (L[..., 0] < 30))
    leaf = L[m & ~grown(all_)]; leaf = leaf[np.argsort(leaf[:, 0], kind='stable')]; v = L[all_][:, 0]
    q = (np.argsort(np.argsort(v, kind='stable')) / max(1, len(v) - 1) * (len(leaf) - 1)).astype(int)
    out[all_, :3] = np.round(unlab(leaf[q][None])[0])
    red = grown(red) & m; k, s = parts(red); h, w = m.shape
    for i in range(1, len(s) + 1):
        p = k == i; ys, xs = np.nonzero(p); ry, rx = np.nonzero(grown(grown(p)) & ~p & m); best = None
        for dy in range(-14, 15):
            for dx in range(-18, 19):
                y, x, y2, x2 = ys + dy, xs + dx, ry + dy, rx + dx
                if min(y.min(), x.min(), y2.min(), x2.min()) < 0 or max(y.max(), y2.max()) >= h or max(x.max(), x2.max()) >= w: continue
                if red[y, x].any() or not m[y, x].all(): continue
                c = np.abs(L[y2, x2] - L[ry, rx]).mean() + .15 * np.hypot(dx, dy)
                if best is None or c < best[0]: best = (c, dy, dx)
        if best: out[ys, xs] = rgba[ys + best[1], xs + best[2]]
    return out

# what is no leaf at a berry bush's edge: neither its green nor its red
BUSH = lambda L: ~((L[..., 1] < -9) & (L[..., 2] < 52) & (L[..., 2] + L[..., 1] * 1.75 < 14) | (L[..., 1] > 22) & (L[..., 2] < 34) | (L[..., 0] < 20) & (L[..., 1] < 2))
