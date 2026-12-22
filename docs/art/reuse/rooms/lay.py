"""The rooms' floor and back wall, laid from one drawing of ours: the pier, draft e930fb1cf15b903b (drafts store, `.full.png`). No shape is drawn here: a board is a stretch of
the pier's deck with the seam under it, brought to its size, laid flat for the floor or stood upright for the wall, and its tones go to the card's ramps by lightness
(docs/design/places/valley-room.md). In the floor the board that crosses a tile's edge is one stretch of the drawing in all three tiles, so any two tiles join with no cut; inside
a tile two boards meet at a joint, or along the least visible path. The pictures then go through the kit's importer (`importTile`, no outline), which changes no pixel of them.

    python3 lay.py <e930fb1cf15b903b.full.png> <out folder>
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

pier = Image.open(sys.argv[1]).convert('RGB')
OUT = Path(sys.argv[2])
rgb = lambda s: np.array([int(s[i:i + 2], 16) for i in (1, 3, 5)], float)
light = lambda a: a @ np.array([.299, .587, .114])
BOARDS = [(394, 449), (449, 503), (503, 558), (743, 798), (798, 852), (852, 906), (906, 960), (960, 1010)]  # each deck board with the seam under it, rows of the pier
LEFT, RIGHT = 345, 700
FLOOR = [(40, '#3d2618'), (66, '#6e4226'), (94, '#7e5d3c'), (142, '#9e6b3c'), (255, '#a8834f')]
WALL = [(30, '#1f1210'), (46, '#2a1810'), (60, '#3d2618'), (86, '#5e2e20'), (140, '#6e4226'), (255, '#7f452a')]
BEAM = [(34, '#1f1210'), (60, '#3d2618'), (128, '#6e4226'), (150, '#7e5d3c'), (255, '#9e6b3c')]
SKIRTING = [(34, '#1f1210'), (60, '#2a1810'), (92, '#3d2618'), (131, '#5e2e20'), (255, '#7f452a')]


def board(k, h, flip=False, scale=5.0):
    y0, y1 = BOARDS[k]
    a = np.asarray(pier.crop((LEFT, y0, RIGHT, y1)).resize((round((RIGHT - LEFT) / scale), h), Image.BOX))
    return a[:, ::-1] if flip else a


def ramp(a, stops):
    l, out = light(a[..., :3].astype(float)), np.zeros(a.shape[:2] + (3,), np.uint8)
    done = np.zeros(l.shape, bool)
    for top, colour in stops:
        m = ~done & (l <= top)
        out[m] = rgb(colour)
        done |= m
    return out


# ---- the floor: three tiles of four boards
H, EDGE = 16, 52
strip = lambda k, flip, o: board(k, H, flip, 2.9)[:, o:o + 2 * EDGE].astype(float)


def join(right, left, x0=64 - EDGE, x1=EDGE):
    """A row with no joint: `right` runs from the tile's left edge, `left` to its right edge; they meet on the path where they differ least."""
    cost = np.abs(right[:, x0:x1] - left[:, 0:x1 - x0]).sum(2)
    for y in range(1, H):
        p = np.pad(cost[y - 1], 1, constant_values=1e9)
        cost[y] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
    path = [int(cost[-1].argmin())]
    for y in range(H - 2, -1, -1):
        lo = max(0, path[-1] - 1)
        path.append(lo + int(cost[y][lo:path[-1] + 2].argmin()))
    out = np.zeros((H, 64, 3))
    for y, j in enumerate(path[::-1]):
        out[y, :x0 + j], out[y, x0 + j:] = right[y, :x0 + j], left[y, j:]
    return out


def marks(k, flip, o):
    l = light(strip(k, flip, o))[:H - 3]
    return int((l < 60).sum()) * 3 + int((l < 94).sum())


calm = sorted(min((marks(k, f, o), k, f, o) for f in (False, True) for o in range(0, 18, 3)) for k in range(8))[:4]  # the calmest stretch of the four calmest boards
ROWS = [calm[i][1:] for i in (2, 0, 3, 1)]
JOINTS = [[22, None, 45, None], [None, 40, None, 18], [34, None, None, 30]]
for name, joints in zip(('planks', 'planks_1', 'planks_2'), JOINTS):
    rows = []
    for (k, flip, o), j in zip(ROWS, joints):
        s = strip(k, flip, o)
        right, left = s[:, EDGE:], s[:, :EDGE]
        if j is None:
            row = join(right, left)
        else:
            row = np.concatenate([right[:, :j], left[:, j - 64:]], 1)
            row[:, j] = board(k, H)[-1, 20:20 + H]  # the joint is the seam under the same board, stood upright
        q = ramp(row, FLOOR)
        # a dark nub over the seam would come back in every tile: that column's foot is taken from the clean one beside it
        nub = (light(q.astype(float))[H - 6:H - 3] < 60).any(0)
        clean = np.where(~nub)[0]
        for x in np.where(nub)[0]:
            q[H - 6:, x] = q[H - 6:, clean[np.abs(clean - x).argmin()]]
        rows.append(q)
    Image.fromarray(np.concatenate(rows, 0)).save(OUT / f'{name}.png')

# ---- the back wall: two runs of ten upright boards under a beam, on a skirting board
SHADE = {'#7f452a': '#6e4226', '#6e4226': '#5e2e20', '#5e2e20': '#3f1e17', '#3f1e17': '#2a1810'}


def run(order, name):
    boards = np.concatenate([np.rot90(board(k, w, flip, 355 / 164)) for k, w, flip in order], 1)
    assert boards.shape[1] == 224
    out = np.zeros((192, 224, 3), np.uint8)
    flat = lambda a, b, h: np.concatenate([board(a, h, False, 355 / 112), board(b, h, True, 355 / 112)], 1)[:, :224]
    out[:18], out[18:182], out[182:] = ramp(flat(7, 7, 18), BEAM), ramp(boards, WALL)[:164], ramp(flat(6, 5, 10), SKIRTING)
    for y in range(18, 26):  # the beam's shade: one step down the ramp
        row = out[y].copy()
        for a, b in SHADE.items():
            out[y][(row == rgb(a)).all(1)] = rgb(b)
    Image.fromarray(out).save(OUT / f'{name}.png')


run([(0, 24, 0), (5, 21, 1), (2, 23, 0), (7, 22, 1), (1, 24, 1), (3, 21, 0), (6, 23, 0), (4, 22, 1), (0, 22, 1), (5, 22, 0)], 'room_wall_left')
run([(6, 22, 1), (2, 23, 1), (7, 22, 0), (0, 22, 1), (3, 23, 1), (1, 21, 0), (4, 24, 0), (5, 22, 1), (2, 23, 0), (6, 22, 0)], 'room_wall_right')
