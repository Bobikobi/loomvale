"""stair_relief.py on a synthetic flight: the contact shade lies on the tread past each riser, `depth` px deep, and nothing else in the relief moves."""
import hashlib
import json
import os
import sys
import tempfile
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import stair_relief as sr  # noqa: E402

H, W = 120, 80


def plate():
    """a flight running down the picture: 8 rows of tread (bright), 4 of riser (dark), three times, between rows 20 and 56"""
    luma = np.full((H, W), 140.0)
    for k in range(3):
        top = 20 + 12 * k
        luma[top:top + 8, 20:60] = 190
        luma[top + 8:top + 12, 20:60] = 70
    return luma


class Shade(unittest.TestCase):
    def setUp(self):
        self.old = dict(sr.FLIGHTS)
        sr.FLIGHTS.clear()
        sr.FLIGHTS['S'] = ('y', 20, 56, 20, 60, +1, (0.7, 0.7))
        self.relief = np.zeros((H, W, 3), np.uint8)
        self.relief[...] = (128, 128, 255)
        self.pl = plate()

    def tearDown(self):
        sr.FLIGHTS.clear()
        sr.FLIGHTS.update(self.old)

    def test_the_risers_are_found_from_the_picture(self):
        prof = np.median(self.pl[20:56, 20:60], axis=1)
        self.assertEqual(sr.risers(prof), [(8, 11), (20, 23), (32, 35)])

    def test_only_the_tread_past_each_riser_changes(self):
        out = sr.apply(self.relief, self.pl, tilt=0.5, depth=4, step=0)
        changed = (out != self.relief).any(axis=-1)
        rows = sorted(set(np.nonzero(changed)[0]))
        self.assertEqual(rows, [32, 33, 34, 35, 44, 45, 46, 47])
        self.assertTrue(changed[32, 20:60].all() and not changed[32, :20].any() and not changed[32, 60:].any())
        self.assertFalse(changed[:20].any() or changed[48:].any())

    def test_the_shade_fades_with_depth_and_tilts_toward_the_chosen_side(self):
        out = sr.apply(self.relief, self.pl, tilt=0.5, depth=4, step=0).astype(int)
        r = [out[row, 40, 0] - 128 for row in (32, 33, 34, 35)]
        self.assertTrue(r[0] > r[1] > r[2] > 0, r)
        self.assertTrue(out[32, 40, 1] > 128 and out[32, 40, 2] < 255)

    def test_other_flights_and_the_colour_stay_as_they_were(self):
        out = sr.apply(self.relief, self.pl, tilt=0.5, depth=4, only={'nothing'}, step=0.05)
        self.assertTrue((out == self.relief).all())

    def test_each_tread_below_the_top_one_is_turned_a_little_more(self):
        out = sr.apply(self.relief, self.pl, tilt=0, depth=4, step=0.05).astype(int)
        mids = [out[row, 40, 0] - 128 for row in (24, 36, 48)]   # the top tread, the next, the one below that
        self.assertEqual(mids[0], 0)
        self.assertGreater(mids[1], 0)
        self.assertGreater(mids[2], mids[1])

    def test_a_segmented_flight_shades_only_where_the_riser_is_painted(self):
        pl = self.pl.copy()
        pl[28:32, 36:44] = 140            # the first riser is not painted across columns 36 to 43: rubble lies there
        sr.SEGMENTED = ('S',)
        try:
            out = sr.apply(self.relief, pl, tilt=0.5, depth=4, step=0)
        finally:
            sr.SEGMENTED = ('R2', 'R4')
        changed = (out != self.relief).any(axis=-1)
        self.assertTrue(changed[32, 24:33].all())       # the painted stretch (clear of the 5 px fade)
        self.assertFalse(changed[32, 38:42].any())      # the gap
        self.assertTrue(changed[44, 36:44].all())       # the next riser is painted all along

    def test_a_base_that_is_not_the_manifests_land_is_refused(self):
        with tempfile.TemporaryDirectory() as d:
            files = []
            for name in ('ground', 'ground-n'):
                for ux in range(sr.GRID[0]):
                    for uy in range(sr.GRID[1]):
                        b = f'{name}-{ux}-{uy}'.encode()
                        open(f'{d}/{name}-{ux}-{uy}.webp', 'wb').write(b)
                        files.append({'path': f'tiles/{name}-{ux}-{uy}.webp', 'sha256': hashlib.sha256(b).hexdigest()})
            man = f'{d}/m.json'
            json.dump({'files': files}, open(man, 'w'))
            self.assertEqual(sr.check_base(d, man), [])
            open(f'{d}/ground-n-0-0.webp', 'wb').write(b'an older plate')
            self.assertEqual(sr.check_base(d, man), ['tiles/ground-n-0-0.webp'])


if __name__ == '__main__':
    unittest.main()
