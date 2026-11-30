#!/usr/bin/env python3
"""fit_distribution.py NOGRADE.png TARGET.png ROW.json OUT.json : fit the grade row's 17 numbers so the DISTRIBUTION of the graded frame (Lab L/a/b/C quantiles, Lab covariance,
hue histogram) matches the target's. The #1035 fit was a paired least squares (it shrinks toward the mean: the washed-out look). Same maths as game/src/grade-shader.ts applyGrade, pool 0.
Three area means (roof, path, grass boxes of the 1920 x 1080 door frame) are in the loss at a light weight so no hue family drifts. Needs numpy, scipy, scikit-image, Pillow.
Used for the sunset rows of game/src/painted-light.json (public #1030, round 2, 30.11.2026); the target is the owner's picked look, a mock-up."""
import sys, json, numpy as np
from PIL import Image
from scipy.optimize import least_squares
from skimage.color import rgb2lab
LUMA = np.array([0.299, 0.587, 0.114])
def load(p, w=320, h=180):
    return np.asarray(Image.open(p).convert('RGB').resize((w, h), Image.BOX), np.float64).reshape(-1, 3) / 255
def grade(c, P):
    m = P[:9].reshape(3, 3); gam, ct, sat = P[9:12]; sh = P[12:15]; li = P[15:18]
    v = np.clip(c @ m.T, 0, 1) ** (1 / gam)
    v = v + (v * v * (3 - 2 * v) - v) * ct
    l0 = v @ LUMA; v = l0[:, None] + (v - l0[:, None]) * sat
    l = np.clip(v @ LUMA, 0, 1)[:, None]
    return np.clip(v + sh * (1 - l) ** 2 + li * l ** 2, 0, 1)
def lab(c): return rgb2lab(c.reshape(-1, 1, 3)).reshape(-1, 3)
QS = np.linspace(2, 98, 25)
def stats(L):
    C = np.hypot(L[:, 1], L[:, 2]); hue = np.degrees(np.arctan2(L[:, 2], L[:, 1])) % 360
    hh, _ = np.histogram(hue, bins=12, range=(0, 360), weights=C); hh = hh / hh.sum()
    cov = np.cov(L.T)
    return np.concatenate([np.percentile(L[:, 0], QS) / 10, np.percentile(C, QS) / 5, np.percentile(L[:, 1], QS) / 5, np.percentile(L[:, 2], QS) / 5, hh * 30, cov[np.triu_indices(3)] / 20])
BOX = {'roof': (900, 20, 1150, 230), 'path': (60, 230, 520, 420), 'grass': (1500, 560, 1900, 1000)}
W_AREA = 0.7
def area_masks(c_rgb, w=320, h=180, scale=6):
    L = lab(c_rgb); L3 = L.reshape(h, w, 3); out = {}
    hu = np.degrees(np.arctan2(L3[..., 2], L3[..., 1])) % 360
    for n, (x0, y0, x1, y1) in BOX.items():
        m = np.zeros((h, w), bool); m[y0 // scale:y1 // scale, x0 // scale:x1 // scale] = True
        if n == 'grass': m &= (L3[..., 0] > 35) & (hu > 70) & (hu < 140)
        out[n] = m.reshape(-1)
    return out
def area_stats(L, masks):
    return np.concatenate([[L[m, 1].mean() / 4, L[m, 2].mean() / 4, L[m, 0].mean() / 5] for m in masks.values()])
if __name__ == '__main__':
    src, tgt, rowp, out = sys.argv[1:5]
    row = json.load(open(rowp))
    c = load(src); ct = load(tgt); T = stats(lab(ct)); Mc = area_masks(c); Mt = area_masks(ct); TA = area_stats(lab(ct), Mt)
    P0 = np.array(list(row['mat']) + [row['gamma'], row['contrast'], row['sat']] + list(row['shadow']) + list(row['light']))
    lo = np.array([-0.6, -0.6, -0.6] * 3 + [0.6, 0.0, 0.5] + [-0.15] * 6)
    hi = np.array([1.5, 0.6, 0.6, 0.6, 1.5, 0.6, 0.6, 0.6, 1.5] + [1.8, 0.8, 1.7] + [0.15] * 6)
    # diagonal stays the main part; off-diagonals limited as in the lamps-fog refit (|offdiag| <= .4)
    lo = np.array([0.7, -0.4, -0.4, -0.4, 0.7, -0.4, -0.4, -0.4, 0.5] + [0.6, 0.0, 0.5] + [-0.15] * 6)
    hi = np.array([1.5, 0.4, 0.4, 0.4, 1.5, 0.4, 0.4, 0.4, 1.5] + [1.8, 0.8, 1.7] + [0.15] * 6)
    P0 = np.clip(P0, lo + 1e-6, hi - 1e-6)
    f = lambda P: np.concatenate([stats(lab(grade(c, P))) - T, W_AREA * (area_stats(lab(grade(c, P)), Mc) - TA)])
    r0 = f(P0); print('start cost', (r0 ** 2).sum())
    best = None
    for trial in range(3):
        x0 = P0 if trial == 0 else np.clip(P0 + np.random.default_rng(trial).normal(0, .08, P0.size), lo + 1e-6, hi - 1e-6)
        s = least_squares(f, x0, bounds=(lo, hi), diff_step=1e-3, max_nfev=60)
        if best is None or s.cost < best.cost: best = s
    P = best.x; print('fit cost', 2 * best.cost)
    g = dict(k=row.get('k', 1), mat=[round(float(x), 3) for x in P[:9]], gamma=round(float(P[9]), 3), contrast=round(float(P[10]), 3), sat=round(float(P[11]), 3),
             shadow=[round(float(x), 3) for x in P[12:15]], light=[round(float(x), 3) for x in P[15:18]], pool=row.get('pool', 0))
    json.dump(g, open(out, 'w')); print(json.dumps(g))
