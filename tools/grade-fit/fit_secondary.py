#!/usr/bin/env python3
"""fit_secondary.py NOGRADE.png TARGET.png ROW.json OUT.json : fit the secondary of a grade row (public #1030, round 2): per hue band a chroma gain and a small hue shift, bands at fixed
centres of the shader's own opponent plane (game/src/grade-shader.ts `SECOND_CENTRES`), smooth edges, no masks. ROW.json is the row's primary grade (fit_distribution.py's output); the secondary is
fitted on top of it so the roof, path and grass areas reach the target's hue and chroma while the distribution (Lab quantiles, covariance, hue histogram) stays where the primary put it.
Same maths as game/src/grade-shader.ts applyGrade (secondary after the shadow and light tints, before the pool). Needs numpy, scipy, scikit-image, Pillow."""
import sys, json, numpy as np
from scipy.optimize import least_squares
import fit_distribution as F

LUMA = F.LUMA
CENTRES_DEG = (45.0, 60.0, 76.0)   # = SECOND_CENTRES in grade-shader.ts
HALF_DEG = 20.0                     # = SECOND_HALF in grade-shader.ts
import os
W_GLOBAL, W_AREA = 1.0, float(os.environ.get("W_AREA", "3"))

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def secondary(v, hue_deg, gain):
    """v: n x 3 in 0..1 after the primary; hue_deg and gain: 3 numbers each. Identity at 0 degrees and gain 1."""
    l = v @ LUMA
    a = (v[:, 0] - l) / 0.587; b = (l - v[:, 2]) / 0.587
    ch = np.hypot(a, b); d = np.stack([a, b], 1) / np.maximum(ch, 1e-5)[:, None]
    cosw = np.cos(np.radians(HALF_DEG)); rot = np.zeros(len(v)); gn = np.ones(len(v))
    for k in range(3):
        cen = np.array([np.cos(np.radians(CENTRES_DEG[k])), np.sin(np.radians(CENTRES_DEG[k]))])
        w = smoothstep(cosw, 1.0, d @ cen)
        rot += w * np.radians(hue_deg[k]); gn += w * (gain[k] - 1.0)
    gate = smoothstep(0.000225, 0.0036, ch * ch)
    rot *= gate; gn = 1 + (gn - 1) * gate
    cs, sn = np.cos(rot), np.sin(rot)
    a2 = gn * (cs * a - sn * b); b2 = gn * (sn * a + cs * b)
    r = l + 0.587 * a2; bl = l - 0.587 * b2; g = (l - 0.299 * r - 0.114 * bl) / 0.587
    return np.clip(np.stack([r, g, bl], 1), 0, 1)

def full(c, P, hue_deg, gain):
    # the primary stops short of the pool (pool 0 here, as in fit_distribution.py)
    return secondary(F.grade(c, P), hue_deg, gain)

if __name__ == '__main__':
    src, tgt, rowp, out = sys.argv[1:5]
    row = json.load(open(rowp))
    c = F.load(src); ct = F.load(tgt); T = F.stats(F.lab(ct)); Mc = F.area_masks(c); Mt = F.area_masks(ct); TA = F.area_stats(F.lab(ct), Mt)
    P = np.array(list(row['mat']) + [row['gamma'], row['contrast'], row['sat']] + list(row['shadow']) + list(row['light']))
    def res(q):
        o = F.lab(full(c, P, q[:3], 1 + q[3:]))
        return np.concatenate([W_GLOBAL * (F.stats(o) - T), W_AREA * (F.area_stats(o, Mc) - TA)])
    q0 = np.zeros(6); lo = np.array([-15] * 3 + [-0.4] * 3, float); hi = np.array([15] * 3 + [0.8] * 3, float)
    print('start cost', (res(q0) ** 2).sum())
    s = least_squares(res, q0, bounds=(lo, hi), diff_step=1e-2, max_nfev=80)
    print('fit cost', 2 * s.cost, 'q', s.x)
    o = {'hue': [round(float(x), 2) for x in s.x[:3]], 'chroma': [round(float(1 + x), 3) for x in s.x[3:]]}
    json.dump(o, open(out, 'w')); print(json.dumps(o))
    L = F.lab(full(c, P, s.x[:3], 1 + s.x[3:])); A = F.area_stats(L, Mc); 
    for n, i in zip(F.BOX, range(3)):
        a, b, l = A[3 * i] * 4, A[3 * i + 1] * 4, A[3 * i + 2] * 5
        print(n, 'h %.1f C %.1f L %.1f' % (np.degrees(np.arctan2(b, a)) % 360, np.hypot(a, b), l))
