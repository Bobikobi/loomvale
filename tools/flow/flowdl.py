#!/usr/bin/env python3
"""Google Flow downloader: list every project and media item of one signed-in account, fetch what is missing.

flowdl.py ACCOUNT PORT [--list-only] [--limit N] [--root DIR]

The browser is already open (CDP on PORT); this opens its own tab and closes only that tab.
Exit 0 done, 3 a window needs the owner, 4 an item failed, 5 the account's --deadline passed: it stopped between two items and says which one
(RESULT ... stopped on <item>); everything saved stays saved and the next run resumes, a held item is never fetched again.
flowdl.py ACCOUNT PORT [--deadline SECONDS] too: stop starting items after that many seconds.
It presses one thing that leaves the page: Download > "... Original size". Nothing that generates, upscales or buys.
A dialog or consent window stops the account: exit 3, the tab is left open as it is.
Files: ROOT/ACCOUNT/<video|image>/<YYYY-MM-DD>/<slug>-<id8>.<ext> + <file>.json; state: ROOT/ACCOUNT/items.json.
ROOT/ACCOUNT/already.json ({media id: path}) names items held from an earlier pull: never fetched again.
"""
import argparse
import datetime
import json
import re
import shutil
import sys
import time
from pathlib import Path

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

MIN_FREE = 15 * 10**9
HOME = "https://flow.google.com/"
TOUR_TEXT = re.compile(r"Welcome to the new Flow|^\s*[1-3]\s*/\s*3\s")
SKIP_BUTTON = re.compile(r"^\s*Skip\s*$", re.I)
BLOCK_BUTTONS = re.compile(r"^\s*(I agree|Get started|Agree|Accept all|Accept)\s*$", re.I)


class Blocked(Exception):
    pass


class Budget:
    """How many more items this run may try, and until when: `out(what)` is true once the count or the deadline is spent and remembers the first item it refused."""

    def __init__(self, limit, deadline=None, clock=time.monotonic):
        self.left, self.deadline, self.clock = limit, deadline, clock
        self.stopped_on, self.timed_out = None, False

    def take(self):
        self.left -= 1

    def out(self, what=None):
        late = self.deadline is not None and self.clock() >= self.deadline
        if late and self.left > 0:  # the clock ended the run only if the count had not
            self.timed_out = True
        if late or self.left <= 0:
            if self.stopped_on is None and what is not None:
                self.stopped_on = what
            return True
        return False


class EmptyDownload(RuntimeError):
    """The download finished with a file under 1000 bytes (seen 12.12: credits spent, 0 bytes back); pressing again fetched it."""


def log(*a):
    print(datetime.datetime.now().strftime("%H:%M:%S"), *a, flush=True)


def token(url):
    """The stable part of a media address: the same on the tile and in the listing."""
    m = re.search(r"/asb/([A-Za-z0-9_\-]{20,})", url or "")
    return m.group(1)[:80] if m else None


def strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, list):
        for y in x:
            yield from strings(y)


def dig(x, *path):
    for i in path:
        if not isinstance(x, list) or len(x) <= i:
            return None
        x = x[i]
    return x


def payloads(responses):
    for r in responses:
        if "batchexecute" not in r.url:
            continue
        try:
            text = r.text()
        except Exception:
            continue
        for line in text.split("\n"):
            if line.startswith("[["):
                for e in json.loads(line):
                    if e[0] == "wrb.fr" and e[2]:
                        yield e[1], json.loads(e[2])


def record(m, titles):
    """One listing row from one Zzl0ze media record, plus the address tokens that bind it to a tile."""
    gen = dig(m, 5, 6)
    video = bool(dig(m, 7))
    edit_en, edit_ui = dig(gen, 2, 0, 0), dig(gen, 2, 0, 3)
    prompt = dig(m, 5, 1) or edit_ui or edit_en
    if video:
        prompt_en = dig(m, 7, 0, 7)
        model = dig(gen, 1, 0, 0, 0) or dig(m, 7, 0, 12)
        kind = "generated"
        if (prompt_en or "").startswith("<"):
            prompt_en = None
    else:
        prompt_en = edit_en or dig(m, 6, 0, 7)
        code = dig(m, 6, 0, 8)
        model = None if code is None else f"image model code {code}"
        kind = "uploaded" if dig(m, 6, 0) is None else "generated"
    created = dig(m, 5, 0, 0)
    size = m[5][-1] if isinstance(m[5][-1], int) else None
    row = {
        "media_id": m[0], "project_id": m[1], "workflow_id": m[2],
        "title": titles.get(m[2]), "type": "video" if video else "image", "kind": kind,
        "prompt": prompt, "prompt_en": prompt_en, "model": model,
        "created_epoch": created,
        "created": datetime.datetime.fromtimestamp(created).astimezone().isoformat(timespec="seconds"),
        "bytes_listed": size,
    }
    tokens = {t for t in map(token, strings(m[5])) if t} if m[5] else set()
    thumb = token(dig(m, 5, 5))
    return row, thumb, tokens


def slug(row):
    text = row["prompt_en"] or row["prompt"] or row["title"] or row["kind"]
    if row["kind"] == "uploaded":
        text = Path(row["title"] or "upload").stem
    text = re.sub(r"^Video:\s*", "", text)
    words = re.findall(r"[^\W_]+", text.lower())
    return "-".join(words[:7])[:60] or "item"


def write_sidecar(path, row, account):
    """<stem>.json: `art:drafts push` reads prompt, tool and date from it."""
    side = {**row, "account": account, "tool": f"google-flow {row['model'] or row['kind']}", "date": row["created"]}
    path.with_suffix(".json").write_text(json.dumps(side, ensure_ascii=False, indent=1))


class Account:
    def __init__(self, name, root, page):
        self.name, self.dir, self.pg = name, Path(root) / name, page
        self.dir.mkdir(parents=True, exist_ok=True)
        self.state_file = self.dir / "items.json"
        self.state = json.loads(self.state_file.read_text()) if self.state_file.exists() else {}
        already = self.dir / "already.json"
        self.already = json.loads(already.read_text()) if already.exists() else {}
        self.responses = []
        page.on("response", lambda r: self.responses.append(r))
        self.menus_seen = set()
        self.fetched = 0

    def save(self):
        tmp = self.state_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.state, ensure_ascii=False, indent=1))
        tmp.replace(self.state_file)

    def guard(self, tours=0):
        url = self.pg.url
        if not url.startswith(HOME) or not re.match(r"(project/[0-9a-f-]{36}(/(edit/[0-9a-f-]{36}|trash))?)?/?$", url[len(HOME):].split("?")[0]):
            raise Blocked(f"sent to {url.split('?')[0]}")
        if self.pg.locator("mat-dialog-container:visible, [role=dialog]:visible, [role=alertdialog]:visible").count():
            if tours < 2 and self.skip_tour():  # at most twice: a tour whose Skip does nothing is a window for the owner, not a loop (13:21 on 16.12, the first live run spun for 20 minutes); 16.12: Flow's "Welcome to the new Flow homepage 1 / 3" tour blocked all three accounts; its Skip button is all it asks
                return self.guard(tours + 1)
            raise Blocked("a dialog window is on screen")
        if self.pg.get_by_role("button", name=BLOCK_BUTTONS).locator("visible=true").count():
            raise Blocked("a consent or start button is on screen")

    def skip_tour(self):
        """Presses Skip on Flow's welcome tour, and only on it: a window with a tour's text and a Skip button. Anything else stays a window for the owner."""
        skip = self.pg.get_by_role("button", name=SKIP_BUTTON).locator("visible=true")
        if skip.count() and self.pg.get_by_text(TOUR_TEXT).locator("visible=true").count():
            skip.first.click()
            self.pg.wait_for_timeout(1200)
            log("skipped the welcome tour")
            return True
        return False

    def go(self, url, wait=10000):
        self.responses.clear()
        self.pg.goto(url)
        self.pg.wait_for_timeout(wait)
        self.guard()

    def scroll(self, dy):
        self.pg.mouse.move(700, 450)
        self.pg.mouse.wheel(0, dy)
        self.pg.wait_for_timeout(900)

    def projects(self):
        self.go(HOME)
        who = self.pg.locator("[aria-label^='Google Account:']")
        label = " ".join(who.first.get_attribute("aria-label").split()) if who.count() else ""
        if f"({self.name}@gmail.com)" not in label:
            raise Blocked(f"this browser's Flow is not signed in as {self.name}")
        for _ in range(8):
            self.scroll(2500)
        found = {}
        for rpc, p in payloads(self.responses):
            if rpc == "UpteDb":
                for e in p[0] or []:
                    found[e[0]] = dig(e, 1, 0)
        for a in self.pg.locator("a[href*='/project/']").all():
            found.setdefault(a.get_attribute("href").split("/project/")[1][:36], None)
        return found

    def media(self, pid):
        """Every media record of the open project page."""
        titles, raw = {}, {}
        for rpc, p in payloads(self.responses):
            if rpc != "Zzl0ze":
                continue
            for w in p[1] or []:
                titles[w[0]] = dig(w, 3, 0)
            for m in p[2] or []:
                raw[m[0]] = m
        return {i: record(m, titles) for i, m in raw.items() if m[1] == pid}

    # ---- downloading

    def target(self, row):
        day = row["created"][:10]
        ext = "mp4" if row["type"] == "video" else "jpg"
        return self.dir / row["type"] / day / f"{slug(row)}-{row['media_id'][:8]}.{ext}"

    def pick_original(self, row, opener):
        """opener() shows the menu that holds Original size; press exactly that entry."""
        opener()
        self.pg.wait_for_timeout(1300)
        items = self.pg.locator("[role=menuitem]:visible")
        labels = [t.strip().replace("\n", " ") for t in items.all_inner_texts()]
        want = [t for t in labels if t.endswith("Original size") or re.search(r"Original size \(\w+\)$", t)]
        if (row["type"], tuple(labels)) not in self.menus_seen:
            self.menus_seen.add((row["type"], tuple(labels)))
            log("menu for", row["type"], labels)
        self.guard()
        if len(want) != 1 or "Upscal" in want[0]:
            raise RuntimeError(f"no single Original size entry in {labels}")
        with self.pg.expect_download(timeout=180000) as dl:
            items.nth(labels.index(want[0])).click()
        return dl.value, want[0]

    def keep(self, row, got, label, route):
        download, path = got, self.target(row)
        ext = Path(download.suggested_filename).suffix.lower()
        if ext == ".gif" or (row["type"] == "video" and ext != ".mp4"):
            raise RuntimeError(f"unexpected file type {ext}")
        if ext:
            path = path.with_suffix(".jpg" if ext == ".jpeg" else ext)
        path.parent.mkdir(parents=True, exist_ok=True)
        download.save_as(path)
        size = path.stat().st_size
        if size < 1000:
            path.unlink()
            raise EmptyDownload("empty download")
        if row["bytes_listed"] and size != row["bytes_listed"]:  # another item's file, or another rendition
            aside = self.dir / "unmatched"
            aside.mkdir(exist_ok=True)
            path.replace(aside / path.name)
            raise RuntimeError(f"{size} bytes, Flow lists {row['bytes_listed']}: set aside in unmatched/")
        row = {**row, "status": "downloaded", "path": str(path), "bytes": size, "menu_entry": label,
               "route": route, "downloaded": datetime.datetime.now().astimezone().isoformat(timespec="seconds")}
        write_sidecar(path, row, self.name)
        self.state[row["media_id"]] = row
        self.save()
        self.fetched += 1
        log("saved", path.relative_to(self.dir), size, "listed", row["bytes_listed"])
        self.guard()

    def item_name(self, row):
        """The path an item is saved under, from the account's folder: what a stop names."""
        return str(self.target(row).relative_to(self.dir))

    def with_retry(self, attempt, tries=3):
        """attempt() presses Download and keeps the file; an empty file is pressed again, up to `tries` times in all."""
        for n in range(tries):
            try:
                return attempt()
            except EmptyDownload:
                if n == tries - 1:
                    raise
                log("empty download, pressing again", n + 1, "of", tries - 1)
                self.pg.keyboard.press("Escape")
                self.pg.wait_for_timeout(8000)

    def room(self):
        if shutil.disk_usage(self.dir).free < MIN_FREE:
            raise SystemExit("STOP: under 15 GB free on the data disk")

    def fail(self, row, why):
        self.state[row["media_id"]] = {**row, "status": "failed", "reason": why}
        self.save()
        log("FAILED", row["media_id"][:8], why)

    def tokens_of(self, element):
        urls = element.evaluate("e => [...(e.matches('img,video') ? [e] : e.querySelectorAll('img,video'))].flatMap(m => [m.currentSrc, m.src, m.poster])")
        return {token(u) for u in urls} - {None}

    def from_tiles(self, pending, budget):
        for _ in range(3):
            self.scroll(-4000)
        tried, still, shown = set(), 0, set()
        while still < 3 and not budget.out():
            before = len(shown)
            for tile in self.pg.locator("flow-grid-tile-container").element_handles():
                try:  # the grid is virtual: a tile can be gone by the time it is read
                    tokens = self.tokens_of(tile)
                except PlaywrightError:
                    continue
                shown |= tokens
                hit = [i for i, (_, thumb, _t) in pending.items() if thumb in tokens]
                if len(hit) != 1 or hit[0] in tried:
                    continue
                mid = hit[0]
                tried.add(mid)
                row = pending[mid][0]
                if budget.out(self.item_name(row)):
                    break
                budget.take()
                self.room()
                try:
                    tile.scroll_into_view_if_needed()
                    if pending[mid][1] not in self.tokens_of(tile):
                        raise RuntimeError("the tile changed while scrolling")

                    def attempt():
                        tile.click(button="right")
                        self.pg.wait_for_timeout(1000)
                        self.guard()
                        entry = self.pg.locator("[role=menuitem]:visible").filter(has_text="Download")
                        if entry.count() != 1:
                            raise RuntimeError(f"{entry.count()} Download entries in the tile menu")
                        if entry.get_attribute("aria-haspopup"):
                            got, label = self.pick_original(row, entry.hover)
                        else:  # an upload has one size: Download gives the file at once
                            with self.pg.expect_download(timeout=180000) as dl:
                                entry.click()
                            got, label = dl.value, "Download"
                        self.keep(row, got, label, "tile menu")

                    self.with_retry(attempt)
                except Blocked:
                    raise
                except Exception as e:
                    self.guard()
                    self.fail(row, f"tile menu: {str(e).splitlines()[0][:200]}")
                self.pg.keyboard.press("Escape")
                self.pg.wait_for_timeout(600)
                self.guard()
            still = 0 if len(shown) > before else still + 1
            self.scroll(600)

    def from_history(self, pid, pending, budget):
        """Older versions of an edited item sit in the history column of its edit page."""
        for wf in sorted({v[0]["workflow_id"] for v in pending.values()}):
            if budget.out():
                return
            self.go(f"{HOME}project/{pid}/edit/{wf}", 9000)
            for mid, (row, thumb, tokens) in [(i, v) for i, v in pending.items() if v[0]["workflow_id"] == wf]:
                if budget.out(self.item_name(row)):
                    return
                cards = []
                for el in self.pg.locator("img, video").element_handles():
                    box = el.bounding_box()
                    if box and box["x"] > 900 and box["width"] > 150 and thumb in self.tokens_of(el):
                        cards.append(el)
                if len(cards) != 1:
                    continue
                card = cards[0]
                budget.take()
                self.room()
                try:
                    def opener():
                        card.hover()
                        self.pg.wait_for_timeout(900)
                        box = card.bounding_box()
                        inside = []
                        for b in self.pg.get_by_role("button", name="Download", exact=True).all():
                            bb = b.bounding_box()
                            if bb and box["x"] <= bb["x"] + bb["width"] / 2 <= box["x"] + box["width"] \
                                    and box["y"] <= bb["y"] + bb["height"] / 2 <= box["y"] + box["height"]:
                                inside.append(b)
                        if len(inside) != 1:
                            raise RuntimeError(f"{len(inside)} download buttons on the history card")
                        inside[0].click()

                    def attempt():
                        try:  # an upload downloads on the button itself; the rest open the size menu
                            with self.pg.expect_download(timeout=8000) as dl:
                                opener()
                            got, label = dl.value, "Download"
                        except PlaywrightTimeout:
                            got, label = self.pick_original(row, lambda: None)
                        self.keep(row, got, label, "history card")

                    self.with_retry(attempt)
                except Blocked:
                    raise
                except Exception as e:
                    self.guard()
                    self.fail(row, f"history: {str(e).splitlines()[0][:200]}")
                self.pg.keyboard.press("Escape")
                self.pg.wait_for_timeout(600)

    def in_trash(self, pid, left, budget):
        """What is on no tile and no history card: in the Trash (its page offers Restore, never Download), or a failure."""
        for mid, (row, _thumb, _tokens) in left.items():
            if budget.out(self.item_name(row)):
                return
            self.go(f"{HOME}project/{pid}/edit/{row['workflow_id']}", 8000)
            if self.pg.get_by_role("button", name="Restore", exact=True).count():  # read only: never pressed
                self.state[mid] = {**row, "status": "not downloadable", "reason": "in Flow's Trash: it offers no Download"}
                self.save()
                log("in trash", mid[:8])
            elif self.state.get(mid, {}).get("status") != "failed":
                self.fail(row, "on no tile, no history card and not in Trash")

    def held(self, mid):
        r = self.state.get(mid)
        return bool(r) and r.get("status") in ("downloaded", "already here")

    def run(self, list_only, limit, deadline=None):
        budget = Budget(limit, time.monotonic() + deadline if deadline else None)
        self.budget = budget
        listing = {"account": self.name, "listed": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
                   "projects": [], "items": []}
        projects = self.projects()
        log("projects", len(projects), list(projects.values()))
        if not projects:
            raise Blocked("no project on the home page (signed out?)")
        for pid, title in projects.items():
            self.go(f"{HOME}project/{pid}", 11000)
            for _ in range(8):
                self.scroll(1500)
            if not any(rpc == "Zzl0ze" for rpc, _p in payloads(self.responses)):
                raise RuntimeError(f"the item listing of project {title} did not load")
            found = self.media(pid)
            log("project", title, "media", len(found), "workflows", len({v[0]["workflow_id"] for v in found.values()}))
            listing["projects"].append({"project_id": pid, "title": title, "media": len(found),
                                        "workflows": len({v[0]["workflow_id"] for v in found.values()})})
            for mid, (row, _th, _tk) in found.items():
                row["project"] = title
                listing["items"].append(row)
                if mid in self.already:
                    self.state[mid] = {**row, "status": "already here", "path": self.already[mid]}
            self.save()
            pending = {i: v for i, v in found.items() if not self.held(i)}
            if list_only or not pending or budget.out():
                continue
            self.go(f"{HOME}project/{pid}", 11000)
            for _ in range(8):
                self.scroll(1500)
            fresh = self.media(pid)
            pending = {i: fresh.get(i, pending[i]) for i in pending}
            for v in pending.values():
                v[0]["project"] = title
            self.from_tiles(pending, budget)
            left = {i: v for i, v in pending.items() if not self.held(i)}
            older = {i: v for i, v in left.items() if self.state.get(i, {}).get("status") != "not downloadable"}
            if older:
                self.from_history(pid, older, budget)
            self.in_trash(pid, {i: v for i, v in left.items() if not self.held(i)}, budget)
        tmp = self.dir / "listing.tmp"
        tmp.write_text(json.dumps(listing, ensure_ascii=False, indent=1))
        tmp.replace(self.dir / "listing.json")
        ids = [i["media_id"] for i in listing["items"]]
        status = [self.state.get(i, {}).get("status") for i in ids]
        failed = status.count("failed")
        log("RESULT", self.name, "items", len(ids), "held", sum(map(self.held, ids)), "fetched", self.fetched,
            "new", sum(not self.held(i) and st != "not downloadable" for i, st in zip(ids, status)), "failed", failed,
            *(["stopped on", f"{budget.stopped_on or 'the next project'} (the deadline)"] if budget.timed_out else []))
        return failed


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("account")
    ap.add_argument("port", type=int)
    ap.add_argument("--root", default="/mnt/data/flow-assets")
    ap.add_argument("--list-only", action="store_true")
    ap.add_argument("--limit", type=int, default=10**6)
    ap.add_argument("--deadline", type=int, default=0, help="seconds: stop between two items once this has passed (exit 5, the next run resumes)")
    a = ap.parse_args()
    with sync_playwright() as p:
        ctx = p.chromium.connect_over_cdp(f"http://127.0.0.1:{a.port}").contexts[0]
        pg = ctx.new_page()
        pg.set_viewport_size({"width": 1280, "height": 900})
        acc = Account(a.account, a.root, pg)
        blocked = False
        try:
            failed = acc.run(a.list_only, a.limit, a.deadline or None)
        except Blocked as e:
            blocked = True
            shot = acc.dir / "blocked.png"
            pg.screenshot(path=str(shot))
            log("BLOCKED owner's click needed:", a.account, e, shot)
            sys.exit(3)
        finally:
            if not blocked:
                pg.close()
        if failed and not a.list_only:
            sys.exit(4)
        if acc.budget.timed_out:
            sys.exit(5)

if __name__ == "__main__":
    main()
