"""Measures the painted valley's own colour ramps once, for the build-time harmoniser (tools/src/kit/harmonise.ts, lane valley-scale-59, F7).

  python3 -I tools/kit-harmonise/land-ramps.py <dir of the plate's tiles> tools/src/kit/land-ramps.json

Reads the packed object pieces (`objects-<i>-<j>.webp`, real alpha; the night variants are skipped) of one painted scene, takes the opaque pixels, sorts them
into three hue families (green, warm wood and earth, stone) and writes, per family, six ramp steps: the mean colour of the pixels of each luma band, dark to
light. The bundle reads only the JSON, never the plate (the plate is a downloaded asset that CI does not always hold). Needs Pillow and numpy.
"""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
px = []
for f in sorted(glob.glob(os.path.join(src, 'objects-[0-9]-[0-9].webp'))):
    a = np.array(Image.open(f).convert('RGBA'))
    px.append(a[a[..., 3] > 200][:, :3])
px = np.concatenate(px).astype(np.float64)
mx, mn = px.max(1) / 255, px.min(1) / 255
r, g, b = px[:, 0] / 255, px[:, 1] / 255, px[:, 2] / 255
d = mx - mn + 1e-9
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-9), 0)
hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
luma = 0.299 * px[:, 0] + 0.587 * px[:, 1] + 0.114 * px[:, 2]
FAMILIES = {
    'green': (hue >= 65) & (hue < 170) & (sat > 0.18),
    'wood': (hue >= 15) & (hue < 55) & (sat > 0.18) & (sat <= 0.5),
    'stone': sat <= 0.18,
}
result = {'scene': os.path.basename(os.path.dirname(os.path.abspath(src.rstrip('/')))), 'pixels': int(len(px)), 'families': {}}
for name, m in FAMILIES.items():
    cuts = np.percentile(luma[m], [0, 15, 35, 55, 75, 92, 100])
    steps = []
    for lo, hi in zip(cuts[:-1], cuts[1:]):
        band = m & (luma >= lo) & (luma <= hi)
        steps.append([int(round(v)) for v in px[band].mean(0)])
    result['families'][name] = {'share': round(float(m.mean()), 3), 'steps': steps}
with open(out, 'w') as fh:
    json.dump(result, fh, indent=1)
    fh.write('\n')
print(json.dumps({k: v['steps'] for k, v in result['families'].items()}))
