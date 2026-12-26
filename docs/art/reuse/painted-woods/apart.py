"""Gives a set tree another whole tree of the same plate where its own drawing stood too close to its copy (the owner's rule of 07.12: no recognisable object twice close together).
python3 apart.py PLATE_DIR [--write]   (the plate as in place.py; without --write it only counts). No drawing, no model: a swapped tree is cut and reduced as pack.py does, to the
height its place already has. No tree moves; a tree that is not in SWAP keeps its own pixels. Run once on the woods of 06.12; run again it finds nothing to swap."""
import json, math, sys
import numpy as np
from PIL import Image
import woodlib as W

NEAR = 5 * 64          # scene px: half the width of the view (10 x 5.6 tiles)
FAR = 11.5 * 64        # the screen's diagonal
SWAP = {'w01': 106, 'w02': 287, 'w03': 356, 'w07': 349, 'w08': 349, 'w09': 239, 'w10': 388, 'w11': 288, 'w12': 106, 'w14': 287, 'w15': 388, 'w19': 287, 'w20': 356, 'w21': 356}
# ground the plate painted against the trunk, and one fleck beside a crown, that came along in the piece: cut off (x0, y0, x1, y1 in the piece)
TRIM = {287: [(8, 62, 31, 78)], 388: [(14, 66, 41, 81), (54, 68, 64, 78)], 349: [(0, 34, 7, 52)]}
BASE = '../../../../game/painted/valley-v1.woods'

P = W.Plate(sys.argv[1]); ob = P.sc['objects']
data = json.load(open(BASE + '.json')); trees = data['trees']; sheet = np.array(Image.open(BASE + '.png').convert('RGBA'))

def count(limit):
    d = lambda a, b: math.hypot(a[0] - b[0], a[1] - b[1]); at = lambda t: (t['x'], t['y'])
    out = [(a['id'], b['id'], a['src'], round(d(at(a), at(b)) / 64, 1)) for i, a in enumerate(trees) for b in trees[i + 1:] if a['src'] == b['src'] and d(at(a), at(b)) <= limit]
    for t in trees:
        o = ob[t['src']]; g = d(at(t), (o['fx'], o['fy']))
        if g <= limit: out.append((t['id'], 'the plate', t['src'], round(g / 64, 1)))
    return out

def cut(src, h):
    r = P.piece(src)
    for x0, y0, x1, y1 in TRIM.get(src, []): r[y0:y1, x0:x1] = 0
    r, _ = W.largest(r); ys = np.nonzero((r[..., 3] >= 128).any(1))[0]; xs = np.nonzero((r[..., 3] >= 128).any(0))[0]
    r = r[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]
    red = W.reduce(r, h / r.shape[0])
    assert red.shape[0] == h, (src, h, red.shape)
    return red

for name, lim in (('within 5 tiles', NEAR), ('within 11.5 tiles', FAR)): print('before', name, len(count(lim)))
frames = {}; changed = 0
for t in trees:
    want = SWAP.get(t['id'], t['src'])
    if want == t['src']: frames[t['id']] = sheet[t['sy']:t['sy'] + t['h'], t['sx']:t['sx'] + t['w']].copy(); continue
    red = cut(want, t['h']); fx, fy, _, wid = W.foot(red); changed += 1
    t.update(src=want, w=red.shape[1], h=red.shape[0], fx=round(fx, 1), fy=int(fy), cw=int(wid)); frames[t['id']] = red
print('changed', changed, 'of', len(trees))
for name, lim in (('within 5 tiles', NEAR), ('within 11.5 tiles', FAR)): print('after', name, len(count(lim)), count(lim) if lim == NEAR else '')
if '--write' in sys.argv:
    SHEET_W = 1024; x = y = rowh = 0                 # shelf-pack, as pack.py
    for t in sorted(trees, key=lambda t: (-t['h'], t['id'])):
        if x + t['w'] + 2 > SHEET_W: x = 0; y += rowh + 2; rowh = 0
        t['sx'], t['sy'] = x, y; x += t['w'] + 2; rowh = max(rowh, t['h'])
    out = np.zeros((y + rowh, SHEET_W, 4), np.uint8)
    for t in trees: out[t['sy']:t['sy'] + t['h'], t['sx']:t['sx'] + t['w']] = frames[t['id']]
    data['sheet'] = {'w': SHEET_W, 'h': int(y + rowh)}
    # the stones' frames lay on the sheet as it was: they go, and stones.py cuts them again
    if data.pop('stones', None): print('the stones are off the sheet: run stones.py PLATE OUT now')
    Image.fromarray(out).save(BASE + '.png', optimize=True); json.dump(data, open(BASE + '.json', 'w'), separators=(',', ':'))
