"""Cuts the placed trees out of the plate and packs them into the woods sheet and its data (game/painted/valley-v1.woods.png and .woods.json).
python3 pack.py PLATE_DIR place.json OUT_DIR   (place.py wrote place.json). No drawing, no model: each tree is the plate's own pixels of one whole painted tree
(its largest connected piece), the young and the mid ones the same drawing reduced (woodlib.reduce)."""
import json, sys
import numpy as np
from PIL import Image
import woodlib as W

PLATE, PLACE, OUT = sys.argv[1:4]
P = W.Plate(PLATE); data = json.load(open(PLACE)); trees = data['trees']
cuts = {}
for t in trees:
    key = (t['id'], t['k'])
    if key not in cuts:
        r, frac = W.largest(P.piece(t['id'])); red = W.reduce(r, t['k']); fx, fy, _, wid = W.foot(red); cuts[key] = (red, fx, fy, wid)
# shelf-pack, 1024 wide
SHEET_W = 1024; x = y = rowh = 0; where = {}
for key, (red, *_r) in sorted(cuts.items(), key=lambda kv: -kv[1][0].shape[0]):
    h, w = red.shape[:2]
    if x + w + 2 > SHEET_W: x = 0; y += rowh + 2; rowh = 0
    where[key] = (x, y); x += w + 2; rowh = max(rowh, h)
SHEET_H = y + rowh
sheet = np.zeros((SHEET_H, SHEET_W, 4), np.uint8)
for key, (sx, sy) in where.items():
    red = cuts[key][0]; sheet[sy:sy + red.shape[0], sx:sx + red.shape[1]] = red
Image.fromarray(sheet).save(f'{OUT}/valley-v1.woods.png', optimize=True)
rows = []
for n, t in enumerate(trees):
    red, fx, fy, wid = cuts[(t['id'], t['k'])]; sx, sy = where[(t['id'], t['k'])]
    rows.append({'id': f"w{n + 1:02d}", 'src': t['id'], 'age': t['age'], 'x': t['x'], 'y': t['y'], 'sx': sx, 'sy': sy, 'w': red.shape[1], 'h': red.shape[0],
                 'fx': round(float(fx), 1), 'fy': int(fy), 'cw': int(wid), 'r': max(3, round(9 * red.shape[0] / 95))})
out = {'format': 1, 'scene': 'valley-v1', 'sheet': {'w': SHEET_W, 'h': int(SHEET_H)}, 'trees': rows,
       'shade': {'objects': [148, 152], 'strength': 1.0}}
json.dump(out, open(f'{OUT}/valley-v1.woods.json', 'w'), separators=(',', ':'))
print(len(rows), 'trees,', len(cuts), 'cuts, sheet', SHEET_W, 'x', SHEET_H)
