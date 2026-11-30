#!/usr/bin/env python3
"""look_areas.py REF_NOGRADE.png F1.png F2.png ... TARGET.png : mean Lab hue angle h*, chroma C* and L* of the three largest areas (roof, path, grass) per frame.
roof and path are fixed boxes (the layout is the same in the engine and the target); grass = the green-olive pixels (L*>35, h* 70-140) of the meadow box. Masks come from the reference (ungraded) frame for the engine frames; the target takes the same boxes and the same rule on itself."""
import sys, numpy as np
from PIL import Image
from skimage.color import rgb2lab
BOX = {'roof': (900, 20, 1150, 230), 'path': (60, 230, 520, 420), 'grass': (1500, 560, 1900, 1000)}
def lab(p):
    im = Image.open(p).convert('RGB')
    if im.size != (1920, 1080): im = im.resize((1920, 1080), Image.LANCZOS)   # the boxes are in 1920 x 1080 pixels
    return rgb2lab(np.asarray(im, np.float32) / 255)
def hue(L): return np.degrees(np.arctan2(L[..., 2], L[..., 1])) % 360
def mask(L, name):
    x0, y0, x1, y1 = BOX[name]; m = np.zeros(L.shape[:2], bool); m[y0:y1, x0:x1] = True
    if name == 'grass':
        h = hue(L); m &= (L[..., 0] > 35) & (h > 70) & (h < 140)
    return m
def stats(L, m):
    a, b = L[..., 1][m].mean(), L[..., 2][m].mean()
    return np.degrees(np.arctan2(b, a)) % 360, np.hypot(a, b), L[..., 0][m].mean(), int(m.sum())
if __name__ == '__main__':
    ref = lab(sys.argv[1]); frames = sys.argv[2:]; target = frames[-1]   # the target is always the LAST picture, by position, never by its name
    print('%-34s' % '', *['%24s' % n for n in BOX])
    for f in frames:
        L = lab(f); is_t = f == target
        row = []
        for n in BOX:
            m = mask(L if is_t else ref, n) if n == 'grass' else mask(L, n)
            h, c, l, k = stats(L, m); row.append('h %5.1f C %4.1f L %4.1f (%d)' % (h, c, l, k))
        print('%-34s' % f[-34:], *['%24s' % r for r in row])
