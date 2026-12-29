"""straight_edges.py: a house that keeps a band of grass above a level cut fails; a wall that is its own base, a short run, an inked base and a tree pass;
a band beside a piece fails on its own side, whichever it is; an exception holds only for the run and the side it was called on, and an unused one fails; the lake hut with
its lamp post in one piece, as it shipped in v0.1.23, is refused on its right side; house 403 of the valley as it was cut before #1357 is refused (red before)."""
import json
import os
import sys
import tempfile
import unittest

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import straight_edges as se  # noqa: E402

W, H = 200, 120
GRASS = (96, 140, 52)
WOOD = (122, 74, 40)
INK = (30, 20, 16)
BEFORE_359 = os.path.join(HERE, 'fixtures', 'straight-edges', 'hut-359-before')
BEFORE_403 = os.path.join(HERE, 'fixtures', 'straight-edges', 'house-403-before')


def grass(h, w, seed):
    rng = np.random.default_rng(seed)
    return np.clip(np.array(GRASS) + rng.integers(-6, 7, (h, w, 3)), 0, 255).astype(np.uint8)


def piece(w, h, band=0, ink=False, seed=1):
    """A wooden body w x h; its last `band` rows are grass (the ground baked above the cut); `ink` draws a dark base line instead."""
    a = np.zeros((h, w, 4), np.uint8)
    a[..., :3] = WOOD; a[..., 3] = 255
    if band: a[h - band:, :, :3] = grass(band, w, seed)
    if ink: a[h - 1, :, :3] = INK
    return a


def land(parts):
    """parts: [(kind, x0, y0, rgba)] -> (objects, crops, ground)."""
    objects = [dict(i=k, kind=kind, x0=x0, y0=y0, w=a.shape[1], h=a.shape[0], fy=y0 + a.shape[0] - 1) for k, (kind, x0, y0, a) in enumerate(parts)]
    return objects, [p[3] for p in parts], grass(H, W, 0)


class Measure(unittest.TestCase):
    def test_a_baked_band_fails_and_built_bases_pass(self):
        rows = {r[0]: r for r in se.measure(*land([('house', 10, 10, piece(40, 30, band=10)),           # a yard of grass above a level cut: the defect
                                                   ('house', 60, 10, piece(40, 30)),                    # the wall is its own base
                                                   ('house', 110, 10, piece(8, 30, band=10)),           # too short a run to be a cut
                                                   ('ruin', 130, 10, piece(40, 30, band=10, ink=True)),  # an inked base is drawn, not cut
                                                   ('oak', 10, 60, piece(40, 30, band=10))]), sides=('bottom',))}          # not a built piece
        self.assertEqual(set(rows), {0, 1, 2, 3})
        self.assertTrue(rows[0][7] and rows[0][2] >= 30 and rows[0][6] >= .9, rows[0])
        self.assertTrue(not rows[1][7] and rows[1][6] < .1, rows[1])
        self.assertTrue(not rows[2][7] and rows[2][2] < se.MIN_RUN, rows[2])
        self.assertTrue(not rows[3][7] and rows[3][2] == 0, rows[3])

    def test_a_band_fails_on_its_own_side_and_the_run_is_told_in_the_lands_px(self):
        flat, tall = piece(40, 30, band=10), piece(30, 40, band=10)
        # the same body with its band of grass at the bottom, the left, the top and the right
        for turns, side, a, want in ((0, 'bottom', flat, (50, 89, 79)), (3, 'left', tall, (50, 79, 50)), (2, 'top', flat, (50, 89, 50)), (1, 'right', tall, (50, 79, 89))):
            rows = se.measure(*land([('house', 50, 50, np.rot90(a, turns))]))
            self.assertEqual([r[8] for r in rows], list(se.SIDES))
            hit = [r for r in rows if r[7]]
            # a band 10 deep is under MIN_RUN on the two sides that end it
            self.assertEqual([r[8] for r in hit], [side], rows)
            self.assertEqual(hit[0][3:6], want)

    def test_lab_is_the_standard_one(self):
        got = se.lab(np.array([[[255, 255, 255], [0, 0, 0], [255, 0, 0], [96, 140, 52]]], np.uint8))[0]
        want = [(100.0, 0.0, 0.0), (0.0, 0.0, 0.0), (53.24, 80.09, 67.20), (53.48, -30.37, 41.17)]   # skimage.color.rgb2lab, D65
        for g, w in zip(got, want): np.testing.assert_allclose(g, w, atol=0.05)


class Exceptions(unittest.TestCase):
    def setUp(self):
        self.rows = se.measure(*land([('house', 10, 10, piece(40, 30, band=10))]), sides=('bottom',))
        self.run = list(self.rows[0][2:6])
        self.tmp = tempfile.TemporaryDirectory(); self.path = os.path.join(self.tmp.name, 'ex.json')

    def tearDown(self): self.tmp.cleanup()

    def write(self, listed):
        with open(self.path, 'w') as f: json.dump({'test-land': listed}, f)

    def test_an_exception_holds_only_on_the_run_it_was_called_on(self):
        ids = {'0': 'aaaaaaaaaaaa'}
        self.write({'aaaaaaaaaaaa': dict(run=self.run, call='test: a built base', date='2026-12-15')})
        failing, excused, unused = se.check(self.rows, ids, 'test-land', self.path)
        self.assertEqual(([r[0] for r in failing], [r[0] for r in excused], unused), ([], [0], []))
        moved = list(self.run); moved[3] += 1                     # the cut moved by one row: the call no longer covers it
        self.write({'aaaaaaaaaaaa': dict(run=moved, call='test', date='2026-12-15')})
        failing, excused, unused = se.check(self.rows, ids, 'test-land', self.path)
        self.assertEqual(([r[0] for r in failing], unused), ([0], ['aaaaaaaaaaaa']))

    def test_an_exception_covers_one_side(self):
        rows = [r[:8] + ('left',) for r in self.rows]
        listed = dict(run=self.run, call='test: its own edge', date='2026-12-28')
        self.write({'aaaaaaaaaaaa': listed})
        failing, excused, unused = se.check(rows, {'0': 'aaaaaaaaaaaa'}, 'test-land', self.path)
        self.assertEqual((len(failing), excused, unused), (1, [], ['aaaaaaaaaaaa']))
        self.write({'aaaaaaaaaaaa:left': listed})
        failing, excused, unused = se.check(rows, {'0': 'aaaaaaaaaaaa'}, 'test-land', self.path)
        self.assertEqual((failing, len(excused), unused), ([], 1, []))

    def test_an_unused_or_bare_exception_is_refused(self):
        self.write({'000000000000': dict(run=self.run, call='test', date='2026-12-15')})
        self.assertEqual(se.check(self.rows, {'0': 'aaaaaaaaaaaa'}, 'test-land', self.path)[2], ['000000000000'])
        self.write({'aaaaaaaaaaaa': dict(run=self.run, call='test')})
        with self.assertRaises(SystemExit): se.check(self.rows, {'0': 'aaaaaaaaaaaa'}, 'test-land', self.path)


class RedBefore(unittest.TestCase):
    def test_house_403_as_it_was_cut_before_the_mend_is_refused(self):
        """The shipped valley before #1357: house 403 alone over its own ground (24 px round it), from that release's tiles."""
        scene, crops, ground = se.read_folder(BEFORE_403)
        rows = se.measure(scene['objects'], crops, ground)
        self.assertEqual([(r[0], r[8], r[2], r[6]) for r in rows if r[7]], [(403, 'bottom', 56, 0.86), (403, 'left', 22, 0.95), (403, 'right', 47, 0.86)])
        self.assertEqual(se.main(['--folder', BEFORE_403, '--check']), 1)

    def test_the_lake_hut_in_one_piece_with_its_lamp_post_is_refused_on_its_right_alone(self):
        """v0.1.23: the grass between the hut and its lamp post was baked into the hut and ended in an upright line beside the post. Its bottom passed, so nobody was told."""
        scene, crops, ground = se.read_folder(BEFORE_359)
        rows = se.measure(scene['objects'], crops, ground)
        self.assertEqual([(r[0], r[8], r[2], r[6]) for r in rows if r[7]], [(359, 'right', 17, 0.9)])
        self.assertEqual(se.main(['--folder', BEFORE_359, '--check']), 1)


if __name__ == '__main__':
    unittest.main()
