#!/usr/bin/env python3
"""Tests of gate (i) head size (gates.head_size) on synthetic figures. No network, no files.
The failing case is the 20.12 woman's down-left take, whose whole figure was drawn 1.63 times too large (lying and crouching cells taller than her standing): here a figure drawn 1.6x
reads 1.6 and fails, whatever its pose; the same figure turned to lie down at the right size passes.
Run: python3 -I tools/anim/prod/test_head_size.py"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gates  # noqa: E402

HAIR, SKIN, TOP = (200, 80, 40), (230, 180, 150), (60, 60, 70)


def figure(k, lying=False):
    """A 128 px frame: a head (skin face, hair cap) on a body, everything drawn k times the stance's size; lying turns the body onto its side."""
    f = np.zeros((128, 128, 4), np.uint8)

    def box(y0, y1, x0, x1, c):
        f[int(y0):int(y1), int(x0):int(x1)] = (*c, 255)

    h = 10 * k   # the head's side
    if not lying:
        box(120 - 60 * k, 120 - 60 * k + h * 0.5, 60, 60 + h, HAIR)          # hair on top of the head
        box(120 - 60 * k + h * 0.5, 120 - 60 * k + h, 60, 60 + h, SKIN)
        box(120 - 60 * k + h, 120, 62, 62 + 6 * k, TOP)                       # body down to the ground
    else:
        box(120 - h, 120 - h * 0.5, 20, 20 + h, HAIR)
        box(120 - h * 0.5, 120, 20, 20 + h, SKIN)
        box(120 - 6 * k, 120, 20 + h, 20 + h + 40 * k, TOP)
    return f


class HeadSize(unittest.TestCase):
    def test_same_size_passes_in_any_pose(self):
        r, med, v = gates.head_size([figure(1), figure(1, True)], figure(1))
        self.assertEqual(v, "PASS", (r, med))

    def test_one_and_a_half_times_too_large_fails(self):
        r, med, v = gates.head_size([figure(1.6, True)] * 4, figure(1))
        self.assertEqual(v, "FAIL", (r, med))
        self.assertGreater(med, 1.4)

    def test_within_ten_percent_passes(self):
        r, med, v = gates.head_size([figure(1.08)] * 3, figure(1))
        self.assertEqual(v, "PASS", (r, med))

    def test_no_distinct_hair_is_not_judged(self):
        flat = figure(1); flat[..., :3] = SKIN
        self.assertEqual(gates.head_size([figure(1)], flat)[2], "n/a")


class HeadSizePacked(unittest.TestCase):
    """The packed sheet against the packed idle: the hair is told by its ramp, also when a step of it is found below the head."""

    @staticmethod
    def packed(k, lying=False):
        f = figure(k, lying)
        f[119, 62:64, :3] = HAIR   # a hair step on the body: the still's own rule drops this colour
        return f

    def test_a_shared_step_blinds_the_still_rule_and_not_the_ramp(self):
        self.assertEqual(gates.head_size([self.packed(1)], self.packed(1))[2], "n/a")
        self.assertEqual(gates.head_size_packed([self.packed(1), self.packed(1, True)], [self.packed(1)], {HAIR})[2], "PASS")

    def test_too_large_and_too_small_fail(self):
        for k in (1.6, 0.7):
            r, med, v = gates.head_size_packed([self.packed(k)] * 3, [self.packed(1)] * 2, {HAIR})
            self.assertEqual(v, "FAIL", (r, med))

    def test_an_idle_without_the_ramp_is_not_judged(self):
        self.assertEqual(gates.head_size_packed([figure(1)], [figure(1)], {(1, 2, 3)})[2], "n/a")

    def test_a_crouch_is_held_to_the_other_views_crouch(self):
        low, tall = figure(1).copy(), figure(1).copy()
        top = np.nonzero(low[..., 3].any(1))[0][0]
        low[top:top + 10] = 0
        self.assertEqual(gates.crouch_height([low], [low])[2], "PASS")
        self.assertEqual(gates.crouch_height([tall], [low])[2], "FAIL")


if __name__ == "__main__":
    unittest.main()
