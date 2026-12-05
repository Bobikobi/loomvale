#!/usr/bin/env python3
"""Tests of tools/anim/prod/packcreature.py: what a run keeps when a creature gains a clip. No network, no files.
Run: python3 -I tools/anim/creature/test_pack.py"""
import sys
import unittest
from pathlib import Path

import numpy as np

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


class KeepTest(unittest.TestCase):
    def test_a_key_the_packer_does_not_write_stays_and_the_rest_is_new(self):
        old = {"file": "a.png", "frames": 8, "scale": 0.96}
        new = {"file": "a.png", "frames": 10}
        self.assertEqual(packcreature.keep_foreign(old, new), {"file": "a.png", "frames": 10, "scale": 0.96})
        self.assertEqual(packcreature.keep_foreign(None, new), new)


if __name__ == "__main__":
    unittest.main()
