#!/usr/bin/env python3
"""Tests of review.py's whole-screen list: the skill's text reaches the request, the judge's list is read and ordered, and
the verdict line follows it. No judge is called and no network is used. Run: python3 -I tools/player-eye/test_review.py"""
import contextlib
import io
import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import review  # noqa: E402

STILL = str(HERE.parents[1] / "docs" / "design" / "frames" / "2026-11-22-valley-look-B-picked.png")


def thing(what, sure, where="left"):
    return {"what": what, "where": where, "why": "because", "sure": sure}


class ScreenRequest(unittest.TestCase):
    def test_the_skill_holds_the_list_and_the_sure_rule(self):
        titles = [title for title, _ in review.read_screen_rules()]
        self.assertEqual(titles, ["The list", "Sure or maybe"])

    def test_the_request_carries_the_skill_text_and_what_was_meant(self):
        rules = review.read_screen_rules()
        text = review.build_screen_prompt(["the bridge is broken on purpose"], [], "", rules)
        for _, rule in rules:
            self.assertIn(rule, text)
        self.assertIn("- the bridge is broken on purpose", text)
        self.assertIn('"sure": "sure|maybe"', text)

    def test_the_four_questions_are_not_part_of_a_screen_request(self):
        text = review.build_screen_prompt([], [], "", review.read_screen_rules())
        self.assertNotIn("Q1", text)


class ScreenAnswer(unittest.TestCase):
    def test_sure_things_come_first_and_an_unknown_word_is_a_maybe(self):
        raw = "```json\n" + json.dumps({"things": [thing("a log", "maybe"), thing("a fire in the water", "Sure"), thing("a lamp", "certain")]}) + "\n```"
        got = review.parse_screen(raw)
        self.assertEqual([(t["what"], t["sure"]) for t in got], [("a fire in the water", "sure"), ("a log", "maybe"), ("a lamp", "maybe")])

    def test_an_answer_with_no_list_is_refused(self):
        for raw in ("no json here", '{"Q1": {"answer": "pass"}}', '{"things": [{"where": "left"}]}', "[1, 2]"):
            with self.assertRaises(ValueError):
                review.parse_screen(raw)

    def test_the_verdict_line(self):
        self.assertEqual(review.screen_verdict_line([]), "Player eye: pass")
        self.assertEqual(review.screen_verdict_line([thing("a log", "maybe"), thing("a lamp", "maybe")]), "Player eye: unsure - look at: a log; a lamp")
        self.assertEqual(review.screen_verdict_line([thing("a fire in the water", "sure")]), "Player eye: fail - a fire in the water (left)")
        both = [thing("a fire in the water", "sure"), thing("a bush on a treetop", "sure"), thing("a log", "maybe")]
        self.assertEqual(review.screen_verdict_line(both), "Player eye: fail - a fire in the water (left); 1 more in the list")


class ScreenCommand(unittest.TestCase):
    def run_main(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = review.main(list(argv))
            except SystemExit as stop:
                code = stop.code
        return code, out.getvalue(), err.getvalue()

    def test_a_screen_needs_no_role_and_prints_its_request(self):
        code, out, _ = self.run_main("--screen", "--image", STILL, "--meant", "the bridge is broken on purpose", "--print-prompt")
        self.assertEqual(code, 0)
        self.assertIn("one whole play", out)
        self.assertIn("- the bridge is broken on purpose", out)

    def test_a_screen_is_one_picture_and_meant_belongs_to_it(self):
        code, _, err = self.run_main("--screen", "--image", STILL, "--image", STILL, "--print-prompt")
        self.assertEqual(code, 2)
        self.assertIn("--screen takes one --image", err)
        code, _, err = self.run_main("--image", STILL, "--role", "stone=liftable", "--meant", "x", "--print-prompt")
        self.assertEqual(code, 2)
        self.assertIn("--meant goes with --screen", err)

    def test_a_picture_that_is_not_a_screen_still_needs_a_role(self):
        code, _, err = self.run_main("--image", STILL, "--print-prompt")
        self.assertEqual(code, 2)
        self.assertIn("--role", err)


if __name__ == "__main__":
    unittest.main()
