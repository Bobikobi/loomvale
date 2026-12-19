#!/usr/bin/env python3
"""Tests of gate (h) holes (gates.holes) and the flood cut (groundcut.body_mask) on synthetic pictures. No network, no files.
Run: python3 -I tools/anim/prod/test_holes.py"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gates  # noqa: E402
import groundcut  # noqa: E402

PLATE = (182, 181, 177)
BEARD = (189, 182, 164)   # warm near-white on a neutral light plate: within the old key's colour distance (19 < 28)


def sheet(w=60, h=80, noise=0):
    """A light plate with a robe-brown body, a beard patch on its chest, and a gap between an arm and the hip."""
    rng = np.random.default_rng(1)
    a = np.zeros((h, w, 3), int) + PLATE
    if noise:
        a += rng.integers(-noise, noise + 1, (h, w, 1))
    a[10:70, 15:45] = (120, 80, 50)        # the body
    a[20:30, 20:40] = BEARD                # the beard: enclosed by the body
    a[40:60, 15:19] = PLATE; a[40:60, 19:22] = (120, 80, 50)   # a real gap open to the side
    a[45:55, 30:34] = PLATE                # an enclosed real gap (plate-flat, larger than a few pixels)
    return np.clip(a, 0, 255).astype(np.uint8)


def old_key(rgb, thr=28):
    return np.abs(rgb.astype(int) - np.array(PLATE)).max(2) > thr


def on128(rgb):
    h, w = rgb.shape[:2]
    out = np.zeros((128, 128, 4), np.uint8)
    out[24:24 + h, 34:34 + w, :3] = rgb; out[24:24 + h, 34:34 + w, 3] = 255
    return out


class Holes(unittest.TestCase):
    def test_old_key_fails_flood_passes(self):
        rgb = sheet(noise=6)
        old = old_key(rgb)
        flood = groundcut.body_mask(rgb)
        src = [on128(rgb)]
        a_old = on128(rgb); a_old[24:104, 34:94, 3] = np.where(np.pad(old, 0), 255, 0)[:80, :60]
        a_new = on128(rgb); a_new[24:104, 34:94, 3] = np.where(flood, 255, 0)[:80, :60]
        self.assertGreater(gates.holes([a_old], src, PLATE)[0], 0, "the beard is see-through under the old key: gate (h) must see it")
        self.assertEqual(gates.holes([a_new], src, PLATE), [0], "the flood cut keeps the beard and opens only the plate-flat gap")

    def test_flood_keeps_enclosed_warm_patch_and_opens_gaps(self):
        rgb = sheet(noise=6)
        m = groundcut.body_mask(rgb)
        self.assertTrue(m[20:30, 20:40].all(), "the beard stays")
        self.assertFalse(m[45:55, 30:34].any(), "an enclosed plate-flat gap of 40 px is ground")
        self.assertFalse(m[40:60, 15:19].any(), "an open gap is ground")
        self.assertTrue(m[10:70, 22:30].all())

    def test_shadow_and_plate_are_not_paint(self):
        rgb = sheet(); rgb[45:55, 30:34] = (130, 129, 125)   # a flat cast shadow in an enclosed gap
        a = on128(rgb); a[24:104, 34:94, 3] = 255; a[24 + 45:24 + 55, 34 + 30:34 + 34, 3] = 0
        self.assertEqual(gates.holes([a], [on128(rgb)], PLATE), [0])

    def test_grey_in_the_upper_half_is_paint_not_shadow(self):
        rgb = sheet(); rgb[14:18, 30:34] = (122, 121, 117)   # a grey beard pixel block 60 under the plate, high on the figure
        a = on128(rgb); a[24 + 14:24 + 18, 34 + 30:34 + 34, 3] = 0
        self.assertEqual(gates.holes([a], [on128(rgb)], PLATE), [16], "a cast shadow lies low: grey up there is paint")

    def test_dark_neutral_paint_is_paint(self):
        rgb = sheet(); rgb[45:55, 30:34] = (30, 30, 30)     # a pupil or ink lost
        a = on128(rgb); a[24 + 45:24 + 55, 34 + 30:34 + 34, 3] = 0
        self.assertEqual(gates.holes([a], [on128(rgb)], PLATE), [40])

    def test_fill_enclosed_paint_only(self):
        rgb = sheet(); cell = on128(rgb); cell[24:104, 34:94, 3] = 255
        cell[24 + 25, 34 + 30, 3] = 0                 # a 1 px sliver of the beard lost in the reduction
        cell[24 + 45:24 + 55, 34 + 30:34 + 34, 3] = 0  # a plate-flat enclosed gap: stays open
        out, n = groundcut.fill_enclosed(cell, on128(rgb), PLATE)
        self.assertEqual(n, 1)
        self.assertEqual(out[24 + 25, 34 + 30, 3], 255)
        self.assertTrue((out[24 + 45:24 + 55, 34 + 30:34 + 34, 3] == 0).all())
        self.assertEqual(gates.holes([out], [on128(rgb)], PLATE), [0])

    def test_no_holes_when_gap_reaches_the_border(self):
        rgb = sheet(); a = on128(rgb); a[24:104, 34:94, 3] = 255; a[24 + 40:24 + 60, 34 + 15:34 + 19, 3] = 0
        self.assertEqual(gates.holes([a], [on128(rgb)], PLATE), [0])


if __name__ == "__main__":
    unittest.main()
