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


def row(path, figures, extra=()):
    width = sum(f.shape[1] + 120 for f in figures) + 120
    height = max([300] + [f.shape[0] + 100 for f in figures])
    im = np.full((height, width, 3), GREY, np.uint8)
    x = 120
    for f in figures:
        h, w = f.shape
        im[height - 50 - h:height - 50, x:x + w][f] = FUR
        x += w + 120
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


if __name__ == "__main__":
    unittest.main()
