#!/usr/bin/env python3
"""Tests of gate (j) stand (gates.stand, sheet.py --stand) on synthetic figures; each failing case is one fault of the stands refused on 24.12.
Run: python3 -I tools/anim/prod/test_stand.py"""
import contextlib
import io
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gates  # noqa: E402
import sheet  # noqa: E402

INK, SKIN, EYE, MOUTH = (27, 26, 46), (229, 194, 174), (198, 202, 214), (168, 90, 88)
BONE, GAP = (195, 191, 130), (42, 36, 44)


def outline(a):
    op = a[..., 3] > 0
    p = np.pad(op, 1)
    ring = ~op & (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:])
    a[ring] = INK + (255,)
    return a


def body(paint):
    """67 rows with the outline: a head of 11 rows, a neck, a trunk, two legs."""
    a = np.zeros((128, 128, 4), np.uint8)
    a[40:51, 59:70] = paint + (255,)
    a[51:54, 62:67] = paint + (255,)
    a[54:80, 56:73] = paint + (255,)
    a[80:105, 57:63] = paint + (255,)
    a[80:105, 66:72] = paint + (255,)
    return a


def elf():
    a = body(SKIN)
    a[45, 61:63] = a[45, 66:68] = EYE + (255,)
    a[49, 63:66] = MOUTH + (255,)
    return outline(a)


def skeleton():
    a = body(BONE)
    for y in range(56, 70, 3):  # ribs: two rows of bone, one of the gap
        a[y, 58:71] = GAP + (255,)
    a[45:47, 61:63] = a[45:47, 66:68] = (20, 18, 40, 255)
    return outline(a)


class Stand(unittest.TestCase):
    def fails(self, a, view, face, *reasons):
        self.assertEqual(gates.stand(a, view, face)[1], list(reasons))

    def test_whole_figures_pass(self):
        self.fails(elf(), "front", "cool-eyes")
        self.fails(skeleton(), "front", "sockets")
        self.assertEqual(gates.stand(elf(), "front", "cool-eyes")[0]["rows"], 67)

    def test_a_loose_piece_fails(self):
        a = elf(); a[70, 40:43] = SKIN + (255,)
        self.fails(a, "front", "cool-eyes", "loose")

    def test_ground_on_the_edge_fails_also_behind_the_outline(self):
        a = elf(); a[60:70, 56] = (200, 203, 205, 255)
        self.fails(a, "front", "cool-eyes", "ground")
        self.assertEqual(gates.stand(a, "front", "cool-eyes", light_edge=True)[1], [])

    def test_a_hole_in_the_head_fails(self):
        a = skeleton(); a[48, 64] = 0
        self.fails(a, "front", "sockets", "head")

    def test_a_hole_in_the_trunk_is_not_the_heads(self):
        a = skeleton(); a[75:77, 60:62] = 0
        self.fails(a, "front", "sockets")

    def test_eyes_and_mouth_mapped_to_skin_fail(self):
        a = elf(); a[45, 61:63] = a[45, 66:68] = a[49, 63:66] = (179, 147, 129, 255)
        self.fails(a, "front", "cool-eyes", "eyes", "mouth")

    def test_hair_a_collar_and_tan_skin_are_no_eyes_and_no_mouth(self):
        blind = elf(); blind[45, 61:63] = blind[45, 66:68] = blind[49, 63:66] = SKIN + (255,)
        a = blind.copy(); a[41:50, 59:62] = a[41:50, 67:70] = a[41:43, 59:70] = (150, 152, 158, 255)
        self.assertLessEqual({"eyes", "mouth"}, set(gates.stand(a, "front", "cool-eyes", light_edge=True)[1]))
        a = blind.copy(); a[50:53, 62:67] = (170, 60, 50, 255)
        self.fails(a, "front", "cool-eyes", "eyes", "mouth")
        a = blind.copy(); a[(a[..., :3] == SKIN).all(-1)] = (220, 160, 130, 255)
        self.fails(a, "front", "cool-eyes", "eyes", "mouth")

    def test_a_staff_above_the_head_does_not_move_the_face(self):
        a = elf(); a[25:105, 78:80] = (120, 84, 50, 255); a[66:68, 73:78] = SKIN + (255,)
        self.fails(a, "front", "cool-eyes")
        a[45, 61:63] = a[45, 66:68] = SKIN + (255,)
        self.fails(a, "front", "cool-eyes", "eyes")

    def test_ground_at_the_back_of_a_side_head_fails(self):
        a = elf(); a[44:48, 69] = (200, 203, 205, 255)
        self.fails(a, "left", "cool-eyes", "ground")

    def test_dark_spots_at_two_heights_are_no_pair_of_sockets(self):
        a = skeleton(); a[45:47, 61:68] = BONE + (255,); a[44:46, 61:63] = a[47:49, 66:68] = (20, 18, 40, 255)
        self.fails(a, "front", "sockets", "sockets")

    def test_one_eye_is_enough_from_the_side_only(self):
        a = elf(); a[45, 66:68] = SKIN + (255,)
        self.fails(a, "front", "cool-eyes", "eyes")
        self.fails(a, "left", "cool-eyes")

    def test_the_white_of_a_side_eye_at_the_faces_edge_is_not_ground(self):
        a = elf(); a[45, 59] = EYE + (255,)
        self.fails(a, "left", "cool-eyes")

    def test_sockets_and_ribs(self):
        a = skeleton(); a[45:47, 66:68] = BONE + (255,)
        self.fails(a, "front", "sockets", "sockets")
        b = skeleton(); b[55:71, 58:71] = BONE + (255,)
        for view in ("front", "left"):
            self.fails(b, view, "sockets", "ribs")

    def test_two_sockets_run_together_are_one(self):
        a = skeleton(); a[45:47, 61:68] = (20, 18, 40, 255)
        self.fails(a, "front", "sockets", "one socket")

    def test_black_pixels_alone_in_the_body_are_counted_and_a_line_is_not(self):
        a = elf(); a[65, 64] = a[70, 68] = (9, 3, 1, 255)
        m, bad = gates.stand(a, "front", "cool-eyes")
        self.assertEqual((m["specks"], bad), (2, []))
        a[66, 64] = a[71, 68] = (9, 3, 1, 255)
        self.assertEqual(gates.stand(a, "front", "cool-eyes")[0]["specks"], 0)

    def test_a_back_view_is_not_read_for_a_face(self):
        self.fails(outline(body(SKIN)), "back", "cool-eyes")

    def test_an_empty_frame_fails(self):
        self.fails(np.zeros((128, 128, 4), np.uint8), "front", "cool-eyes", "no figure")

    def test_the_sheet_tool_leaves_with_the_answer(self):
        bad = elf(); bad[70, 40:43] = SKIN + (255,)
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            for name, a, code in (("good", elf(), 0), ("bad", bad, 1)):
                (Path(d) / name).mkdir()
                Image.fromarray(a).save(Path(d) / name / "f0.png")
                out = Path(d) / f"{name}.png"
                self.assertEqual(sheet.main([str(out), str(Path(d) / name), "--stand", "front", "--face", "cool-eyes"]), code, name)
                self.assertTrue(out.exists())
                self.assertEqual(sheet.main([str(out), str(Path(d) / name)]), 0, "without --stand nothing is judged")
            (Path(d) / "empty").mkdir()
            self.assertEqual(sheet.main([str(Path(d) / "e.png"), str(Path(d) / "good"), "--kept-stance", str(Path(d) / "good" / "f0.png")]), 0)
            for more in ([], ["--kept-stance", str(Path(d) / "good" / "f0.png")]):
                self.assertEqual(sheet.main([str(Path(d) / "e.png"), str(Path(d) / "empty"), "--stand", "front", "--face", "cool-eyes"] + more), 1)


if __name__ == "__main__":
    unittest.main()
