"""The valley's liked blades (the owner's pick of 06.12, hub card look-step3-0612, "grass LIKE") laid in the meadow's own greens: python3 -W ignore blades.py GROUND_DIR OUT_STEM
GROUND_DIR is a built painted land's folder (game/dist/painted/valley-v1, or the store's copy); the sources are the six drawn 64 x 64 sheets beside this file (sources/, SOURCE.txt).
Each source's palette steps (sorted dark to light) are mapped onto the lightness ramp of the plate's own ground greens, the drawing is cut at its foot, and reduced to 0.34 of its size (0.24 for a patch's edge)
with every new px taking the commonest step under it, so the steps stay steps; the tuft stays whole. Writes OUT_STEM.png (the sheet) and OUT_STEM.json (each piece's place). The page lays them; nothing is scaled at run time."""
import json, math, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'sources')
K = 0.34
EDGE_K = round(K * 70) / 100


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lab(r, g, b):
    r, g, b = lin(r / 255), lin(g / 255), lin(b / 255)
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047); y = f(0.2126 * r + 0.7152 * g + 0.0722 * b); z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
    return 116 * y - 16, 500 * (x - y), 200 * (y - z)


def ramp_of(ground_dir):
    """The ground greens of the land (every 97th px of each unit's day ground with chroma > 22 and hue 96..140), by lightness."""
    sc = json.load(open(os.path.join(ground_dir, 'scene.json')))
    ramp = []
    for u in sc['tiles']['units']:
        f = [l['file'] for l in u['layers'] if l['name'] == 'ground'][0]
        d = np.array(Image.open(os.path.join(ground_dir, f)).convert('RGBA')).reshape(-1, 4)
        for q in range(0, len(d), 97):
            r, g, b, a = (int(v) for v in d[q])
            if a < 200: continue
            L, A, B = lab(r, g, b); C = math.hypot(A, B); h = (math.degrees(math.atan2(B, A)) + 360) % 360
            if C > 22 and 96 <= h < 140: ramp.append((L, r, g, b))
    ramp.sort(key=lambda t: t[0])
    return ramp


SAT = 0.86  # the ramp's saturation, pulled toward grey so a blade sits within 3 L* / 3 b* of the ground it stands on (measured in the game)


def sheets_of(ramp):
    out = {}
    for name in ('grass_clump', 'grass_clump_b', 'grass_clump_c', 'grass_tuft'):
        d = np.array(Image.open(os.path.join(SRC, name + '.png')).convert('RGBA'))[:64, :64].copy()
        cols = sorted({(int(p[0]) << 16) | (int(p[1]) << 8) | int(p[2]) for p in d.reshape(-1, 4) if p[3] > 128}, key=lambda c: lab(c >> 16, (c >> 8) & 255, c & 255)[0])
        n = len(cols)
        steps = {}
        for i, col in enumerate(cols):
            q = 0.1 + 0.8 * i / max(1, n - 1)
            m = ramp[int(math.floor(q * (len(ramp) - 1)))]
            y = 0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]
            steps[col] = tuple(int(round(min(255, max(0, y + SAT * (v - y))))) for v in m[1:4])
        out[name] = (d, steps)
    # the cuts at the foot: the tuft is cut at row 61 (60 on every third column), the clumps at an uneven row between 56 and 60
    d, s = out['grass_tuft']; t = d.copy()
    for a in range(64):
        cut = 61 - (1 if (a * 7) % 3 == 0 else 0)
        t[cut:, a, 3] = 0
    out['blade'] = (t, s)
    for name in ('grass_clump', 'grass_clump_b', 'grass_clump_c'):
        d, s = out[name]; c = d.copy()
        for a in range(64):
            c[[56, 59, 57, 60, 58][(a // 3) % 5]:, a, 3] = 0
        out[name] = (c, s)
    return out


def jsround(x):
    return int(math.floor(x + 0.5))


def reduce_(d, steps, k):
    ys, xs = np.nonzero(d[..., 3] > 128)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    sw, sh = int(x1 - x0 + 1), int(y1 - y0 + 1)
    W, H = max(1, jsround(sw * k)), max(1, jsround(sh * k))
    px = np.zeros((H, W, 4), np.uint8)
    for j in range(H):
        for i in range(W):
            n = {}; op = 0; allp = 0
            b0 = int(math.floor(y0 + j * sh / H)); b1 = max(b0 + 1, int(math.floor(y0 + (j + 1) * sh / H)))
            a0 = int(math.floor(x0 + i * sw / W)); a1 = max(a0 + 1, int(math.floor(x0 + (i + 1) * sw / W)))
            for b in range(b0, b1):
                for a in range(a0, a1):
                    allp += 1
                    if d[b, a, 3] > 128:
                        op += 1; col = (int(d[b, a, 0]) << 16) | (int(d[b, a, 1]) << 8) | int(d[b, a, 2]); n[col] = n.get(col, 0) + 1
            if op / allp < 0.45: continue
            best = max(n.items(), key=lambda kv: kv[1])[0]
            px[j, i] = (*steps[best], 255)
    return px


def stitched_ground(ground_dir):
    """The land's day ground as one array (RGBA, scene px)."""
    sc = json.load(open(os.path.join(ground_dir, 'scene.json')))
    us = sc['tiles']['units']
    g = np.zeros((max(u['y'] + u['h'] for u in us), max(u['x'] + u['w'] for u in us), 4), np.uint8)
    for u in us:
        f = [l['file'] for l in u['layers'] if l['name'] == 'ground'][0]
        im = np.array(Image.open(os.path.join(ground_dir, f)).convert('RGBA'))
        g[u['y']:u['y'] + u['h'], u['x']:u['x'] + u['w']] = im[:u['h'], :u['w']]
    return g


def keeps(ground_dir):
    """The flower clumps drawn into the plate's ground (white petals on bright stems: at least 8 petal px and 5 stem px in a 28 px window), each as the clump's own silhouette:
    [y, rows], rows[r] = [a, b] the first and last px (scene x) of the clump on row y + r, or null. The silhouette is the petal, stem and petal-centre px, grown by one px (a blade's px sit between the
    plate's by up to a half), each connected piece filled between its row ends. Grass is ground cover under placed things, so the page keeps blades off these (painted-blades-core.ts `keepOut`);
    the scattered daisy flecks without stems are ground texture and stay under the blades."""
    g = stitched_ground(ground_dir)[..., :3].astype(float) / 255
    r, gg, b = g[..., 0], g[..., 1], g[..., 2]
    mx, mn = g.max(2), g.min(2)
    sat = (mx - mn) / np.maximum(mx, 1e-3)
    stem = (gg > 0.6) & (sat > 0.55) & (gg > r * 1.25) & (gg > b * 2.0)
    white = (mn > 0.80) & (sat < 0.15)
    K = 28
    def win(a):
        s = np.pad(a.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        return s[K:, K:] - s[:-K, K:] - s[K:, :-K] + s[:-K, :-K]
    def grow(a, k):
        o = a.copy()
        for dy in range(-k, k + 1):
            for dx in range(-k, k + 1):
                o |= np.roll(np.roll(a, dy, 0), dx, 1)
        return o
    centre = (r > 0.8) & (gg > 0.6) & (b < 0.5) & grow(white, 2)
    flower = white | stem | centre
    ws, ss = win(white), win(stem)
    pk = np.argwhere((ws >= 8) & (ss >= 5)).tolist()
    pk.sort(key=lambda p: (-(ws[p[0], p[1]] + ss[p[0], p[1]]), p[0], p[1]))
    used = []
    for y, x in pk:
        if any(abs(y - uy) < 34 and abs(x - ux) < 34 for uy, ux in used): continue
        used.append((y, x))
    out = []
    for y, x in used:
        cy, cx = y + K // 2, x + K // 2
        y0, x0 = max(0, cy - 20), max(0, cx - 20)
        f = flower[y0:cy + 20, x0:cx + 20]
        d = grow(f, 3)
        lab = np.zeros(d.shape, int); n = 0
        for sy, sx in zip(*np.nonzero(d)):
            if lab[sy, sx]: continue
            n += 1; stack = [(sy, sx)]; lab[sy, sx] = n
            while stack:
                yy, xx = stack.pop()
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = yy + dy, xx + dx
                    if 0 <= ny < d.shape[0] and 0 <= nx < d.shape[1] and d[ny, nx] and not lab[ny, nx]:
                        lab[ny, nx] = n; stack.append((ny, nx))
        mask = np.zeros(f.shape, bool)
        for c in range(1, n + 1):
            if (f & (lab == c)).sum() < 6: continue
            own = grow(f & (lab == c), 1)
            for yy in range(own.shape[0]):
                xs = np.nonzero(own[yy])[0]
                if len(xs): mask[yy, xs.min():xs.max() + 1] = True
        ys = np.nonzero(mask.any(1))[0]
        if not len(ys): continue
        ry0, ry1 = int(ys.min()), int(ys.max())
        rows = []
        for yy in range(ry0, ry1 + 1):
            xs = np.nonzero(mask[yy])[0]
            rows.append([int(xs.min()) + x0, int(xs.max()) + x0] if len(xs) else None)
        out.append([ry0 + y0, rows])
    out.sort(key=lambda e: (e[0], next(r[0] for r in e[1] if r)))
    return out


def main(ground_dir, stem):
    ramp = ramp_of(ground_dir)
    sheets = sheets_of(ramp)
    items = []
    for name, tag in (('grass_clump', 'clump_a'), ('grass_clump_b', 'clump_b'), ('grass_clump_c', 'clump_c')):
        d, s = sheets[name]
        items.append({'id': tag, 'tall': True, 'edge': False, 'px': reduce_(d, s, K)})
        items.append({'id': tag + '_e', 'tall': True, 'edge': True, 'px': reduce_(d, s, EDGE_K)})
    d, s = sheets['blade']
    items.append({'id': 'tuft', 'tall': False, 'edge': False, 'px': reduce_(d, s, 1)})
    W = sum(it['px'].shape[1] + 2 for it in items); H = max(it['px'].shape[0] for it in items)
    sheet = np.zeros((H, W, 4), np.uint8); x = 0; pieces = []
    for it in items:
        h, w = it['px'].shape[:2]
        sheet[:h, x:x + w] = it['px']
        pieces.append({'id': it['id'], 'tall': it['tall'], 'edge': it['edge'], 'sx': x, 'sy': 0, 'w': w, 'h': h})
        x += w + 2
    Image.fromarray(sheet).save(stem + '.png', optimize=True)
    json.dump({'format': 2, 'scene': os.path.basename(os.path.normpath(ground_dir)), 'sheet': {'w': W, 'h': H}, 'ramp': len(ramp), 'pieces': pieces, 'keep': keeps(ground_dir)}, open(stem + '.json', 'w'), indent=1)
    print('ramp', len(ramp), 'sheet', W, H, [(p['id'], p['w'], p['h']) for p in pieces])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
