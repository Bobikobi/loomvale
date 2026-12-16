"""Unit tests for the Flow downloader's retry of an empty download (no browser needed: playwright is stubbed).

Run: python3 -m unittest discover -s tools/flow -p 'test_*.py'   (tools/test/flow-download.test.ts runs it in `pnpm verify`)
"""
import sys
import tempfile
import types
import unittest
from pathlib import Path

for name in ("playwright", "playwright.sync_api"):  # flowdl imports playwright at the top; the tests never touch a browser
    sys.modules.setdefault(name, types.ModuleType(name))
api = sys.modules["playwright.sync_api"]
for attr in ("Error", "TimeoutError"):
    setattr(api, attr, type(attr, (Exception,), {}))
api.sync_playwright = lambda: None
sys.path.insert(0, str(Path(__file__).parent))
import flowdl  # noqa: E402


class FakeKeyboard:
    def press(self, key):
        pass


class FakePage:
    url = flowdl.HOME
    keyboard = FakeKeyboard()
    waits = []

    def on(self, *_):
        pass

    def wait_for_timeout(self, ms):
        self.waits.append(ms)

    def locator(self, *_):
        return types.SimpleNamespace(count=lambda: 0)

    def get_by_role(self, *_a, **_k):
        return types.SimpleNamespace(locator=lambda *_: types.SimpleNamespace(count=lambda: 0))


class FakeDownload:
    suggested_filename = "clip.mp4"

    def __init__(self, size):
        self.size = size

    def save_as(self, path):
        Path(path).write_bytes(b"x" * self.size)


ROW = {"media_id": "a" * 36, "project_id": "p", "workflow_id": "w", "title": "t", "type": "video", "kind": "generated",
       "prompt": "a wolf shakes", "prompt_en": None, "model": "Omni", "created_epoch": 0,
       "created": "2026-12-12T20:00:00+02:00", "bytes_listed": None}


class RetryTests(unittest.TestCase):
    def account(self, root):
        acct = flowdl.Account("fake", root, FakePage())
        FakePage.waits = []
        return acct

    def run_attempts(self, sizes, tries=3):
        calls = []
        with tempfile.TemporaryDirectory() as root:
            acct = self.account(root)
            it = iter(sizes)

            def attempt():
                calls.append(1)
                acct.keep(ROW, FakeDownload(next(it)), "Original size", "test")

            try:
                acct.with_retry(attempt, tries)
                error = None
            except flowdl.EmptyDownload as e:
                error = e
            files = [p for p in Path(root).rglob("*.mp4")]
            return len(calls), error, [p.stat().st_size for p in files]

    def test_a_good_file_is_kept_on_the_first_press(self):
        calls, error, sizes = self.run_attempts([5000])
        self.assertEqual((calls, error, sizes), (1, None, [5000]))

    def test_a_zero_byte_file_is_pressed_again_and_the_second_file_is_kept(self):
        calls, error, sizes = self.run_attempts([0, 5000])
        self.assertEqual((calls, error, sizes), (2, None, [5000]))

    def test_two_empty_files_then_a_good_one_still_lands(self):
        calls, error, sizes = self.run_attempts([0, 10, 5000])
        self.assertEqual((calls, error, sizes), (3, None, [5000]))

    def test_three_empty_files_fail_loudly_and_leave_no_file_behind(self):
        calls, error, sizes = self.run_attempts([0, 0, 0])
        self.assertEqual(calls, 3)
        self.assertIsInstance(error, flowdl.EmptyDownload)
        self.assertEqual(sizes, [])

    def test_another_error_is_not_retried(self):
        with tempfile.TemporaryDirectory() as root:
            acct = self.account(root)
            calls = []

            def attempt():
                calls.append(1)
                raise RuntimeError("no single Original size entry")

            with self.assertRaises(RuntimeError):
                acct.with_retry(attempt)
            self.assertEqual(len(calls), 1)


class DeadlineTests(unittest.TestCase):
    """--deadline: an account that runs past its allowance stops between two items, says which one it stopped on and keeps everything it saved (the next run resumes: a held item is never fetched again)."""

    def test_the_budget_runs_out_by_count_or_by_the_clock_and_remembers_the_first_item_it_refused(self):
        now = [100.0]
        b = flowdl.Budget(2, deadline=150.0, clock=lambda: now[0])
        self.assertFalse(b.out("a"))
        b.take()
        self.assertFalse(b.out("b"))
        now[0] = 151.0
        self.assertTrue(b.out("c"))
        self.assertTrue(b.out("d"))
        self.assertEqual(b.stopped_on, "c")
        self.assertTrue(b.timed_out)
        count = flowdl.Budget(1, deadline=None)
        count.take()
        self.assertTrue(count.out("z"))
        self.assertFalse(count.timed_out, "the count ran out, not the clock")

    def test_a_welcome_tour_is_skipped_not_treated_as_a_window_that_needs_the_owner(self):
        class Locator:
            def __init__(self, n, page=None):
                self.n, self.page = n, page
                self.first = self

            def locator(self, *_):
                return self

            def count(self):
                return self.n

            def click(self):
                self.page.tour = False

        class Page(FakePage):
            tour = True

            def locator(self, sel, *_):
                return Locator(1 if self.tour and "dialog" in sel else 0)

            def get_by_text(self, *_a, **_k):
                return Locator(1 if self.tour else 0)

            def get_by_role(self, role, name=None, **_k):
                if "Skip" in getattr(name, "pattern", str(name)):
                    return Locator(1 if self.tour else 0, self)
                return Locator(0)

        with tempfile.TemporaryDirectory() as root:
            acct = flowdl.Account("fake", root, Page())
            acct.guard()
            self.assertFalse(acct.pg.tour)


    def test_a_tour_whose_skip_does_nothing_is_a_window_for_the_owner_after_two_presses(self):
        clicks = []

        class Hit:
            first = None

            def __init__(self, n):
                self.n = n
                self.first = self

            def locator(self, *_):
                return self

            def count(self):
                return self.n

            def click(self):
                clicks.append(1)

        class Stuck(FakePage):
            def locator(self, sel, *_):
                return Hit(1 if "dialog" in sel else 0)

            def get_by_text(self, *_a, **_k):
                return Hit(1)

            def get_by_role(self, role, name=None, **_k):
                return Hit(1 if "Skip" in getattr(name, "pattern", str(name)) else 0)

        with tempfile.TemporaryDirectory() as root:
            acct = flowdl.Account("fake", root, Stuck())
            with self.assertRaises(flowdl.Blocked):
                acct.guard()
        self.assertEqual(len(clicks), 2)


    def test_the_count_ending_the_run_is_not_a_deadline_and_a_deadline_without_an_item_still_says_so(self):
        now = [0]
        by_count = flowdl.Budget(0, deadline=10, clock=lambda: now[0])
        now[0] = 11
        self.assertTrue(by_count.out("a"))
        self.assertFalse(by_count.timed_out, "the count had run out first")
        by_clock = flowdl.Budget(5, deadline=10, clock=lambda: now[0])
        self.assertTrue(by_clock.out())
        self.assertTrue(by_clock.timed_out)
        self.assertIsNone(by_clock.stopped_on, "no item was named: the exit still counts as the deadline")


if __name__ == "__main__":
    unittest.main()
