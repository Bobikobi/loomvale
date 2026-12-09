#!/usr/bin/env python3
"""Tests of rowcut.py, the cutter of a bound's and a rearing animal's row: the order of a flipped row, and the rows it refuses.
No network, no files written outside a temp folder. Run: python3 -I tools/anim/creature/test_rowcut.py"""
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import rowcut  # noqa: E402

GREY = (128, 128, 128)
FUR = (150, 100, 60)


def figure(width, height=150):
    """A figure that has a left and a right: a block with its top-left corner away."""
    m = np.ones((height, width), bool)
    m[: height // 2, : width // 3] = False
    return m


def row(path, figures, extra=(), gap=120):
    width = sum(f.shape[1] + gap for f in figures) + gap
    height = max([300 if gap == 120 else 100] + [f.shape[0] + 100 for f in figures])
    im = np.full((height, width, 3), GREY, np.uint8)
    x = gap
    for f in figures:
        h, w = f.shape
        im[height - 50 - h:height - 50, x:x + w][f] = FUR
        x += w + gap
    for x0, y0, size in extra:
        im[y0:y0 + size, x0:x0 + size] = FUR
    Image.fromarray(im).save(path)
    return path


class Rows(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.dir = Path(self.temp.name)
        self.figures = [figure(150 + 12 * i) for i in range(8)]

    def cut(self, grid, out="out", **kw):
        rowcut.cut("hare", grid, "left", "run", self.dir / out, **kw)
        return [np.array(Image.open(p)) for p in sorted((self.dir / out).glob("*.png"))]

    def test_a_flipped_row_keeps_the_order_of_its_figures(self):
        plain = self.cut(row(self.dir / "a.png", self.figures), "a")
        flipped = self.cut(row(self.dir / "b.png", [f[:, ::-1] for f in self.figures]), "b", flip=True)
        self.assertEqual(len(plain), 8)
        for a, b in zip(plain, flipped):
            np.testing.assert_array_equal(a, b)

    def test_another_count_of_figures_stops_the_cut(self):
        with self.assertRaisesRegex(SystemExit, "7 figures, 8 expected"):
            self.cut(row(self.dir / "a.png", self.figures[:7]))

    def test_a_loose_part_beside_the_figures_stops_the_cut(self):
        with self.assertRaisesRegex(SystemExit, "loose pieces"):
            self.cut(row(self.dir / "a.png", self.figures, extra=[(30, 100, 40)]))

    def test_a_figure_outside_the_frame_stops_the_cut(self):
        # one figure as big as the others but far taller: at the row's one scale it cannot fit the frame
        with self.assertRaisesRegex(SystemExit, "outside the 128 px frame"):
            self.cut(row(self.dir / "a.png", self.figures[:7] + [figure(24, 1300)]))

    def test_an_earlier_cut_leaves_no_frame_behind(self):
        grid = row(self.dir / "a.png", self.figures)
        self.cut(grid)
        self.assertEqual(len(self.cut(row(self.dir / "b.png", self.figures[:6]), count=6)), 6)

    def test_a_mistyped_verb_or_view_is_refused(self):
        grid = row(self.dir / "a.png", self.figures)
        for view, verb in (("left", "Run"), ("side", "run")):
            with self.assertRaisesRegex(SystemExit, "KIND is one of"):
                rowcut.cut("hare", grid, view, verb, self.dir / "x")

    def test_a_graze_keeps_the_standing_animals_size_and_its_ground_row(self):
        # the first figure repeats the standing animal, the others are lower: the row's scale comes from the first only
        tall = [figure(60, 60)]
        low = [figure(64, 36) for _ in range(7)]
        rowcut.cut("hare", row(self.dir / "g.png", tall + low, gap=30), "front", "graze", self.dir / "g")
        out = [np.array(Image.open(p))[..., 3] > 0 for p in sorted((self.dir / "g").glob("hare_graze_front_f*.png"))]
        self.assertEqual(len(out), 8)
        idle = rowcut.sheet_frames(rowcut.K / "hare_idle_front.png")[0][..., 3] > 0
        self.assertAlmostEqual(out[0].sum() / idle.sum(), 1.0, delta=0.12)  # the first figure is as big as the standing animal
        self.assertTrue(all(o.sum() < out[0].sum() for o in out[1:]))  # a head-down animal is lower, so it covers less
        floor = np.nonzero(idle)[0].max()
        self.assertTrue(all(np.nonzero(o)[0].max() == floor for o in out))  # every figure on the standing animal's ground row

    def test_a_side_lead_stands_by_its_rear_hoof_and_its_loop_by_the_hind_feet(self):
        figs = [figure(60 + 4 * i, 60 - 4 * i) for i in range(4)]
        grid = row(self.dir / "l.png", figs, gap=30)
        rowcut.cut("hare", grid, "left", "graze", self.dir / "l", count=4, lead=2)
        out = [np.array(Image.open(p))[..., 3] > 0 for p in sorted((self.dir / "l").glob("hare_graze_left_f*.png"))]
        idle = rowcut.sheet_frames(rowcut.K / "hare_idle_left.png")[0][..., 3] > 0
        for o in out[:2]:
            self.assertLessEqual(abs(rowcut.rear_hoof(o) - rowcut.rear_hoof(idle)), 0.5)
        feet = np.median([rowcut.hind_feet(f[..., 3] > 0) for f in rowcut.sheet_frames(rowcut.K / "hare_idle_left.png")])
        for o in out[2:]:
            self.assertLessEqual(abs(rowcut.hind_feet(o) - feet), 0.5)


if __name__ == "__main__":
    unittest.main()
