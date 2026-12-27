"""Cuts fallen stones out of the valley's own painted plate and adds them to the woods sheet as its `stones` (game/painted/valley-v1.woods.png and .woods.json).
python3 stones.py PLATE_DIR OUT_DIR   (PLATE_DIR: a built painted land, as woodlib.py reads it; OUT_DIR: game/painted). Run after pack.py and after apart.py --write, which write the trees alone.
No drawing, no model, no recolour, no scaling: every pixel is the plate's own, a single stone of a heap or a small heap whole. The fall that closes
the road before the broken arch until the player breaks it is four pictures of a few stones each, by the map tile they lie on, so that a part of it can go alone and takes the whole of its tile with it;
the four `loose` stones lie where a tile still shut would stop a walk on bare ground, each gone with its own part; the three `nook` stones lie west of the stone ring for good."""
import json, sys
from collections import deque
import numpy as np
from PIL import Image
import woodlib as W

# (plate object, the stone's left top inside it) or (plate object,) for the whole piece; then where its left and its lowest row lie, scene px
FALL = [((314, 14, 98), 1411, 686), ((570, 0, 0), 1445, 687), ((307, 137, 105), 1433, 679), ((314, 43, 126), 1472, 691), ((314, 111, 125), 1427, 680), ((314, 51, 98), 1511, 690),
        ((314, 79, 130), 1524, 692), ((307, 159, 84), 1452, 658), ((237, 42, 0), 1430, 634), ((524, 0, 3), 1476, 640), ((296,), 1452, 616), ((307, 179, 49), 1492, 655),
        ((331,), 1474, 612), ((314, 75, 136), 1492, 618), ((307, 224, 45), 1462, 592)]
SINGLE = [('nook-w', (307, 128, 76), 1254, 692), ('nook-c', (314, 155, 111), 1284, 702), ('nook-e', (161, 55, 85), 1302, 703)]
# a single stone laid a second time from the same frame, far from the first: where its left and its lowest row lie, scene px. They close two strips between the walls of the moor and the terraces
AGAIN = [('moor-fall', 'nook-w', 2334, 1086), ('terr-fall', 'nook-c', 2226, 1520)]
# a loose stone lies on a tile of the fall that no other of its stones reaches the edge of: 23,14 at its head and at its foot in the west, 24,14 at its foot in the east, 24,15 at its head in the east
LOOSE = [('arch-loose-head', (161, 74, 73), 1452, 573), ('arch-loose-west', (161, 81, 86), 1414, 606), ('arch-loose-east', (307, 217, 53), 1518, 604), ('arch-loose-corner', (314, 67, 118), 1510, 650)]
# the fall's pictures: the north part (both tiles of its row), then the row before the player from the south, its west tile and its east one. The stone on the seam of the two is a picture of its own, so a
# player beside it on the opened tile is drawn before it. The names go to the lines of the blocks file (`pieces`)
SEAM = (307, 159, 84)
WEST = [(314, 14, 98), (570, 0, 0), (307, 137, 105), (314, 111, 125), (237, 42, 0)]
PARTS = [('arch-fall-north', lambda k, low: low <= 618), ('arch-fall-seam', lambda k, low: k == SEAM), ('arch-fall-west', lambda k, low: k in WEST), ('arch-fall-east', lambda k, low: low > 618 and k != SEAM and k not in WEST)]
# a stone sorts this many rows over its lowest one, so a figure whose soles touch it is drawn before it
SORT = 4
# the west and the east part lie before a line she comes nearer to than their lowest stones (her foot at y 682 beside the stones at 690): they sort on that row, or they are drawn over her
SOUTH_SORT = 12
BRIGHT, LEAST, SHEET_H, FREE_X = 88, 60, 128, 782
# where each picture lies on the sheet, right of the trees
AT = {'arch-fall-west': (782, 0), 'arch-fall-east': (868, 0), 'arch-fall-north': (782, 80), 'arch-fall-seam': (944, 76), 'arch-loose-head': (840, 80), 'arch-loose-west': (864, 80), 'arch-loose-east': (889, 80),
      'arch-loose-corner': (906, 80), 'nook-w': (944, 0), 'nook-c': (944, 32), 'nook-e': (944, 54)}


def stone(piece, x0, y0):
    """One stone of a piece: the bright connected part whose cut starts at (x0, y0), with two px of its own dark outline; no green."""
    a = piece.astype(int); h, w = a.shape[:2]; on = a[..., 3] > 127; light = a[..., :3].sum(2) / 3; green = a[..., 1] > a[..., 0] + 4
    core = on & (light > BRIGHT) & ~green; seen = np.zeros((h, w), bool)
    for y, x in zip(*np.nonzero(core)):
        if seen[y, x]: continue
        q = deque([(y, x)]); seen[y, x] = True; m = np.zeros((h, w), bool); n = 0
        while q:
            b, c = q.popleft(); m[b, c] = True; n += 1
            for p, r in ((b + 1, c), (b - 1, c), (b, c + 1), (b, c - 1)):
                if 0 <= p < h and 0 <= r < w and core[p, r] and not seen[p, r]: seen[p, r] = True; q.append((p, r))
        if n < LEAST: continue
        for _ in range(2):
            g = m.copy(); g[1:] |= m[:-1]; g[:-1] |= m[1:]; g[:, 1:] |= m[:, :-1]; g[:, :-1] |= m[:, 1:]
            m |= g & on & ~core & (light <= BRIGHT) & ~green
        ys, xs = np.nonzero(m)
        if (xs.min(), ys.min()) != (x0, y0): continue
        out = piece[y0:ys.max() + 1, x0:xs.max() + 1].copy(); k = m[y0:ys.max() + 1, x0:xs.max() + 1]
        out[k, 3] = 255; out[~k] = 0
        return out
    raise SystemExit(f'no stone starts at {x0},{y0}')


def cut(plate, key):
    piece = plate.piece(key[0])
    if len(key) == 1:
        out = piece.copy(); on = out[..., 3] > 127; out[on, 3] = 255; out[~on] = 0
        return out
    out = stone(piece, key[1], key[2])
    # the flat slab behind these stones came along with them, cut off by the piece's own edge: it goes
    if key == (570, 0, 0): out[:, :13] = 0
    if key == (307, 128, 76):
        out[:5] = 0; out[:9, :28] = 0; out[:9, 50:] = 0
        out = out[5:]
    return out


def heap(plate, stones):
    """One picture of many stones, the nearer over the farther: the picture, its left column, its lowest row (scene px) and the pieces it came from."""
    laid = [(cut(plate, k), x, b) for k, x, b in sorted(stones, key=lambda s: s[2])]
    x0 = min(x for _, x, _ in laid); y0 = min(b - g.shape[0] for g, _, b in laid); x1 = max(x + g.shape[1] for g, x, _ in laid); y1 = max(b for _, _, b in laid)
    out = np.zeros((y1 - y0, x1 - x0, 4), np.uint8)
    for g, x, b in laid:
        on = g[..., 3] > 0; out[b - g.shape[0] - y0:b - y0, x - x0:x - x0 + g.shape[1]][on] = g[on]
    return out, x0, y1, sorted({k[0] for k, _, _ in stones})


if __name__ == '__main__':
    plate, folder = W.Plate(sys.argv[1]), sys.argv[2]
    data = json.load(open(f'{folder}/valley-v1.woods.json'))
    was = np.array(Image.open(f'{folder}/valley-v1.woods.png').convert('RGBA'))
    sheet = np.zeros((SHEET_H, was.shape[1], 4), np.uint8); trees = max(t['sy'] + t['h'] for t in data['trees']); sheet[:trees] = was[:trees]
    if any(t['sx'] + t['w'] > FREE_X for t in data['trees']): raise SystemExit(f'a tree of the sheet reaches past column {FREE_X}: move FREE_X')
    sheet[:, FREE_X:] = 0
    falls = [(name, *heap(plate, [k for k in FALL if of(k[0], k[2])])) for name, of in PARTS]
    rows = []
    for name, g, x, low, src in falls + [(n, cut(plate, k), x, b, [k[0]]) for n, k, x, b in LOOSE + SINGLE]:
        h, w = g.shape[:2]; at, down = AT[name]
        if at + w > sheet.shape[1] or down + h > SHEET_H or sheet[down:down + h, at:at + w].any(): raise SystemExit(f'{name} ({w}x{h}) does not fit at {at},{down}')
        sheet[down:down + h, at:at + w] = g
        up = SOUTH_SORT if name in ('arch-fall-west', 'arch-fall-east') else SORT
        rows.append({'id': name, 'src': src, 'x': x + w // 2, 'y': low - up, 'sx': at, 'sy': down, 'w': w, 'h': h, 'fx': w // 2, 'fy': h - up, 'kind': 'props/rubble'})
    for name, of, x, low in AGAIN:
        one = next(r for r in rows if r['id'] == of); rows.append({**one, 'id': name, 'x': x + one['fx'], 'y': low - SORT})
    data['sheet'] = {'w': int(sheet.shape[1]), 'h': SHEET_H}; data['stones'] = rows
    Image.fromarray(sheet).save(f'{folder}/valley-v1.woods.png', optimize=True)
    json.dump(data, open(f'{folder}/valley-v1.woods.json', 'w'), separators=(',', ':'))
    print(rows)
