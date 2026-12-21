#!/usr/bin/env python3
"""Tests of compose.py's reference human: a standing sheet is set beside a standing adult, everything else beside the
action figure. Needs Pillow. No judge is called. Run: python3 -I tools/player-eye/test_compose.py"""
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import compose  # noqa: E402


class ReferenceHuman(unittest.TestCase):
    def test_a_standing_sheet_gets_the_standing_adult_facing_its_way(self):
        self.assertEqual(compose.reference_for("chars/human_idle_front"), "chars/human_idle_front")
        self.assertEqual(compose.reference_for("chars/maru_idle_left"), "chars/human_idle_left")
        self.assertEqual(compose.reference_for("chars/maru_idle_back"), "chars/human_idle_back")
        self.assertEqual(compose.reference_for("chars/maru_stand_front"), "chars/human_idle_front")

    def test_a_prop_or_an_interaction_clip_keeps_the_action_reference(self):
        for name in ("props/rock_small", "items/bread", "chars/human_carry_front", "chars/human_dig_left"):
            self.assertEqual(compose.reference_for(name), compose.ACTION_REF, name)

    def test_whole_words_only_and_an_unknown_view_stops(self):
        self.assertEqual(compose.reference_for("chars/x_standard_front"), compose.ACTION_REF)
        with self.assertRaises(SystemExit):
            compose.reference_for("chars/maru_idle_right")

    def test_the_flag_forces_either_reference(self):
        self.assertEqual(compose.reference_for("chars/maru_idle_front", "action"), compose.ACTION_REF)
        self.assertEqual(compose.reference_for("props/rock_small", "standing"), "chars/human_idle_front")

    def test_the_standing_still_is_composed_beside_the_standing_figure(self):
        import contextlib
        import io
        with tempfile.TemporaryDirectory() as d:
            out = str(Path(d) / "still.png")
            for name, want in (("chars/human_idle_left", "chars/human_idle_left"), ("chars/human_dig_left", compose.ACTION_REF)):
                buf = io.StringIO()
                argv = sys.argv
                sys.argv = ["compose.py", name, out]
                try:
                    with contextlib.redirect_stdout(buf):
                        compose.main()
                finally:
                    sys.argv = argv
                self.assertIn(want + " ", buf.getvalue(), name)


if __name__ == "__main__":
    unittest.main()
