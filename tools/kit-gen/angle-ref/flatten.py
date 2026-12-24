"""A solid's render cut to hard art pixels: each block of the render becomes one pixel, solid or clear, in at most `levels` steps, centred on the grid.

  python3 tools/kit-gen/angle-ref/flatten.py <render.png> <out.png> <width> <height> [levels]
"""
import sys
import numpy as np
from PIL import Image

src, out, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
levels = int(sys.argv[5]) if len(sys.argv) > 5 else 8
a = np.asarray(Image.open(src).convert("RGBA")).astype(float)
ss = a.shape[0] // 64
b = a.reshape(64, ss, 64, ss, 4)
alpha = b[..., 3].mean(axis=(1, 3))
grey = (b[..., :3] * b[..., 3:]).sum(axis=(1, 3)) / np.maximum(b[..., 3].sum(axis=(1, 3)), 1)[..., None]
on = alpha >= 128
# a tip one pixel high at the left or right end of the shape: the drawer keeps it as a nib of ink (the pit, 22.12)
n = np.pad(on, 1)
on &= n[:-2, 1:-1] | n[2:, 1:-1]
ys, xs = np.where(on)
on, grey = on[ys.min():ys.max() + 1, xs.min():xs.max() + 1], grey[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
if on.shape[1] > w or on.shape[0] > h:
    raise SystemExit(f"the solid is {on.shape[1]}x{on.shape[0]}, larger than {w}x{h}")
step = 255 / (levels - 1)
grey = np.round(np.clip(grey, 0, 255) / step) * step
p = np.zeros((h, w, 4), np.uint8)
y0, x0 = (h - on.shape[0]) // 2, (w - on.shape[1]) // 2
p[y0:y0 + on.shape[0], x0:x0 + on.shape[1], :3] = grey
p[y0:y0 + on.shape[0], x0:x0 + on.shape[1], 3] = np.where(on, 255, 0)
p[p[..., 3] == 0] = 0
Image.fromarray(p).save(out)
print(f"{out}: solid {on.shape[1]}x{on.shape[0]}")
