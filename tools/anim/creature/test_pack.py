#!/usr/bin/env python3
"""Tests of tools/anim/prod/packcreature.py: what a run keeps when a creature gains a clip. No network, no files.
Run: python3 -I tools/anim/creature/test_pack.py"""
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "prod"))
import packcreature  # noqa: E402


def frame(top, bottom, left, right):
    a = np.zeros((128, 128, 4), np.uint8)
    a[top:bottom + 1, left:right + 1] = (90, 60, 40, 255)
    return a


class PlacesTest(unittest.TestCase):
    def test_a_head_down_clip_moves_neither_the_ground_point_nor_the_head(self):
        walk = {("left", "walk"): [frame(40, 104, 30, 98)] * 8, ("left", "idle"): [frame(42, 104, 30, 98)] * 8}
        more = {**walk, ("left", "graze"): [frame(80, 108, 10, 98)] * 40}
        self.assertEqual(packcreature.places(more)["left"], packcreature.places(walk)["left"])

    def test_a_view_with_neither_walk_nor_idle_reads_what_it_has(self):
        anchor, _ = packcreature.places({("back", "graze"): [frame(40, 104, 30, 90)] * 8})["back"]
        self.assertEqual(anchor, [60, 104])

    def test_a_partial_flight_pack_uses_the_shipped_standing_registration(self):
        stand = {"creature": "core/crow", "view": "back", "verb": "idle", "anchor": [64, 106], "head": [64, 84]}
        kits = {"crow_idle": {"creature_clip": stand}, "sparrow_idle": {"creature_clip": {**stand, "creature": "core/sparrow", "anchor": [62, 108]}}}
        clips = [{"view": "back", "verb": "run", "lead": 2}]
        self.assertEqual(packcreature.kit_places(kits, "core/crow", clips), {"back": ([64, 106], [64, 84])})
        with self.assertRaisesRegex(SystemExit, "needs a shipped idle or walk"):
            packcreature.kit_places(kits, "core/crow", [{**clips[0], "view": "front"}])


class KeepTest(unittest.TestCase):
    def test_a_key_the_packer_does_not_write_stays_and_the_rest_is_new(self):
        old = {"file": "a.png", "frames": 8, "scale": 0.96}
        new = {"file": "a.png", "frames": 10}
        self.assertEqual(packcreature.keep_foreign(old, new), {"file": "a.png", "frames": 10, "scale": 0.96})
        self.assertEqual(packcreature.keep_foreign(None, new), new)

    def test_the_scale_of_a_redrawn_sheet_is_not_carried_over(self):
        old = {"file": "a.png", "frames": 8, "scale": 0.96, "still_of": "core/roe"}
        self.assertEqual(packcreature.keep_foreign(old, {"file": "a.png", "frames": 8}, redrawn=True), {"file": "a.png", "frames": 8, "still_of": "core/roe"})

    def test_a_sheet_is_redrawn_when_its_pixels_differ_from_the_file(self):
        a = frame(40, 104, 30, 98)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "a.png"
            self.assertTrue(packcreature.differs(a, path))
            Image.fromarray(a, "RGBA").save(path)
            self.assertFalse(packcreature.differs(a, path))
            self.assertTrue(packcreature.differs(frame(40, 104, 31, 98), path))


if __name__ == "__main__":
    unittest.main()
