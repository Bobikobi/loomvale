"""Adds the three low pines to the valley's woods (game/painted/valley-v1.woods.png and .woods.json), after its trees and stones: python3 low_pines.py [--write]
Run last, after pack.py, apart.py --write and stones.py: those write the sheet again without the pines. Run twice it gives the same files.
The pines were drawn for the valley (low-pines/*.png: the finished cuts, one pixel an art px; where they came from: low-pines-review.json). No colour and no size is changed here."""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); BASE = os.path.join(HERE, '../../../../game/painted/valley-v1.woods')
KIND = 'props/low_pine'      # its relief is leaves with no dome (tools/src/kit/normals.ts), as the painting's own pieces have
# the drawing, where its foot stands (scene px) and the trunk's radius; one of each: a shape this plain to know stands once in the valley (the owner's rule of 07.12)
SET = [('spreading', 354, 743, 12), ('layered', 1108, 1252, 12), ('narrow', 1576, 1304, 12)]
SHEET_W = 1024

data = json.load(open(BASE + '.json')); old = np.array(Image.open(BASE + '.png').convert('RGBA'))
data['trees'] = [t for t in data['trees'] if t.get('kind') != KIND]
top = max(t['sy'] + t['h'] for t in data['trees'] + data.get('stones', [])) + 2       # the pines' own row, under everything else
pics = [np.array(Image.open(f'{HERE}/low-pines/{n}.png').convert('RGBA')) for n, *_ in SET]
sheet = np.zeros((top + max(p.shape[0] for p in pics), SHEET_W, 4), np.uint8); sheet[:top - 2] = old[:top - 2]
at = 0
for (name, x, y, r), p in zip(SET, pics):
    h, w = p.shape[:2]; on = p[..., 3] >= 128; assert set(np.unique(p[..., 3])) <= {0, 255}, name
    foot = np.nonzero(on[-max(6, h // 18):].any(0))[0]; cols = np.nonzero(on.any(0))[0]
    sheet[top:top + h, at:at + w] = p
    data['trees'].append({'id': f'low-pine-{name}', 'src': f'low-pines/{name}', 'kind': KIND, 'age': 'old', 'x': x, 'y': y, 'sx': at, 'sy': top, 'w': w, 'h': h,
                          'fx': round(float(foot.mean()), 1), 'fy': h, 'cw': int(np.ptp(cols)) + 1, 'r': r})
    at += w + 2
data['sheet'] = {'w': SHEET_W, 'h': int(sheet.shape[0])}
print('sheet', SHEET_W, 'x', sheet.shape[0], [(t['id'], t['w'], t['h'], t['fx']) for t in data['trees'][-3:]])
if '--write' in sys.argv:
    Image.fromarray(sheet).save(BASE + '.png', optimize=True); json.dump(data, open(BASE + '.json', 'w'), separators=(',', ':'))
