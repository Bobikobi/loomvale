#!/usr/bin/env python3
"""The nightly's commit step: the index lines its drafts push leaves in the job's checkout go to a pull request.

Run: python3 -m unittest tools/flow/test_flow_daily.py   (CI does not run Python tests; run it by hand)

A local bare repository stands in for origin; `gh` and `pnpm` are stubs, git is real.
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flow_daily  # noqa: E402

INDEX = "tools/kit-gen/drafts.jsonl"
SUMMARY = "docs/art/DRAFTS_SUMMARY.md"


def row(i):
    return json.dumps({"id": f"id{i:04d}", "recipe": "google-flow uploaded"}, separators=(",", ":")) + "\n"


def git(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, check=True).stdout


class Fakes:
    """What run() is given in place of the real tools; every call is kept in `calls`."""

    def __init__(self, open_prs=(), create_fails=False, pages_fails=False):
        self.calls, self.open_prs, self.create_fails, self.pages_fails = [], list(open_prs), create_fails, pages_fails

    def __call__(self, args, cwd=None, env=None, **kw):
        self.calls.append((list(args), cwd, env))
        out = lambda text="", rc=0: subprocess.CompletedProcess(args, rc, text, "")
        if args[0] == "gh":
            if args[1:3] == ["auth", "token"]:
                return out("token-not-printed\n")
            if args[1:3] == ["pr", "list"]:
                return out(json.dumps([{"number": n, "headRefName": h} for n, h in self.open_prs]))
            if args[1:3] == ["pr", "create"]:
                return out("", 1) if self.create_fails else out("https://github.com/Bobikobi/loomvale/pull/4242\n")
            raise AssertionError(f"unexpected gh call: {args}")
        if args[0] == "pnpm":
            if "pages" in args:
                if self.pages_fails:
                    return out("", 1)
                with (Path(cwd) / SUMMARY).open("a") as f:
                    f.write("pages regenerated\n")
            return out()
        return subprocess.run(args, cwd=cwd, env=env, capture_output=True, text=True)


class CommitStep(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        origin, seed = self.tmp / "origin.git", self.tmp / "seed"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "develop", str(origin)], check=True)
        subprocess.run(["git", "clone", "-q", str(origin), str(seed)], check=True, capture_output=True)
        git(seed, "config", "user.email", "t@example.org"), git(seed, "config", "user.name", "t")
        (seed / "tools/kit-gen").mkdir(parents=True), (seed / "docs/art").mkdir(parents=True)
        (seed / INDEX).write_text(row(1) + row(2))
        (seed / SUMMARY).write_text("summary\n")
        git(seed, "add", "-A"), git(seed, "commit", "-qm", "base"), git(seed, "push", "-q", "origin", "develop")
        self.seed, self.origin = seed, origin
        # the job's checkout: on its own branch, at the base commit
        self.repo = self.tmp / "job"
        subprocess.run(["git", "clone", "-q", str(origin), str(self.repo)], check=True, capture_output=True)
        git(self.repo, "config", "user.email", "t@example.org"), git(self.repo, "config", "user.name", "t")
        git(self.repo, "switch", "-q", "-c", "ops/flow-night")
        # origin's develop moves on after the job's checkout was made: another PR appended a line
        (seed / INDEX).write_text(row(1) + row(2) + row(9))
        git(seed, "commit", "-qam", "another PR"), git(seed, "push", "-q", "origin", "develop")
        self.work, self.keep = self.tmp / "work", self.tmp / "keep"
        self.work.mkdir(), self.keep.mkdir()

    def tearDown(self):
        subprocess.run(["rm", "-rf", str(self.tmp)])

    def append(self, *ids):
        with (self.repo / INDEX).open("a") as f:
            f.writelines(row(i) for i in ids)

    def step(self, fakes, dry=False):
        return flow_daily.commit_index_lines(self.repo, dry, run=fakes, work=self.work, keep=self.keep, stamp="20261214-0510")

    def branch_file(self, branch="ops/flow-night-index-20261214-0510"):
        return git(self.origin, "show", f"{branch}:{INDEX}")

    def test_new_lines_go_to_a_branch_off_develop_and_the_checkout_is_restored(self):
        self.append(10, 11)
        fakes = Fakes()
        text, bad = self.step(fakes)
        self.assertFalse(bad, text)
        self.assertIn("4242", text)
        # develop's own file (with the line the checkout never had) plus exactly the two new lines
        self.assertEqual(self.branch_file(), row(1) + row(2) + row(9) + row(10) + row(11))
        self.assertIn("pages regenerated", git(self.origin, "show", f"ops/flow-night-index-20261214-0510:{SUMMARY}"))
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2), "checkout is back to its committed state")
        self.assertEqual(git(self.repo, "status", "--short"), "")
        self.assertEqual(list(self.work.iterdir()), [], "the throwaway worktree is gone")
        self.assertEqual((self.keep / "index-lines-20261214-0510.jsonl").read_text(), row(10) + row(11))
        create = next(c for c, _, _ in fakes.calls if c[:3] == ["gh", "pr", "create"])
        self.assertEqual(create[create.index("--base") + 1], "develop")
        self.assertIn("Tree: none: art provenance", create[create.index("--body") + 1])
        self.assertFalse([c for c, _, _ in fakes.calls if c[:3] == ["gh", "auth", "switch"]])

    def test_a_failed_pull_request_leaves_the_lines_in_the_checkout(self):
        self.append(10)
        text, bad = self.step(Fakes(create_fails=True))
        self.assertTrue(bad, text)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2) + row(10))
        self.assertEqual(list(self.work.iterdir()), [])

    def test_a_failed_pages_run_leaves_the_lines_in_the_checkout(self):
        self.append(10)
        text, bad = self.step(Fakes(pages_fails=True))
        self.assertTrue(bad, text)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2) + row(10))
        self.assertNotIn("ops/flow-night-index-20261214-0510", git(self.origin, "branch", "--list"))

    def test_no_new_lines_and_a_dry_run_do_nothing(self):
        fakes = Fakes()
        self.assertEqual(self.step(fakes), ("", False))
        self.append(10)
        fakes = Fakes()
        text, bad = self.step(fakes, dry=True)
        self.assertFalse(bad)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2) + row(10))
        self.assertEqual(fakes.calls, [])

    def test_a_file_that_is_not_the_committed_one_plus_appended_lines_is_refused(self):
        (self.repo / INDEX).write_text(row(2) + row(10))  # the first line was removed
        fakes = Fakes()
        text, bad = self.step(fakes)
        self.assertTrue(bad, text)
        self.assertEqual((self.repo / INDEX).read_text(), row(2) + row(10), "left exactly as found")
        self.assertEqual([c for c, _, _ in fakes.calls if c[0] == "gh"], [])

    def test_a_line_that_is_not_an_index_row_is_refused(self):
        with (self.repo / INDEX).open("a") as f:
            f.write("not json\n")
        text, bad = self.step(Fakes())
        self.assertTrue(bad, text)
        self.assertEqual(git(self.repo, "status", "--short").strip(), "M tools/kit-gen/drafts.jsonl")

    def test_a_second_push_of_a_known_id_adds_a_source_instead_of_a_new_line(self):
        def line(i, label, file="f.jpg"):
            return json.dumps({"id": i, "tool": "google-flow", "sources": [{"label": label, "file": file}]}, separators=(",", ":")) + "\n"
        with (self.repo / INDEX).open("a") as f:
            f.write(line("ec58315a7906b954", "flow-1") + line("0123456789abcdef", "flow-2") + line("ec58315a7906b954", "flow-main", "g.jpg") + line("ec58315a7906b954", "flow-1"))
        fakes = Fakes()
        text, bad = self.step(fakes)
        self.assertFalse(bad, text)
        kept = (Path(self.keep) / "index-lines-20261214-0510.jsonl").read_text().splitlines()
        self.assertEqual(len(kept), 4, "the lines as the push left them are kept before any merge")
        committed = [json.loads(ln) for ln in self.branch_file().splitlines() if ln.strip()]
        merged = [r for r in committed if r["id"] == "ec58315a7906b954"]
        self.assertEqual(len(merged), 1)
        self.assertEqual([x["label"] for x in merged[0]["sources"]], ["flow-1", "flow-main"], "the first push's fields stay, the others' sources are added once")
        self.assertEqual(sum(r["id"] == "0123456789abcdef" for r in committed), 1)


    def test_an_id_already_on_develop_is_skipped(self):
        self.append(9, 10)  # id 9 reached develop by another PR
        text, bad = self.step(Fakes())
        self.assertFalse(bad, text)
        self.assertEqual(self.branch_file(), row(1) + row(2) + row(9) + row(10))
        self.assertIn("1 already on develop", text)

    def test_when_every_line_is_already_on_develop_nothing_is_opened_and_the_checkout_is_restored(self):
        self.append(9)
        fakes = Fakes()
        text, bad = self.step(fakes)
        self.assertFalse(bad, text)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2))
        self.assertEqual([c for c, _, _ in fakes.calls if c[:3] == ["gh", "pr", "create"]], [])
        self.assertNotIn("ops/flow-night-index", git(self.origin, "branch", "--list"))

    def test_an_earlier_nights_open_pull_request_holds_the_lines_back(self):
        self.append(10)
        fakes = Fakes(open_prs=[(1300, "ops/flow-night-index-1213"), (7, "fix/other")])
        text, bad = self.step(fakes)
        self.assertFalse(bad, text)
        self.assertIn("#1300", text)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2) + row(10))
        self.assertEqual([c for c, _, _ in fakes.calls if c[:3] == ["gh", "pr", "create"]], [])
        self.assertNotIn("ops/flow-night-index", git(self.origin, "branch", "--list"))

    def test_a_tool_that_times_out_or_a_bad_line_on_develop_is_a_counted_failure_not_a_crash(self):
        self.append(10)

        class Slow(Fakes):
            def __call__(self, args, cwd=None, env=None, **kw):
                if args[0] == "pnpm" and "pages" in args:
                    raise subprocess.TimeoutExpired(args, 900)
                return super().__call__(args, cwd=cwd, env=env, **kw)

        text, bad = self.step(Slow())
        self.assertTrue(bad, text)
        self.assertIn("1 wait", text)
        self.assertIn("TimeoutExpired", text)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2) + row(10))
        self.assertEqual(list(self.work.iterdir()), [], "the throwaway worktree is gone")
        # one malformed line in develop's own index
        (self.seed / INDEX).write_text(row(1) + row(2) + row(9) + "not json\n")
        git(self.seed, "commit", "-qam", "broken line"), git(self.seed, "push", "-q", "origin", "develop")
        text, bad = self.step(Fakes())
        self.assertTrue(bad, text)
        self.assertEqual((self.repo / INDEX).read_text(), row(1) + row(2) + row(10))
        self.assertEqual(list(self.work.iterdir()), [])

    def test_only_the_nights_own_branch_is_pushed_with_the_token_not_in_the_arguments(self):
        self.append(10)
        fakes = Fakes()
        self.step(fakes)
        self.assertEqual(git(self.origin, "branch", "--list", "--format=%(refname:short)").split(), ["develop", "ops/flow-night-index-20261214-0510"])
        for c, _, _ in fakes.calls:
            self.assertNotIn("token-not-printed", " ".join(c))
        pushes = [(c, e) for c, _, e in fakes.calls if c[:2] == ["git", "push"]]
        self.assertTrue(pushes and all(e and e.get("GH_TOKEN") == "token-not-printed" for _, e in pushes))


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



    def test_a_repeated_id_with_a_sources_value_that_is_not_a_list_does_not_crash_the_merge(self):
        rows = [json.dumps({"id": "a", "sources": None}), json.dumps({"id": "a", "sources": [{"label": "flow-2"}]}), json.dumps({"id": "b", "sources": "x"}), json.dumps({"id": "b"})]
        out = [json.loads(r) for r in flow_daily.merge_same_id(rows)]
        self.assertEqual([r["id"] for r in out], ["a", "b"])
        self.assertEqual(out[0]["sources"], [{"label": "flow-2"}])


if __name__ == "__main__":
    unittest.main()
