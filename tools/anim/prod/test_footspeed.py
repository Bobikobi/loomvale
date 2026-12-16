#!/usr/bin/env python3
"""Tests of footspeed.py on synthetic frames. No network, no files outside a temp folder. Run: python3 -I tools/anim/prod/test_footspeed.py"""
import sys
import json
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import footspeed  # noqa: E402

GROUND = 117


def frames(step, n=None, x0=4, width=6):
    """A body (a column) with one planted foot that is `step` raw px further along x in each next pose."""
    n = n or max(2, min(8, int((122 - x0) // max(step, 1)) + 1))   # the foot stays inside the 128 px frame: a cut-off blob moves its centre
    out = []
    for i in range(n):
        a = np.zeros((128, 128, 4), np.uint8)
        a[40:GROUND - 4, 60:70] = (200, 120, 60, 255)
        x = x0 + int(round(i * step))
        a[GROUND - 4:GROUND + 1, x:x + width] = (90, 60, 40, 255)
        out.append(a)
    return out


def frames_steps(steps, x0=10, width=6):
    """The same body with one planted foot whose x moves by each of `steps` (raw px) from one pose to the next, a final pose after the last; keep every x inside the 128 px frame."""
    out, x = [], x0
    for st in list(steps) + [0]:
        a = np.zeros((128, 128, 4), np.uint8)
        a[40:GROUND - 4, 60:70] = (200, 120, 60, 255)
        a[GROUND - 4:GROUND + 1, int(round(x)):int(round(x)) + width] = (90, 60, 40, 255)
        out.append(a)
        x += st
    return out


class FootSpeedTest(unittest.TestCase):
    def test_a_foot_that_slides_twelve_px_a_pose_measures_twelve(self):
        m = footspeed.measure(frames(12), fit=1.0, scale=1.0)
        self.assertEqual(m["raw"], 12.0)
        self.assertEqual(m["art"], 12.0)
        self.assertAlmostEqual(m["walk_poses_s"], 14.7, places=1)

    def test_the_art_step_is_the_raw_step_at_the_clips_fit(self):
        self.assertAlmostEqual(footspeed.measure(frames(10), fit=0.719, scale=1.0)["art"], 7.19, places=2)

    def test_a_bounce_in_place_fails_the_walk_pace(self):
        verdict, info = footspeed.gate_g(frames(6), fit=0.719, scale=1.0)
        self.assertEqual(verdict, "FAIL")
        self.assertEqual(info["needs"], {"175": 5.9})
        self.assertAlmostEqual(info["walk_poses_s"], 40.8, places=0)

    def test_a_long_stride_passes_the_walk_pace_and_not_the_run_pace(self):
        self.assertEqual(footspeed.gate_g(frames(8), fit=1.0, scale=1.0)[0], "PASS")
        self.assertEqual(footspeed.gate_g(frames(8), fit=1.0, scale=1.0, paces=(footspeed.PACE_WALK, footspeed.PACE_RUN))[0], "FAIL")
        self.assertEqual(footspeed.gate_g(frames(12), fit=1.0, scale=1.0, paces=(footspeed.PACE_WALK, footspeed.PACE_RUN))[0], "PASS")

    def test_a_foot_that_does_not_move_is_a_fail_not_a_division(self):
        verdict, info = footspeed.gate_g(frames(0), fit=1.0, scale=1.0)
        self.assertEqual(verdict, "FAIL")
        self.assertEqual(info["art"], 0.0)

    # 5.12 (figure-walk lane, gate g is a median): a cycle of alternating short and long steps passed, and its short steps are the poses
    # the engine drops at 30 poses a second. Every step must reach the need, and the planted foot's steps must not differ by more than SPREAD_MAX.
    def test_alternating_short_and_long_steps_fail_though_their_median_passes(self):
        fr = frames_steps([4, 8, 4, 8, 4, 8, 4, 8])
        m = footspeed.measure(fr, fit=1.0, scale=1.0)
        self.assertGreaterEqual(m["art"], 5.9)          # the median alone would pass
        verdict, info = footspeed.gate_g(fr, fit=1.0, scale=1.0)
        self.assertEqual(verdict, "FAIL")
        self.assertEqual(info["why"], ["step"])
        self.assertEqual(info["min"], 4.0)
        self.assertEqual(info["short"], 4)

    def test_steady_steps_that_vary_a_little_pass(self):
        verdict, info = footspeed.gate_g(frames_steps([6, 7, 6, 7, 6, 7, 6]), fit=1.0, scale=1.0)
        self.assertEqual(verdict, "PASS")
        self.assertEqual(info["why"], [])
        self.assertAlmostEqual(info["spread"], 7 / 6, places=2)

    def test_a_planted_foot_that_slides_further_on_some_steps_fails_on_spread_alone(self):
        verdict, info = footspeed.gate_g(frames_steps([6, 13, 6, 13, 6, 13], x0=4), fit=1.0, scale=1.0)   # every step is over the need of 5.9
        self.assertEqual(verdict, "FAIL")
        self.assertEqual(info["why"], ["spread"])
        self.assertGreater(info["spread"], footspeed.SPREAD_MAX)

    def test_a_foot_that_stalls_on_every_other_pose_fails_as_a_stall(self):
        """The stalled poses are shorter than MIN_STEP, which the median ignores (a plant): a cycle that is all plants and strides is poses the player sees as a freeze."""
        verdict, info = footspeed.gate_g(frames_steps([16, 0, 16, 0, 16, 0, 16], x0=4), fit=1.0, scale=1.0)
        self.assertEqual(verdict, "FAIL")
        self.assertIn("stall", info["why"])
        self.assertGreater(info["stalled"], 0)

    def test_one_held_plant_in_a_steady_walk_is_not_a_stall(self):
        verdict, info = footspeed.gate_g(frames_steps([16, 16, 16, 0, 16, 16, 16], x0=4), fit=1.0, scale=1.0)
        self.assertEqual(info["stalled"], 1)
        self.assertNotIn("stall", info["why"])

    def test_the_median_still_fails_a_short_cycle_and_names_it(self):
        verdict, info = footspeed.gate_g(frames(4), fit=1.0, scale=1.0)
        self.assertEqual(verdict, "FAIL")
        self.assertIn("median", info["why"])

    def test_the_steps_are_counted_at_the_games_figure_not_the_sheets_fit(self):
        # raw 14 px at the human left fit 0.719 is 10.1 art px on the sheet and 7.5 at the game's 50 px figure (the walk needs 5.9); raw 10 px is 7.2 on the sheet but 5.4 at 50, which fails
        fr = frames(14)
        verdict, info = footspeed.gate_g(fr, fit=0.719)
        self.assertEqual(verdict, "PASS")
        self.assertAlmostEqual(info["art"], 14 * 0.719 * footspeed.GAME_SCALE, places=1)
        self.assertEqual(footspeed.gate_g(frames(10), fit=0.719)[0], "FAIL")
        self.assertEqual(footspeed.gate_g(frames(10), fit=0.719, scale=1.0)[0], "PASS")

    def test_the_game_scale_is_the_figures_painted_height_over_the_drawn_one(self):
        src = (Path(__file__).resolve().parents[3] / "game" / "src" / "contact.ts").read_text()
        self.assertIn(f"FIGURE_ART_H = {footspeed.FIGURE_ART_H};", src)
        self.assertIn(f"FIGURE_NATIVE_ART_H = {footspeed.FIGURE_NATIVE_ART_H};", src)
        self.assertAlmostEqual(footspeed.GAME_SCALE, 50 / 67)

    def test_the_paces_are_the_games_from_params_json_and_the_walk_is_the_light_step(self):
        """Mended 5.12 (manager): the gate hardcoded 337 px/s (walk_step_ms 190, long gone); the empty-handed walk is `load.light_step_ms` (364), the run its half, the sneak its double."""
        raw = json.loads((Path(__file__).resolve().parents[3] / "content" / "core" / "params.json").read_text())["params"]
        light, steady = raw["load"]["light_step_ms"]["value"], raw["walk_step_ms"]["value"]
        run_div, sneak_mul = raw["gait"]["run_div"]["value"], raw["gait"]["sneak_mul"]["value"]
        self.assertAlmostEqual(footspeed.PACE_WALK, 64000 / light, places=6)
        self.assertAlmostEqual(footspeed.PACE_RUN, 64000 / (light // run_div), places=6)
        self.assertAlmostEqual(footspeed.PACE_SNEAK, 64000 / (light * sneak_mul), places=6)
        self.assertNotAlmostEqual(footspeed.PACE_WALK, 64000 / steady, places=1)
        slow = raw["load"]["slow_walk_step_ms"]["value"]
        self.assertAlmostEqual(footspeed.PACES["slow_walk"], 64000 / slow, places=6)
        self.assertAlmostEqual(footspeed.PACE_WALK / footspeed.POSES_PER_S_MAX, 5.86, places=2)   # figure-b-walk's 5.86 art px a pose

    def test_paces_from_params_follow_a_changed_file(self):
        import tempfile
        raw = json.loads(footspeed.PARAMS.read_text())
        raw["params"]["load"]["light_step_ms"]["value"] = 320
        raw["params"]["load"]["slow_walk_step_ms"]["value"] = 500
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "params.json"
            f.write_text(json.dumps(raw))
            self.assertEqual(footspeed.paces_from_params(f), (200.0, 400.0, 100.0, 128.0))

    def test_the_pose_ceiling_is_the_games(self):
        game = (Path(__file__).resolve().parents[3] / "game" / "src" / "work.ts").read_text()
        self.assertIn(f"POSES_PER_S_MAX = {footspeed.POSES_PER_S_MAX};", game)


if __name__ == "__main__":
    unittest.main()
