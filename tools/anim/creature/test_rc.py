#!/usr/bin/env python3
"""Tests of rc.py, the roe clip cutter: its width gate and its scale for the front and back views. No network, no files written
outside a temp folder. Run: python3 -I tools/anim/creature/test_rc.py"""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import rc  # noqa: E402

# The rear drink as it was cut on 2026-12-05 with the scale taken from the top of the figure: it passed gates a-f, and the animal
# is 1.64 times as wide as the shipped one.
OLD_DRINK_BACK = HERE / "fixtures" / "roe_drink_back_head_scale.png"


def grid_of(frames, path, scale=5):
    """A drawn grid made from kit frames: eight figures on flat grey in one row, `scale` times their size."""
    cells = []
    for a in frames:
        x0, x1, y0, y1 = rc.bbox(a[..., 3] > 0)
        cells.append(Image.fromarray(a[y0:y1 + 1, x0:x1 + 1]).resize(((x1 - x0 + 1) * scale, (y1 - y0 + 1) * scale), Image.NEAREST))
    step = max(c.width for c in cells) + 120
    high = max(c.height for c in cells) + 100
    grid = Image.new("RGBA", (step * len(cells), high), (200, 200, 200, 255))
    for i, c in enumerate(cells):
        grid.alpha_composite(c, (i * step + (step - c.width) // 2, high - 50 - c.height))
    grid.convert("RGB").save(path)


class WidthGateTest(unittest.TestCase):
    def test_the_shipped_idle_and_walk_pass_in_every_view(self):
        for view in ("left", "front", "back"):
            for verb in ("idle", "walk"):
                verdict, text, _ = rc.width_gate(rc.sheet_frames(rc.K / f"roe_{verb}_{view}.png"), view)
                self.assertEqual(verdict, "PASS", f"{verb} {view}: {text}")

    def test_the_rear_drink_scaled_by_its_hump_fails(self):
        verdict, text, ratios = rc.width_gate(rc.sheet_frames(OLD_DRINK_BACK), "back")
        self.assertEqual(verdict, "FAIL", text)
        self.assertGreater(ratios["torso"], 1.4)
        self.assertGreater(ratios["hoof"], 1.4)


class FleckTest(unittest.TestCase):
    RAMPS = [(29, 18, 18), (181, 117, 68)]
    BROWN, DARK = RAMPS[1], RAMPS[0]
    GREEN, WATER, CREAM = (31, 61, 43), (143, 148, 168), (235, 211, 162)

    def frame(self):
        a = np.zeros((128, 128, 4), np.uint8)
        a[60:121, 50:80] = (*self.BROWN, 255)
        return a

    def put(self, a, y, x, rgb):
        a[y, x] = (*rgb, 255)

    def test_a_fleck_that_touches_the_figure_at_the_ground_is_made_clear(self):
        a = self.frame()
        for x, rgb in ((60, self.GREEN), (61, self.GREEN), (62, self.WATER), (63, self.CREAM)):
            self.put(a, 121, x, rgb)
        out = rc.strip_flecks(a, 122, self.RAMPS)
        self.assertEqual(int(out[121, 60:64, 3].sum()), 0)
        self.assertTrue((out[:121] == a[:121]).all())

    def test_what_a_fleck_leaves_hanging_loose_goes_with_it(self):
        a = self.frame()
        self.put(a, 121, 60, self.WATER)
        self.put(a, 122, 61, self.BROWN)  # joined to the figure only through the fleck
        out = rc.strip_flecks(a, 122, self.RAMPS)
        self.assertEqual((int(out[121, 60, 3]), int(out[122, 61, 3])), (0, 0))

    def test_what_is_the_animals_or_not_a_fleck_stays(self):
        a = self.frame()
        self.put(a, 110, 65, self.WATER)  # inside the figure, not on its edge
        self.put(a, 70, 50, self.WATER)  # on the edge, far above the ground
        self.put(a, 121, 55, self.DARK)  # a ramp colour (and b > r would not matter)
        self.put(a, 121, 70, self.CREAM)  # pale alone: no green and no blue beside it
        for x in range(50, 70):
            self.put(a, 120, x, self.GREEN)  # 20 px: too big to be a fleck
        self.assertTrue((rc.strip_flecks(a, 122, self.RAMPS) == a).all())

    def test_the_shipped_idle_is_untouched(self):
        ramps = [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for r in json.loads((HERE / "roe-pack.json").read_text())["ramps"] for h in r["steps"]]
        for view in ("left", "front", "back"):
            row = rc.ref_stats(view)["row"]
            for a in rc.sheet_frames(rc.K / f"roe_idle_{view}.png"):
                self.assertTrue((rc.strip_flecks(a, row, ramps) == a).all(), view)


class ScaleTest(unittest.TestCase):
    def test_a_rear_figure_without_its_head_keeps_the_idle_size(self):
        idle = rc.sheet_frames(rc.K / "roe_idle_back.png")
        low = []
        for a in idle:
            b = a.copy()
            top = rc.bbox(b[..., 3] > 0)[2]
            b[: top + 20] = 0  # the head and neck gone: the figure is 20 px lower, the animal is the same size
            low.append(b)
        with tempfile.TemporaryDirectory() as tmp:
            grid_of(low, Path(tmp) / "grid.png")
            with contextlib.redirect_stdout(io.StringIO()):
                rc.cut(str(Path(tmp) / "grid.png"), "back", tmp, flip=False)
            cut = [np.array(Image.open(Path(tmp) / f"f{i:02d}.png")) for i in range(8)]
        verdict, text, _ = rc.width_gate(cut, "back")
        self.assertEqual(verdict, "PASS", text)
        height = float(np.median([np.ptp(np.nonzero(f[..., 3])[0]) + 1 for f in cut]))
        idle_height = float(np.median([np.ptp(np.nonzero(f[..., 3])[0]) + 1 for f in idle]))
        self.assertAlmostEqual(height, idle_height - 20, delta=2)


class PlaceTest(unittest.TestCase):
    def test_every_shipped_standing_clip_stands_where_its_idle_stands(self):
        for view in ("left", "front", "back"):
            for verb in ("graze", "drink", "alert"):
                p = rc.K / f"roe_{verb}_{view}.png"
                if p.exists():
                    verdict, text = rc.place_gate(rc.loop_frames(view, verb), view)
                    self.assertEqual(verdict, "PASS", f"{verb} {view}: {text}")

    def test_a_front_figure_whose_second_hoof_reaches_the_ground_is_not_pushed_aside(self):
        idle = rc.sheet_frames(rc.K / "roe_idle_front.png")
        both = []
        for a in idle:
            b = a.copy()
            m = b[..., 3] > 0
            x0, x1, y0, y1 = rc.bbox(m)
            right = int((x0 + x1) / 2) + 6
            b[y1 - 11:y1 + 1, right:right + 7] = b[y1 - 11:y1 + 1, int(rc.feet(m, "front")[1]) - 3:int(rc.feet(m, "front")[1]) + 4]
            both.append(b)
        with tempfile.TemporaryDirectory() as tmp:
            grid_of(both, Path(tmp) / "grid.png")
            with contextlib.redirect_stdout(io.StringIO()):
                rc.cut(str(Path(tmp) / "grid.png"), "front", tmp, flip=False)
            cut = [np.array(Image.open(Path(tmp) / f"f{i:02d}.png")) for i in range(8)]
        verdict, text = rc.place_gate(cut, "front")
        self.assertEqual(verdict, "PASS", text)


class HeadDownTest(unittest.TestCase):
    """Gate f's bar is read off placed, accepted cells. The front bar before it, 0.50, was met only by sheets drawn 9 px aside: placed
    correctly, the same pixels read 0.31 and 0.32 (public #1027, DECISIONS 2026-12-05)."""

    def loop(self, verb, view):
        return rc.loop_frames(view, verb)

    def test_the_table_is_what_the_shipped_head_down_loops_read(self):
        for view, cells in rc.HEAD_CELLS.items():
            got = [rc.head_measures(self.loop(verb, view), view) for verb in ("graze", "drink")]
            for name, (lo, hi) in cells.items():
                self.assertAlmostEqual(min(g[name] for g in got), lo, delta=0.002, msg=f"{view} {name}")
                self.assertAlmostEqual(max(g[name] for g in got), hi, delta=0.002, msg=f"{view} {name}")

    def test_every_shipped_graze_and_drink_passes(self):
        for view in rc.HEAD_CELLS:
            for verb in ("graze", "drink"):
                verdict, text = rc.head_gate(self.loop(verb, view), view)
                self.assertEqual(verdict, "PASS", f"{verb} {view}: {text}")

    def test_a_head_that_is_up_fails(self):
        for view in rc.HEAD_CELLS:
            for verb in ("idle", "walk", "alert"):
                verdict, text = rc.head_gate(self.loop(verb, view), view)
                self.assertEqual(verdict, "FAIL", f"{verb} {view}: {text}")

    def test_a_standing_figure_moved_aside_does_not_pass_for_a_lowered_head(self):
        """Two px aside is inside gate h's bar, and read 0.25-0.27 on the front measure as the pixels lay."""
        for view in (*rc.HEAD_CELLS, "back"):
            for verb in ("idle", "walk", "alert"):
                for dx in (-9, -3, -2, -1, 1, 2, 3, 9):
                    verdict, text = rc.head_gate([aside(f, dx) for f in self.loop(verb, view)], view)
                    self.assertEqual(verdict, "FAIL", f"{verb} {view} moved {dx}: {text}")

    def test_a_front_graze_and_drink_still_pass_a_little_off_their_place(self):
        for verb in ("graze", "drink"):
            for dx in (-2, 2):
                verdict, text = rc.head_gate([aside(f, dx) for f in self.loop(verb, "front")], "front")
                self.assertEqual(verdict, "PASS", f"{verb} moved {dx}: {text}")

    def test_from_behind_a_head_that_is_up_fails_the_floor(self):
        for verb in ("idle", "walk", "alert"):
            verdict, text = rc.head_gate(self.loop(verb, "back"), "back")
            self.assertEqual(verdict, "FAIL", f"{verb}: {text}")


aside = rc.moved_aside


def leads():
    """view -> the lead of the shipped graze sheet, for every view that has one."""
    sprites = json.loads((rc.K.parent / "kit.json").read_text())["kit"]["sprites"]
    out = {}
    for view in ("left", "front", "back"):
        n = sprites.get(f"creatures/roe_graze_{view}", {}).get("creature_clip", {}).get("lead", 0)
        if n:
            out[view] = rc.sheet_frames(rc.K / f"roe_graze_{view}.png")[:n]
    return out


class LeadTest(unittest.TestCase):
    def verdicts(self, frames, view):
        return {k: v for k, (v, _) in rc.lead_bars(frames, view).items()}

    def test_every_shipped_lead_passes_all_its_bars(self):
        self.assertIn("left", leads())
        for view, frames in leads().items():
            bars = rc.lead_bars(frames, view)
            self.assertEqual({k: v for k, (v, _) in bars.items()}, dict.fromkeys(bars, "PASS"), f"{view}: {bars}")

    def test_a_lead_that_never_leaves_the_standing_frame_fails_order_and_steps(self):
        """The known bad case of the side view's muzzle clause (the manager's ruling, 2026-12-05)."""
        for view in rc.LEAD_STEPS:
            got = self.verdicts([rc.sheet_frames(rc.K / f"roe_idle_{view}.png")[0]] * 3, view)
            self.assertEqual((got["order"], got["steps"]), ("FAIL", "FAIL"), view)

    def test_a_front_lead_standing_aside_fails_place(self):
        standing = rc.sheet_frames(rc.K / "roe_idle_front.png")[:3]
        for dx in (-3, 3):
            self.assertEqual(self.verdicts([aside(f, dx) for f in standing], "front")["place"], "FAIL", dx)

    def test_a_side_lead_standing_aside_fails_place(self):
        """The known bad case of the rear-hoof clause: the cutter's own loop placement put a lead 3-4 px toward the rump."""
        for dx in (-5, 3, 4):
            got = self.verdicts([aside(f, dx) for f in leads()["left"]], "left")
            self.assertEqual(got["place"], "FAIL", dx)

    def test_a_lead_cut_stands_its_figures_by_the_rear_hoof_of_the_sheets_it_joins(self):
        s, g = rc.sheet_frames(rc.K / "roe_idle_left.png")[0], rc.loop_frames("left", "graze")[0]
        figures = [s, *leads()["left"], g]
        with tempfile.TemporaryDirectory() as tmp:
            grid_of([aside(f, dx) for f, dx in zip(figures, (0, 3, -2, 2, 0))], Path(tmp) / "grid.png")
            with contextlib.redirect_stdout(io.StringIO()):
                rc.cut(str(Path(tmp) / "grid.png"), "left", tmp, flip=False, n=5, as_lead=True)
            got = [rc.rear_hoof(np.array(Image.open(Path(tmp) / f"f{i:02d}.png"))[..., 3] > 0) for i in range(5)]
        for i, x in enumerate(got):
            to = g if i == 4 else s
            self.assertLessEqual(abs(x - rc.rear_hoof(to[..., 3] > 0)), 0.5, f"figure {i + 1}: {got}")

    def test_a_lead_cut_of_another_number_of_figures_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp, self.assertRaisesRegex(SystemExit, "5 figures"):
            rc.cut(str(Path(tmp) / "none.png"), "left", tmp, n=8, as_lead=True)

    def cut_lead(self, figures, tmp):
        grid_of(figures, Path(tmp) / "grid.png")
        with contextlib.redirect_stdout(io.StringIO()):
            rc.cut(str(Path(tmp) / "grid.png"), "left", tmp, flip=False, n=5, as_lead=True)

    def test_a_lead_grid_of_four_figures_is_refused(self):
        s = rc.sheet_frames(rc.K / "roe_idle_left.png")[0]
        with tempfile.TemporaryDirectory() as tmp, self.assertRaisesRegex(SystemExit, "4 figures found"):
            self.cut_lead([s, *leads()["left"]], tmp)

    def test_a_lead_figure_whose_rear_hoof_is_off_the_ground_is_refused(self):
        """The cutter would read a front hoof for the rear one and carry the whole figure over to it."""
        s, g = rc.sheet_frames(rc.K / "roe_idle_left.png")[0], rc.loop_frames("left", "graze")[0]
        lifted = leads()["left"][1].copy()
        ground = rc.bbox(lifted[..., 3] > 0)[3]
        lifted[ground - 5:ground + 1, 64:] = 0
        with tempfile.TemporaryDirectory() as tmp, self.assertRaisesRegex(SystemExit, "figure 3 would move .* to its rear hoof"):
            self.cut_lead([s, leads()["left"][0], lifted, leads()["left"][2], g], tmp)

    def test_lead_bars_refuse_a_folder_that_is_not_a_lead_cut(self):
        with tempfile.TemporaryDirectory() as tmp:
            for i, f in enumerate(rc.loop_frames("left", "graze")):
                Image.fromarray(f, "RGBA").save(Path(tmp) / f"f{i:02d}.png")
            (Path(tmp) / "raw.json").write_text(json.dumps({"frames": [{"row": 0}] * 8}))
            with self.assertRaisesRegex(SystemExit, "8 figures"):
                rc.lead(tmp, "left")


class RefusalTest(unittest.TestCase):
    def test_a_job_folder_that_names_no_verb_is_refused_and_a_given_verb_wins(self):
        for out in ("jobs/graze_back", "jobs/r3-graze-back"):
            with self.assertRaises(SystemExit):
                rc.clip_verb(out)
        self.assertEqual(rc.clip_verb("jobs/graze-back-2"), "graze")
        self.assertEqual(rc.clip_verb("jobs/r3-graze-back", "drink"), "drink")

    def test_a_grid_holding_fewer_figures_than_asked_fails_the_cut(self):
        idle = rc.sheet_frames(rc.K / "roe_idle_left.png")
        with tempfile.TemporaryDirectory() as tmp:
            grid_of(idle[:7], Path(tmp) / "grid.png")
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, "7 figures found, 8 asked"):
                rc.cut(str(Path(tmp) / "grid.png"), "left", tmp, flip=False)


class LabelTest(unittest.TestCase):
    def test_label_numbers_the_same_components_as_a_plain_flood_fill(self):
        from collections import deque

        def plain(mask):
            h, w = mask.shape
            lab = np.zeros((h, w), np.int32)
            k = 0
            for y0, x0 in zip(*np.nonzero(mask)):
                if lab[y0, x0]:
                    continue
                k += 1
                q = deque([(y0, x0)])
                lab[y0, x0] = k
                while q:
                    y, x = q.popleft()
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = y + dy, x + dx
                            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                                lab[ny, nx] = k
                                q.append((ny, nx))
            return lab, k

        rng = np.random.RandomState(3)
        masks = [rng.rand(40, 37) < p for p in (0.2, 0.5, 0.8)]
        edge = np.zeros((9, 9), bool)
        edge[0, :] = edge[:, 8] = edge[8, 0] = True  # touching every border, and a lone corner pixel
        masks += [edge, np.ones((1, 12), bool), np.ones((12, 1), bool), np.zeros((5, 5), bool)]
        for m in masks:
            want, n = plain(m)
            got, k = rc.label(m)
            self.assertEqual(k, n)
            self.assertTrue((got == want).all())
            self.assertEqual(got.dtype, np.int32)


if __name__ == "__main__":
    unittest.main()
