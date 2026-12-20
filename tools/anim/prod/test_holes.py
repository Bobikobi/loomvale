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

    def head_frame(self, notch=True):
        """A figure on a 128 frame: torso, a round head, a staff 16 px off the head. notch: a band 6 px wide cut into the hair and joined to the outside by a thin channel."""
        a = np.zeros((128, 128, 4), np.uint8)
        a[60:110, 52:76] = (120, 80, 50, 255)                        # torso
        yy, xx = np.mgrid[0:128, 0:128]
        a[((yy - 46) ** 2 / 13 ** 2 + (xx - 64) ** 2 / 11 ** 2) <= 1] = (190, 188, 184, 255)   # head and hair, the plate's own colour
        a[20:110, 92:95] = (110, 70, 40, 255)                        # the staff
        if notch:
            a[38:44, 58:70, 3] = 0                                   # the band the flood key ate
            a[40:42, 50:58, 3] = 0                                   # joined to the outside through the hair's edge
        return a

    CROWN = (   # Maru's crown, idle front f0, as cut (rows 55-72, columns 54-80 of his 128 frame): round, bald top, hair at the sides
        ".........####.............", "........#######...........", ".......########...........", "......##########..........", "......##########..........",
        "......###########.........", "......###########.........", "......###########.........", "......##########..........", "......##########..........",
        ".....#############........", "....###############.......", "....###############.......", "...#################......", "..###################.....",
        ".####################.....", ".#####################....", ".#####################....")

    def crown_frame(self):
        a = np.zeros((128, 128, 4), np.uint8)
        for y, row in enumerate(self.CROWN):
            for x, ch in enumerate(row):
                if ch == "#":
                    a[40 + y, 50 + x] = (200, 150, 120, 255)
        a[58:100, 51:71] = (120, 80, 50, 255)                        # the robe below
        return a

    def test_open_ground_stays_open_a_round_crown_is_not_squared(self):
        """19.12, the manager: the first head fill squared Maru's crown. Ground open to the outside, however thin the gap, is never counted or filled."""
        for a in (self.crown_frame(), self.head_frame(notch=True)):
            src = np.zeros((128, 128, 4), np.uint8); src[..., :3] = PLATE; src[..., 3] = 255
            self.assertEqual(int(gates.head_pockets(a).sum()), 0)
            out, k = groundcut.fill_head(a, src, PLATE)
            self.assertEqual(k, 0)
            self.assertTrue((out[..., 3] == a[..., 3]).all(), "no pixel became body")
            self.assertEqual(gates.holes([a], [src], PLATE, head=True), [0])
        a = self.head_frame()
        self.assertTrue((a[36:46, 76:92, 3] == 0).all(), "the 16 px gap between head and staff is open")

    def test_head_dot_enclosed_in_plate_coloured_hair_is_counted_and_filled(self):
        """The 1-3 px dots of Maru from behind: enclosed, source plate-like, so gate h by colour called them explained."""
        a = self.head_frame(notch=False)
        a[40, 64, 3] = 0
        a[41:43, 60, 3] = 0
        src = np.zeros((128, 128, 4), np.uint8); src[..., :3] = PLATE; src[..., 3] = 255
        self.assertEqual(gates.holes([a], [src], PLATE), [0])
        self.assertEqual(gates.holes([a], [src], PLATE, head=True), [3])
        out, k = groundcut.fill_head(a)
        self.assertEqual(k, 3)
        self.assertEqual(gates.holes([out], [src], PLATE, head=True), [0])

    def test_head_fill_takes_paint_from_the_source(self):
        """An eye white the key took (the source there is paint, not plate) comes back in its own colour; plate-like hair takes its neighbours'."""
        a = self.head_frame(notch=False)
        a[44, 60, 3] = 0; a[44, 68, 3] = 0
        src = np.zeros((128, 128, 4), np.uint8); src[..., :3] = PLATE; src[..., 3] = 255
        src[44, 60, :3] = (250, 250, 250)                           # white of an eye: paint
        out, k = groundcut.fill_head(a, src, PLATE)
        self.assertEqual(k, 2)
        self.assertEqual(tuple(out[44, 60]), (250, 250, 250, 255))
        self.assertEqual(tuple(out[44, 68]), (190, 188, 184, 255))   # grey hair: the neighbours' colour

    def test_head_fill_pulls_the_keys_bright_edge_back_to_the_source(self):
        a = self.head_frame(notch=False)
        a[40, 64, 3] = 0
        a[40, 65, :3] = (255, 255, 255)                              # the matte's bright pixel beside the taken-out dot
        src = np.zeros((128, 128, 4), np.uint8); src[..., :3] = PLATE; src[..., 3] = 255
        out, k = groundcut.fill_head(a, src, PLATE, paint=False)
        self.assertEqual(tuple(out[40, 65, :3]), PLATE)
        self.assertEqual(out[40, 64, 3], 255)

    def test_no_holes_when_gap_reaches_the_border(self):
        rgb = sheet(); a = on128(rgb); a[24:104, 34:94, 3] = 255; a[24 + 40:24 + 60, 34 + 15:34 + 19, 3] = 0
        self.assertEqual(gates.holes([a], [on128(rgb)], PLATE), [0])


if __name__ == "__main__":
    unittest.main()
