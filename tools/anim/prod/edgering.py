# edgering.py DIR...: the outermost ring of opaque pixels (touching transparency) that is lighter than its inner neighbours by a wide step takes the
# inner neighbours' median colour; with no inner neighbour at all (a lone speck) it goes. Replaces despeckle.py for the flood cut (a white beard's edge
# is not lighter than its own inner pixels, so it stays). Prints how many pixels were recoloured / removed.
import sys, glob
import numpy as np
from PIL import Image
STEP = 40
for d in sys.argv[1:]:
    rec = rem = 0
    for f in sorted(glob.glob(d + '/f*.png')):
        a = np.array(Image.open(f).convert('RGBA'))
        op = a[..., 3] >= 128; h, w = op.shape
        p = np.pad(op, 1)
        edge = op & ~(p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:])
        inner = op & ~edge
        lum = a[..., :3].astype(float).mean(2)
        out = a.copy()
        for y, x in zip(*np.nonzero(edge)):
            ys, xs = slice(max(0, y - 1), y + 2), slice(max(0, x - 1), x + 2)
            m = inner[ys, xs]
            if not m.any():
                nb = op[ys, xs].sum() - 1
                if nb == 0: out[y, x] = 0; rem += 1     # a lone speck (a thin line's tip is kept)
                continue
            if lum[y, x] - lum[ys, xs][m].mean() > STEP:
                out[y, x, :3] = np.median(a[ys, xs, :3][m], axis=0).astype(np.uint8); rec += 1
        Image.fromarray(out).save(f)
    print(d.rsplit('/', 1)[-1], 'edge ring: recoloured', rec, 'removed', rem)
