"""Check crown silhouettes in the valley's served object and woodland atlases.

Run with python3 tools/art/test_crown_edges.py <public painted valley directory>.
"""
import json
import sys
import unittest
from math import hypot
from pathlib import Path

import numpy as np
from PIL import Image

from straight_edges import lab

# Maximum 11 art px and strictly shorter than the original straight run.
PLATES = {13: 27, 397: 17, 372: 16, 619: 16, 288: 14, 341: 1 + hypot(8, 8),
          384: 11, 347: 10, 339: 1 + hypot(6, 6), 349: 1 + hypot(6, 6),
          356: 1 + hypot(6, 6), 106: 1 + hypot(8, 8)}
WOODS = {'w01': 1 + hypot(3, 3), 'w08': 1 + hypot(4, 4), 'w11': 7, 'w21': 1 + hypot(5, 5)}


def longest_run(picture):
    """The longest level, upright or 45-degree foliage outline, in art px."""
    alpha = np.pad(picture[..., 3] >= 128, 2)
    colors = lab(picture[..., :3])
    green = np.pad((colors[..., 0] >= 15) & (colors[..., 1] < -3), 2) & alpha
    return longest_outline(alpha, green)


def longest_outline(alpha, green):
    y, x = np.nonzero(alpha)
    best = 0
    for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, 1), (1, -1), (-1, -1)):
        edge = ~alpha[y + dy, x + dx] & alpha[y - dy, x - dx]
        if dx and dy:
            edge &= ~alpha[y, x + dx] | ~alpha[y + dy, x]
        edge &= green[y, x] | green[y - dy, x - dx] | green[y - 2 * dy, x - 2 * dx]
        ex, ey = x[edge], y[edge]
        along = ex if dy else ey
        across = dx * ex + dy * ey if dx and dy else (ey if dy else ex)
        order = np.lexsort((along, across))
        boundaries = np.flatnonzero(np.r_[True, (np.diff(along[order]) != 1)
                                          | (np.diff(across[order]) != 0), True])
        count = np.diff(boundaries).max()
        if count >= 3:
            best = max(best, 1 + (count - 1) * hypot(dx, dy))
    return best


def read_crowns(folder):
    scene = json.loads((folder / 'scene.json').read_text())
    sheets = [np.asarray(Image.open(folder / next(
        layer['file'] for layer in unit['layers'] if layer['name'] == 'objects')).convert('RGBA'))
        for unit in scene['tiles']['units']]
    for i, before in PLATES.items():
        obj = scene['objects'][i]
        assert obj['i'] == i
        unit, sx, sy = scene['tiles']['pieces'][i]
        yield f'V{i:03}', sheets[unit][sy:sy + obj['h'], sx:sx + obj['w']], before
    woods = json.loads((folder / 'woods.json').read_text())
    sheet = np.asarray(Image.open(folder / 'woods.png').convert('RGBA'))
    for row in woods['trees']:
        if row['id'] in WOODS:
            sx, sy, w, h = (row[key] for key in ('sx', 'sy', 'w', 'h'))
            yield row['id'], sheet[sy:sy + h, sx:sx + w], WOODS[row['id']]


def read_wind_at_rest(folder):
    scene = json.loads((folder / 'scene.json').read_text())
    for unit in scene['tiles']['units']:
        wind = json.loads((folder / unit['wind']).read_text())
        for sheet in wind['sheets']:
            frames = [row for row in sheet['place'] if row[0] in PLATES and row[2] == 0]
            if not frames:
                continue
            atlas = np.asarray(Image.open(folder / sheet['c']).convert('RGBA'))
            for i, lean, _, sx, sy in frames:
                obj = scene['objects'][i]
                x = sx + lean
                yield f'V{i:03}', atlas[sy:sy + obj['h'], x:x + obj['w']], PLATES[i]


class CrownEdges(unittest.TestCase):
    def test_crowns_as_served(self):
        crowns = list(read_crowns(VALLEY))
        self.assertEqual(len(crowns), len(PLATES) + len(WOODS))
        self.assert_runs(crowns)

    def test_baked_wind_at_rest(self):
        frames = list(read_wind_at_rest(VALLEY))
        self.assertCountEqual([name for name, _, _ in frames], [f'V{i:03}' for i in PLATES])
        self.assert_runs(frames)

    def assert_runs(self, crowns):
        for name, picture, before in crowns:
            with self.subTest(crown=name):
                run = longest_run(picture)
                self.assertLessEqual(run, 11, f'{name}: {run:.3f} art px')
                self.assertLess(round(run, 8), round(before, 8), f'{name}: {run:.3f} art px')


if __name__ == '__main__':
    VALLEY = Path(sys.argv.pop(1))
    unittest.main()
