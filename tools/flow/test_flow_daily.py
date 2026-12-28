#!/usr/bin/env python3
"""The nightly's drafts push and its pull of one account.

Run: python3 -m unittest tools/flow/test_flow_daily.py   (CI does not run Python tests; run it by hand)
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flow_daily  # noqa: E402


class PushTests(unittest.TestCase):
    """push_images(): one push an image, and a night whose rows could not reach the private record says where they are and goes on."""

    def push(self, stderrs, code=0):
        orig = flow_daily.subprocess.run, flow_daily.ASSETS, flow_daily.DAILY, flow_daily.REPO
        said = iter(stderrs)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                tmp = Path(tmp)
                flow_daily.ASSETS, flow_daily.DAILY, flow_daily.REPO = tmp, tmp, tmp
                (tmp / "node_modules").mkdir(), (tmp / "acc").mkdir()
                rows = {}
                for i in range(len(stderrs)):
                    (tmp / f"{i}.png").write_text("x")
                    rows[f"m{i}"] = {"type": "image", "status": "downloaded", "path": str(tmp / f"{i}.png"), "kind": "still", "created": "2026-12-22", "model": None}
                (tmp / "acc/items.json").write_text(json.dumps(rows))
                flow_daily.subprocess.run = lambda cmd, **kw: subprocess.CompletedProcess(cmd, code, "", next(said))
                out = flow_daily.push_images([{"name": "acc", "alias": "flow-1"}], False)
                done = json.loads((tmp / "pushed.json").read_text()) if (tmp / "pushed.json").exists() else []
        finally:
            flow_daily.subprocess.run, flow_daily.ASSETS, flow_daily.DAILY, flow_daily.REPO = orig
        return out, done

    def test_a_record_out_of_reach_is_said_and_every_image_still_goes(self):
        kept = "drafts: save: committed, could not reach GitHub; the rows are kept in /r/drafts/drafts.jsonl and go with the next save\n"
        (text, bad), done = self.push(["drafts: save: pushed abc\n", kept])
        self.assertFalse(bad)
        self.assertIn("drafts pushed 2 (save: committed, could not reach GitHub; the rows are kept in /r/drafts/drafts.jsonl", text)
        self.assertEqual(done, ["m0", "m1"])

    def test_a_later_save_that_went_clears_the_note(self):
        (text, _bad), _done = self.push(["drafts: x; the rows are kept in /r and go with the next save\n", "drafts: save: pushed abc\n"])
        self.assertEqual(text, "drafts pushed 2")

    def test_a_push_that_failed_is_not_marked_done(self):
        (text, bad), done = self.push(["no store"], code=1)
        self.assertTrue(bad)
        self.assertEqual(done, [])


class PullTests(unittest.TestCase):
    """pull(): each account has its own time allowance, a run past it resumes the next night, and what is said names the account and the item."""

    def pull(self, account, result=None, boom=None):
        calls = []
        orig_run, orig_browser = flow_daily.subprocess.run, flow_daily.profile_browser

        class Browser:
            def __enter__(self):
                return 9222

            def __exit__(self, *_):
                return False

        def run(cmd, **kw):
            calls.append((cmd, kw))
            if boom:
                raise boom
            return result

        flow_daily.subprocess.run, flow_daily.profile_browser = run, lambda _n: Browser()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                flow_daily.DAILY = Path(tmp)
                out = flow_daily.pull(account, False)
        finally:
            flow_daily.subprocess.run, flow_daily.profile_browser = orig_run, orig_browser
        return out, calls

    def done(self, code, out="", err=""):
        return subprocess.CompletedProcess([], code, out, err)

    def test_an_account_gets_its_own_deadline_and_the_wall_clock_is_a_little_past_it(self):
        _out, calls = self.pull({"name": "eladjohny", "alias": "flow-2", "profile": 2, "minutes": 20}, self.done(0, "RESULT eladjohny items 1 held 1 new 0 failed 0\n"))
        cmd, kw = calls[0]
        self.assertEqual(cmd[cmd.index("--deadline") + 1], "1200")
        self.assertEqual(kw["timeout"], 1200 + flow_daily.GRACE_S)
        _out, calls = self.pull({"name": "x", "alias": "flow-1", "profile": 1}, self.done(0, "RESULT x items 1 held 1 new 0 failed 0\n"))
        self.assertEqual(calls[0][0][calls[0][0].index("--deadline") + 1], str(flow_daily.DEADLINE_S))

    def test_a_run_that_stops_on_its_deadline_is_partial_and_names_the_item(self):
        out = self.pull({"name": "eladjohny", "alias": "flow-2", "profile": 2}, self.done(5, "RESULT eladjohny items 90 held 40 fetched 12 new 50 failed 0 stopped on video/2026-12-14/clip-ab12cd34 (the deadline)\n"))[0]
        self.assertEqual(out[0], "partial")
        self.assertIn("stopped on video/2026-12-14/clip-ab12cd34", out[1])

    def test_a_wall_clock_timeout_is_a_failure_that_names_the_account_and_says_the_next_run_resumes(self):
        out = self.pull({"name": "eladjohny", "alias": "flow-2", "profile": 2}, boom=subprocess.TimeoutExpired(["flowdl"], 3600))[0]
        self.assertEqual(out[0], "failed")
        self.assertIn("eladjohny", out[1])
        self.assertIn("3600", out[1])
        self.assertIn("resumes", out[1])

    def test_a_blocked_account_says_what_blocked_it_not_the_last_warning_line(self):
        err = "(node:1) [DEP0169] DeprecationWarning: url.parse()\n(Use `node --trace-deprecation ...` to show where the warning was created)\n"
        out = self.pull({"name": "eladjohny", "alias": "flow-2", "profile": 2}, self.done(3, "05:13:28 BLOCKED owner's click needed: eladjohny a dialog window is on screen /x/blocked.png\n", err))[0]
        self.assertEqual(out[0], "blocked")
        self.assertIn("a dialog window is on screen", out[1])
        self.assertNotIn("trace-deprecation", out[1])



if __name__ == "__main__":
    unittest.main()
