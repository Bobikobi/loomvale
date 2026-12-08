"""plate_cuts.py on synthetic plates: a straight cut is found, a drawn edge and a striped texture are not, and the camp's mend leaves every
pixel outside its box as it was and no straight cut inside it."""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import plate_cuts as pc  # noqa: E402

SAND = np.array([214, 190, 140])
GRASS = np.array([96, 140, 52])


def textured(h, w, seed=1):
    rng = np.random.default_rng(seed)
    return rng.normal(0, 6, (h, w, 1))


def paint(mask, seed=1):
    """sand where mask, grass elsewhere, each with a little grain"""
    h, w = mask.shape
    img = np.where(mask[..., None], SAND, GRASS) + textured(h, w, seed)
    return np.clip(np.rint(img), 0, 255).astype(np.uint8)


class Find(unittest.TestCase):
    def test_a_straight_cut_is_found(self):
        mask = np.zeros((160, 160), bool)
        mask[40:120, :80] = True            # a patch of grass meets the sand along column 79 for 80 rows
        mask[:40, :] = True
        mask[120:, :] = True
        found = pc.cuts(paint(mask))
        cols = [c for c in found if c[0] == 'col']
        self.assertTrue(any(c[1] == 79 and c[3] - c[2] >= 60 for c in cols), found)

    def test_a_wandering_drawn_edge_is_not_a_cut(self):
        y, x = np.mgrid[0:160, 0:160]
        mask = x < 80 + 7 * np.sin(y / 9.0) + 3 * np.sin(y / 3.1)
        self.assertEqual(pc.cuts(paint(mask)), [])

    def test_a_striped_texture_is_not_a_cut(self):
        y, x = np.mgrid[0:160, 0:160]
        mask = (y // 6) % 2 == 0            # paving courses: every row edge has a twin a few px away
        self.assertEqual([c for c in pc.cuts(paint(mask)) if c[0] == 'row'], [])

    def test_the_scene_border_is_not_a_cut(self):
        mask = np.ones((160, 200), bool)
        img = paint(mask)
        img[:, 150:] = 0                    # the tile padded past the scene's width
        self.assertEqual(pc.cuts(img, size=(150, 160)), [])


def camp(h=1000, w=800):
    """the camp's bank in miniature at its own coordinates: a wandering water line and a sand strip beside it; in rows 743 to 859 a patch
    has cut the sand along column 668 with grass beyond; from row 860 down the water reaches 673 and the sand starts again at row 910"""
    y, x = np.mgrid[0:h, 0:w]
    shore = 649 + 4 * np.sin(y / 5.0) + 2 * np.sin(y / 2.3)
    line = np.where(y >= 860, 673 + 4 * np.sin(y / 5.0) + 2 * np.sin(y / 2.3), shore)
    sand_to = line + 30 + 4 * np.sin(y / 5.0) + 3 * np.sin(y / 2.3)
    sand_to = np.where((y >= 743) & (y < 860), 668, sand_to)
    sand_to = np.where((y >= 860) & (y < 910), 678, sand_to)
    img = np.where((x <= sand_to)[..., None], SAND, GRASS).astype(float)
    img[x <= line] = [40, 110, 160]
    img += textured(h, w, 3)
    return np.clip(np.rint(img), 0, 255).astype(np.uint8)


def water_to(plate, row):
    return int(np.argmax(~pc.is_water(plate[row, 600:720]))) + 600


class Mend(unittest.TestCase):
    def test_the_mend_removes_the_cut_and_touches_only_its_box(self):
        day = camp()
        night = np.full_like(day, 128)
        night[..., 2] = 255
        self.assertTrue(any(c[0] == 'col' and c[1] == 668 for c in pc.cuts(day)))
        d2, n2 = pc.mend(day, night)
        self.assertEqual([c for c in pc.cuts(d2) if 640 <= (c[1] if c[0] == 'col' else c[2]) <= 720], [])
        y0, y1, x0, x1 = pc.camp_map(day)[0]
        outside = np.ones(day.shape[:2], bool)
        outside[y0:y1, x0:x1] = False
        self.assertTrue((d2[outside] == day[outside]).all())
        self.assertTrue((n2[outside] == night[outside]).all())

    def test_a_mended_plate_is_not_mended_again(self):
        day = camp()
        self.assertTrue(pc.has_camp_cut(day))
        self.assertFalse(pc.has_camp_cut(pc.mend(day, day.copy())[0]))

    def test_the_water_line_has_no_step(self):
        day = camp()
        d2, _ = pc.mend(day, day.copy())
        self.assertGreater(water_to(day, 860) - water_to(day, 859), 15)
        steps = [abs(water_to(d2, y + 1) - water_to(d2, y)) for y in range(700, 960)]
        self.assertLessEqual(max(steps), 5)                        # the shore wiggles by up to 3 px a row; the cut stepped 24
        self.assertEqual(water_to(d2, 700), water_to(day, 700))    # above the mend the shore is where it was

    def test_no_grass_blade_grows_on_the_new_sand(self):
        day = camp()
        m = pc.camp_map(day)
        d2 = pc.apply_map(day, *m)
        green = lambda a: (a[..., 1].astype(int) > a[..., 0].astype(int) + 20) & ~pc.is_water(a)
        mask = np.where(green(day), 255, 0).astype(np.uint8)
        moved = pc.mend_mask(m, mask)
        sand = lambda a: (a[..., 0].astype(int) > 170) & (a[..., 1].astype(int) > 150)
        box = np.s_[750:900, 640:710]
        self.assertGreater(int(((mask == 255) & sand(d2))[box].sum()), 200)
        self.assertLess(int(((moved == 255) & sand(d2))[box].sum()), 40)

    def test_the_baked_water_follows_the_new_line(self):
        day = camp()
        m = pc.camp_map(day)
        d2 = pc.apply_map(day, *m)
        h, w = 250, 200
        wet = pc.is_water(day[:h * pc.ART, :w * pc.ART]).reshape(h, pc.ART, w, pc.ART).mean((1, 3)) >= 0.5
        field = np.zeros((h, w, 4), np.uint8)
        field[..., 0] = pc.shore_distance(wet, np.arange(h), np.arange(w))
        field[wet, 1] = 200
        field[..., 2] = np.minimum(field[..., 0], field[..., 1])
        field[wet, 3] = 255
        f2, base2 = pc.mend_water(m, d2, field, np.zeros_like(field))
        row = 830 // pc.ART
        self.assertGreater(int((f2[row, :, 3] > 0).sum()), int((field[row, :, 3] > 0).sum()) + 2)
        self.assertTrue((f2[f2[..., 3] == 0] == 0).all())
        new_wet = (f2[..., 3] > 0) & ~wet
        self.assertTrue((f2[new_wet, 0] > 0).all() and (f2[new_wet, 1] == 200).all())
        self.assertAlmostEqual(int(base2[row, 640 // pc.ART, 0]), int((d2[row * 4:row * 4 + 4, 640:644] @ pc.LUMA).mean().round()), delta=1)


if __name__ == '__main__':
    unittest.main()
