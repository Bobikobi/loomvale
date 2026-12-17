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


def row(path, figures, extra=(), gap=120, colour=FUR):
    width = sum(f.shape[1] + gap for f in figures) + gap
    height = max([300 if gap == 120 else 100] + [f.shape[0] + 100 for f in figures])
    im = np.full((height, width, 3), GREY, np.uint8)
    x = gap
    for f in figures:
        h, w = f.shape
        im[height - 50 - h:height - 50, x:x + w][f] = colour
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


class FlightRows(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir = Path(temp.name)
        self.figs = []
        # The same torso, with wings reaching up, down and to either side, and feet tucked after the push.
        for i, (x0, x1, y0, y1) in enumerate(((45, 95, 48, 60), (70, 120, 45, 58), (24, 52, 0, 55),
                                                (0, 140, 49, 62), (19, 53, 50, 95), (86, 116, 27, 59))):
            f = np.zeros((100, 140), bool)
            f[38:75, 42:98] = True
            f[y0:y1, x0:x1] = True
            f[71:81 - min(i, 2) * 3, 54:66] = True
            self.figs.append(f)

    def marks(self, flip=False):
        return {"idle": [64, 101], "idle_width": 14, "first_width": 56,
                "figures": [[30 + 170 * i + (75 if flip else 64), 101] for i in range(6)]}

    def cut(self, figs=None, *, name="flight", flip=False, **kw):
        out = self.dir / name
        grid = row(self.dir / f"{name}.png", self.figs if figs is None else figs, gap=30, colour=(33, 37, 50))
        numbers = rowcut.cut("crow", grid, "left", "fly", out, flip=flip,
                             **({"lead": 2, "marks": self.marks(flip)} | kw))
        return numbers, [np.array(Image.open(p)) for p in sorted(out.glob("*.png"))]

    def test_wings_do_not_change_the_torso_scale_or_registration_or_add_a_patch(self):
        numbers, cuts = self.cut()
        self.assertEqual(numbers["scale"], 0.25)
        self.assertEqual(numbers["chest"], [64, 101])
        self.assertEqual(numbers["lead"], 2)
        self.assertEqual(len(cuts), 6)
        self.assertTrue(all(np.all(c[99:105, 60:71, 3] == 255) for c in cuts))
        self.assertGreater(numbers["frames"][3]["w"], numbers["frames"][0]["w"])
        self.assertGreater(numbers["frames"][2]["h"], numbers["frames"][0]["h"])
        self.assertTrue(all(n["lift"] == 0 for n in numbers["frames"]))
        self.assertTrue(all(not (c[106:, :, :3] == rowcut.PATCH["crow"]).all(2).any() for c in cuts))

    def test_mirrored_marks_and_figures_keep_the_same_six_poses_in_order(self):
        _, plain = self.cut()
        _, mirrored = self.cut([f[:, ::-1] for f in self.figs], name="mirrored", flip=True)
        self.assertEqual(len(mirrored), len(plain))
        for a, b in zip(plain, mirrored):
            np.testing.assert_array_equal(a, b)

    def test_refuses_missing_marks_bad_count_bad_lead_and_other_animals(self):
        for options, error in [({"marks": None}, "fly needs --marks"), ({"marks": {}}, "one chest mark per figure"),
                               ({"count": 5}, "six figures and --lead 2"), ({"lead": 3}, "six figures and --lead 2")]:
            with self.subTest(options=options), self.assertRaisesRegex(SystemExit, error):
                self.cut(**options)
        with self.assertRaisesRegex(SystemExit, "5 figures, 6 expected"):
            self.cut(self.figs[:5])
        with self.assertRaisesRegex(SystemExit, "sparrow and crow only"):
            rowcut.cut("hare", "unused", "front", "fly", self.dir, lead=2, marks=self.marks())

    def test_refuses_an_oversized_wing_even_with_a_valid_chest_mark(self):
        figs = [np.pad(f, ((0, 0), (0, 450))) for f in self.figs]
        figs[5][48:52, 95:] = True
        marks = self.marks()
        marks["figures"] = [[x + 450 * i, y] for i, (x, y) in enumerate(marks["figures"])]
        with self.assertRaisesRegex(SystemExit, "outside the 128 px frame"):
            self.cut(figs, marks=marks)


if __name__ == "__main__":
    unittest.main()
