#!/usr/bin/env python3
"""The nightly Google Flow pull: every account, only what is new, then inventory and drafts.

flow_daily.py [--dry]     (the unit runs it through the machine's job wrapper, named outside git)

--dry lists every account and says what it would fetch and push: nothing is downloaded or uploaded, no alert.
Accounts: <assets>/daily/accounts.json (not in git), a list in run order of
  {"name": "<gmail name, also the folder>", "alias": "<name used in git>", "profile": N}  (flow-open.sh's profile N)
  {"name": ..., "alias": ..., "rig": true}                                                 (the invisible rig)
It starts only invisible browsers and closes only the ones it started. See README.md beside this file.
"""
import argparse
import contextlib
import datetime
import fcntl
import json
import os
import re
import signal
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
ASSETS = Path(os.environ.get("FLOW_ASSETS", "/mnt/data/flow-assets"))
DAILY = ASSETS / "daily"
AGENT = Path.home() / "browser-agent"
PY = AGENT / "venv/bin/python"


def clean_env(**extra):
    """No snap or desktop variables: a VS Code terminal's crash Chrome at start."""
    keep = ("HOME", "USER", "LANG", "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS")
    env = {k: os.environ[k] for k in keep if k in os.environ}
    env["PATH"] = f"{Path.home()}/.local/bin:/usr/local/bin:/usr/bin:/bin"
    return {**env, **extra}


def listener(port):
    out = subprocess.run(["ss", "-ltnpH", f"sport = :{port}"], capture_output=True, text=True).stdout
    m = re.search(r"pid=(\d+)", out)
    return int(m.group(1)) if m else None


def alive(pid):
    with contextlib.suppress(OSError, ValueError):
        os.kill(int(pid), 0)
        return True
    return False


def stop(proc):
    if proc.poll() is None:
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            proc.wait(20)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)


@contextlib.contextmanager
def profile_browser(n):
    """The account's own Chrome profile on a virtual display; an already open one is used and left open."""
    port, profile = 9370 + n, AGENT / f"profiles/flow-{n}"
    lock = profile / "SingletonLock"
    if lock.is_symlink() and alive(os.readlink(lock).rsplit("-", 1)[-1]):
        if not listener(port):
            raise RuntimeError(f"profile flow-{n} is open without its debug port")
        yield port
        return
    if listener(port):
        raise RuntimeError(f"port {port} is held by another program")
    display = f":{80 + n}"
    started = []
    try:
        quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL, "start_new_session": True}
        started.append(subprocess.Popen(["Xvfb", display, "-screen", "0", "1440x900x24", "-nolisten", "tcp"], env=clean_env(), **quiet))
        time.sleep(1)
        started.append(subprocess.Popen(
            ["google-chrome", "--ozone-platform=x11", "--window-size=1400,900", "--no-first-run",
             "--no-default-browser-check", "--password-store=gnome", f"--remote-debugging-port={port}",
             "--remote-debugging-address=127.0.0.1", f"--user-data-dir={profile}", "about:blank"],
            env=clean_env(DISPLAY=display), **quiet))
        for _ in range(60):
            if listener(port):
                break
            time.sleep(0.5)
        else:
            raise RuntimeError("Chrome did not open its debug port")
        yield port
    finally:
        for proc in reversed(started):
            stop(proc)


def rig_display():
    """The virtual display start.sh makes for the rig (:99), by its own command line, never "any Xvfb"."""
    return set(subprocess.run(["pgrep", "-f", "^Xvfb :99 "], capture_output=True, text=True).stdout.split())


@contextlib.contextmanager
def rig_browser():
    port = int((AGENT / "PORT").read_text().split()[0])
    if subprocess.run([str(PY), str(AGENT / "rigport.py")], capture_output=True).returncode:
        raise RuntimeError("a foreign browser holds the rig's port")
    started = not listener(port)
    display = set()  # the display this run's start.sh brought up, if it did
    if started:
        before = rig_display()
        subprocess.run([str(AGENT / "start.sh")], env=clean_env(), check=True, stdout=subprocess.DEVNULL, timeout=60)
        display = rig_display() - before
    try:
        yield port
    finally:
        if started and listener(port):
            import urllib.request
            tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=10))
            ours = ("about:blank", "https://flow.google.com/", "https://accounts.google.com/")  # a blocked tab of ours too
            if all(t["url"].startswith(ours) for t in tabs if t["type"] == "page"):  # nobody else came in
                os.kill(listener(port), signal.SIGTERM)
                time.sleep(3)
                for pid in display:
                    os.kill(int(pid), signal.SIGTERM)


DEADLINE_S = 50 * 60  # an account's allowance when accounts.json gives it no "minutes": flowdl stops between two items past it (15.12: flow-2 ran 3600 s and lost the night)
GRACE_S = 10 * 60     # the wall clock past the allowance, for the item in hand and the browser's tab to close; past that the run is killed and counted failed


def pull(account, dry):
    """(state, text): state is ok, partial (the allowance ran out between two items: the next run resumes), blocked or failed."""
    deadline = int(account.get("minutes", DEADLINE_S // 60) * 60)
    browser = rig_browser() if account.get("rig") else profile_browser(account["profile"])
    try:
        with browser as port:
            cmd = [str(PY), str(HERE / "flowdl.py"), account["name"], str(port), "--root", str(ASSETS), "--deadline", str(deadline)]
            run = subprocess.run(cmd + (["--list-only"] if dry else []), capture_output=True, text=True, timeout=deadline + GRACE_S)
    except subprocess.TimeoutExpired as e:
        text = lambda b: (b.decode(errors="replace") if isinstance(b, bytes) else b) or ""
        said, err = text(e.stdout), text(e.stderr)
        with (DAILY / "detail.log").open("a") as f:  # what it said until it was stopped: the only trace of where it stuck
            f.write(said[-6000:] + err[-3000:])
        lines = [ln for ln in said.splitlines() if ln.strip() and "DeprecationWarning" not in ln]
        return "failed", f"{account['name']}: flowdl ran past {deadline + GRACE_S} s and was stopped; what it saved is kept and the next run resumes. It last said: {lines[-1][:120] if lines else 'nothing'}"
    except Exception as e:
        return "failed", f"{account['name']}: {str(e).splitlines()[0][:200] if str(e) else type(e).__name__}"
    with (DAILY / "detail.log").open("a") as f:
        f.write(run.stdout + run.stderr[-3000:])
    result = re.search(r"RESULT \S+ (.*)", run.stdout)
    blocked = re.search(r"BLOCKED (.*)", run.stdout)  # 16.12: the last stderr line was a Node warning, not the reason
    last = [ln for ln in (run.stdout + run.stderr).strip().splitlines() if "DeprecationWarning" not in ln and "trace-deprecation" not in ln]
    text = result.group(1) if result else (blocked.group(1) if blocked else (last[-1][:200] if last else f"exit {run.returncode}"))
    return {0: "ok", 3: "blocked", 5: "partial"}.get(run.returncode, "failed"), text


def push_images(accounts, dry):
    """Images downloaded and not yet in the drafts store, one push each so each keeps its own provenance."""
    done_file = DAILY / "pushed.json"
    done = set(json.loads(done_file.read_text())) if done_file.exists() else set()
    waiting = []
    for account in accounts:
        state = ASSETS / account["name"] / "items.json"
        for mid, row in (json.loads(state.read_text()) if state.exists() else {}).items():
            if row["type"] == "image" and row["status"] == "downloaded" and mid not in done and Path(row["path"]).exists():
                waiting.append((account["alias"], mid, row))
    if not (REPO / "node_modules").is_dir():
        return f"{len(waiting)} images wait: no node_modules in {REPO}", bool(waiting)
    pushed = 0
    for alias, mid, row in waiting:
        prov = (f"Google Flow ({alias}), {row['kind']}, media {mid}, created {row['created']}, "
                f"model: {row['model'] or 'none (an upload)'}")
        run = subprocess.run(["pnpm", "-s", "art:drafts", "push", row["path"], "--label", alias, "--provenance", prov, "--backfill"]
                             + (["--dry"] if dry else []), cwd=REPO, capture_output=True, text=True, timeout=600)
        if run.returncode:
            return f"drafts push failed after {pushed} of {len(waiting)}: {(run.stdout + run.stderr).strip()[-200:]}", True
        pushed += 1
        if not dry:
            done.add(mid)
            done_file.write_text(json.dumps(sorted(done), indent=1))
    word = "would push" if dry else "pushed"
    return f"drafts {word} {pushed}", False


INDEX = "tools/kit-gen/drafts.jsonl"
PAGES = ["docs/art/DRAFTS_SUMMARY.md", "docs/art/ANIM_INDEX.md", "docs/art/ANIM_INDEX.json"]
BRANCH = "ops/flow-night-index-"
GH_REPO, GH_USER = "Bobikobi/loomvale", "Bobikobi"
WORK = Path("/mnt/data/GAME.worktrees")
PR_BODY = """The nightly Flow pull pushed {n} drafts to the art store and appended their index lines here, so the drafts have their provenance on develop.

- `tools/kit-gen/drafts.jsonl`: {n} lines appended after develop's last line; none edited, removed or reordered.{skipped}
- `docs/art/DRAFTS_SUMMARY.md` (and the anim index) regenerated with `pnpm art:drafts pages`.
- No picture in git. Opened by `tools/flow/flow_daily.py` itself, the commit step of the nightly (stamp {stamp}).

Tree: none: art provenance
Source: the Flow nightly pull (recipe "google-flow uploaded"); the pictures are in the drafts store, not in this repo.
"""


def merge_same_id(lines):
    """One line per picture. The same picture pulled by two accounts (the drafts id is the picture's content hash) is pushed twice and leaves two lines with one id (15.12: three ids,
    flow-1 and flow-main held the same figure stills); they become the first push's line with every other push's `sources` entries added after its own (an entry
    already there is not repeated). The first push's other fields are kept as they are. A line without a `sources` list is kept as it is."""
    out, at = [], {}  # out: [line text, row, merged?]
    for line in lines:
        row = json.loads(line)
        if row["id"] not in at:
            at[row["id"]] = len(out)
            out.append([line, row, False])
            continue
        first = out[at[row["id"]]]
        if not isinstance(first[1].get("sources"), list):
            first[1]["sources"] = []
        known = first[1]["sources"]
        for source in row["sources"] if isinstance(row.get("sources"), list) else []:
            if source not in known:
                known.append(source)
        first[2] = True
    return [json.dumps(row, ensure_ascii=False, separators=(",", ":")) if merged else line for line, row, merged in out]


def commit_index_lines(repo, dry, run=None, work=None, keep=None, stamp=None):
    """The index lines the drafts push left in the job's checkout go to a pull request, by themselves.

    The lines are the tail of the checkout's index beyond its committed text (anything else is refused and left alone).
    They are copied to `keep`, appended to a fresh origin/develop in a throwaway worktree (ids already on develop skipped),
    the pages regenerated, one branch `ops/flow-night-index-<stamp>` pushed and a pull request into develop opened. Only after
    that the checkout's file is put back to its committed text. On any failure the lines stay where they are and the
    night counts it (`count("index PR", ...)`). An earlier night's index PR still open holds the lines back: two PRs that
    append to the same end of the same file would conflict. Returns (text, bad); text is empty when there was nothing to do.
    """
    run = run or (lambda args, **kw: subprocess.run(args, capture_output=True, text=True, timeout=900, **kw))
    work, keep = Path(work or WORK), Path(keep or DAILY)
    stamp = stamp or f"{datetime.datetime.now():%Y%m%d-%H%M}"
    if dry:
        return "", False
    repo = Path(repo)
    committed = run(["git", "show", f"HEAD:{INDEX}"], cwd=repo)
    if committed.returncode:
        return f"index lines: git could not read the committed index: {committed.stderr.strip()[-150:]}", True
    now = (repo / INDEX).read_text()
    if now == committed.stdout:
        return "", False
    if not now.startswith(committed.stdout) or (committed.stdout and not committed.stdout.endswith("\n")):
        return "index lines: the file is not its committed text plus appended lines (a line was edited or removed); left as it is", True
    tail = now[len(committed.stdout):].splitlines()
    try:
        ids = [json.loads(line)["id"] for line in tail]
    except (ValueError, KeyError, TypeError):
        return "index lines: a new line is not an index row (JSON with an id); left as it is", True
    keep.mkdir(parents=True, exist_ok=True)
    (keep / f"index-lines-{stamp}.jsonl").write_text("".join(line + "\n" for line in tail))  # the lines as the push left them, before any merge
    tail = merge_same_id(tail)
    token = run(["gh", "auth", "token", "--user", GH_USER])
    env = {**os.environ, "GH_TOKEN": token.stdout.strip()} if token.returncode == 0 and token.stdout.strip() else None
    if env is None:
        return f"index lines: {len(tail)} wait; no gh login for {GH_USER}", True
    fetched = run(["git", "fetch", "-q", "origin", "develop"], cwd=repo, env=env)
    if fetched.returncode:
        return f"index lines: {len(tail)} wait; fetch failed: {fetched.stderr.strip()[-150:]}", True
    listed = run(["gh", "pr", "list", "-R", GH_REPO, "--state", "open", "--limit", "100", "--json", "number,headRefName"], env=env)
    if listed.returncode:
        return f"index lines: {len(tail)} wait; gh could not list the open pull requests: {listed.stderr.strip()[-150:]}", True
    earlier = [p for p in json.loads(listed.stdout or "[]") if p["headRefName"].startswith(BRANCH)]
    if earlier:
        return f"index lines: {len(tail)} wait: the index PR #{earlier[0]['number']} of an earlier night is still open", False
    branch, tree = BRANCH + stamp, work / f"flow-index-{stamp}"
    made = run(["git", "worktree", "add", "-q", "-b", branch, str(tree), "origin/develop"], cwd=repo)
    if made.returncode:
        return f"index lines: {len(tail)} wait; no worktree: {made.stderr.strip()[-150:]}", True
    try:
        return _index_pr(repo, tree, branch, tail, stamp, run, env)
    except Exception as e:  # a timeout or a bad line on develop is a counted failure, not a crash that skips the count
        return f"index lines: {len(tail)} wait; {type(e).__name__}: {str(e)[:150]}", True
    finally:
        run(["git", "worktree", "remove", "--force", str(tree)], cwd=repo)
        run(["git", "branch", "-D", branch], cwd=repo)
        run(["git", "worktree", "prune"], cwd=repo)


def _index_pr(repo, tree, branch, tail, stamp, run, env):
    base = (tree / INDEX).read_text()
    if base and not base.endswith("\n"):
        base += "\n"
    have = {json.loads(line)["id"] for line in base.splitlines() if line.strip()}
    fresh = [line for line in tail if json.loads(line)["id"] not in have]
    skipped = len(tail) - len(fresh)
    if not fresh:
        run(["git", "checkout", "--", INDEX], cwd=repo)
        return f"index lines: all {skipped} already on develop; the checkout is back to its committed text", False
    (tree / INDEX).write_text(base + "".join(line + "\n" for line in fresh))
    steps = [(["pnpm", "install", "--frozen-lockfile", "--prefer-offline", "--silent"], "install"),
             (["pnpm", "-s", "art:drafts", "pages"], "pages")]
    for args, name in steps:
        done = run(args, cwd=tree, env=env)
        if done.returncode:
            return f"index lines: {len(tail)} wait; {name} failed: {(done.stdout + done.stderr).strip()[-150:]}", True
    for args in (["git", "add", INDEX, *[page for page in PAGES if (tree / page).exists()]],
                 ["git", "commit", "-q", "-m", f"drafts: the {len(fresh)} Flow nightly uploads of {stamp} enter the index\n\nAppend only; pages regenerated. Opened by the nightly's commit step."]):
        done = run(args, cwd=tree, env=env)
        if done.returncode:
            return f"index lines: {len(tail)} wait; {args[1]} failed: {(done.stdout + done.stderr).strip()[-150:]}", True
    check = run(["git", "show", f"HEAD:{INDEX}"], cwd=tree)
    if check.returncode or check.stdout != base + "".join(line + "\n" for line in fresh):
        return f"index lines: {len(tail)} wait; the committed index is not develop's plus the new lines", True
    pushed = run(["git", "push", "-q", "-u", "origin", branch], cwd=tree, env=env)
    if pushed.returncode:
        return f"index lines: {len(tail)} wait; push failed: {pushed.stderr.strip()[-150:]}", True
    body = PR_BODY.format(n=len(fresh), stamp=stamp, skipped=f" {skipped} already on develop, skipped." if skipped else "")
    made = run(["gh", "pr", "create", "-R", GH_REPO, "--base", "develop", "--head", branch,
                "--title", f"drafts: the {len(fresh)} Flow nightly uploads of {stamp[:8]} enter the index", "--body", body], env=env)
    if made.returncode:
        return f"index lines: {len(tail)} wait; the branch {branch} is pushed but its PR failed: {made.stderr.strip()[-150:]}", True
    run(["git", "checkout", "--", INDEX], cwd=repo)
    number = re.search(r"/pull/(\d+)", made.stdout)
    return f"index PR #{number[1] if number else '?'}: {len(fresh)} lines" + (f", {skipped} already on develop" if skipped else ""), False


def alarm(title, body):
    subprocess.run(["notify-send", "-u", "critical", title, body], check=False)
    with (ASSETS / "ALERT.txt").open("a") as f:
        f.write(f"{datetime.datetime.now():%Y-%m-%d %H:%M} {title}: {body}\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    dry = ap.parse_args().dry
    DAILY.mkdir(parents=True, exist_ok=True)
    lock = (DAILY / ".lock").open("w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit("another flow run holds the lock")
    try:
        ok = night(dry)
    except BaseException as e:  # a crash must count and be logged, not pass in silence
        line = f"{datetime.datetime.now():%Y-%m-%d %H:%M} CRASH | {type(e).__name__}: {str(e)[:200]}"
        with (DAILY / "flow-daily.log").open("a") as f:
            f.write(line + "\n")
        if not dry:
            count("the run", False, str(e)[:200])
        raise
    if ok:
        sys.exit(0)
    sys.exit("flow-daily PROBLEM: " + ("; ".join(FAILED) or "the drafts push or the index step (see flow-daily.log)"))  # exit 1, and the unit's failure says which account


def tell_manager(new, drafts):
    """A night that brought something: one line to the manager; the line names the index pull request the commit step opened, or why the lines wait.
    The channel's file is named by FLOW_PENDING (local, outside git); without it the line goes to ALERT.txt."""
    pushed = re.search(r"drafts pushed (\d+)", drafts)
    if not new and not (pushed and int(pushed[1])):
        return
    who = ", ".join(f"{alias} {n}" for alias, n in new.items()) or "none"
    line = f"{datetime.datetime.now():%d.%m %H:%M} FLOW nightly: {sum(new.values())} new ({who}); {drafts}\n"
    try:
        with open(os.environ["FLOW_PENDING"], "a") as f:
            f.write(line)
    except (KeyError, OSError):
        with (ASSETS / "ALERT.txt").open("a") as f:
            f.write(line)


def count(name, ok, text):
    """Failed nights in a row, per account and for the drafts push; the second one raises the alert."""
    state_file = DAILY / "state.json"
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    mine = state.setdefault(name, {"nights": 0, "day": None})
    today = f"{datetime.date.today()}"
    if ok:
        mine.update(nights=0, day=None)
    else:
        if mine["day"] != today:  # two runs on one day are one night
            mine.update(nights=mine["nights"] + 1, day=today)
        if mine["nights"] >= 2:
            alarm("Flow: two failed nights in a row", f"{name}: {text}")
    state_file.write_text(json.dumps(state, indent=1))


FAILED = []  # the accounts a night could not pull, for the run's exit to name


def night(dry):
    accounts = json.loads((DAILY / "accounts.json").read_text())
    parts, bad, new = [], False, {}
    for account in accounts:
        status, text = pull(account, dry)
        parts.append(f"{account['alias']}: {status} ({text})")
        print(parts[-1], flush=True)
        found = re.search(r"\bnew (\d+)", text)
        if found and int(found[1]):
            new[account["alias"]] = int(found[1])
        if status not in ("ok", "partial"):
            FAILED.append(f"{account['alias']} ({account['name']}) {status}: {text}")
        bad |= status not in ("ok", "partial")  # partial: stopped on its allowance, resumes next night
        if dry:
            continue
        if status == "blocked":
            alarm("Flow: owner's click needed", f"{account['alias']}: {text}")
        count(account["alias"], status in ("ok", "partial"), text)
    subprocess.run([sys.executable, str(HERE / "inventory.py"), "--root", str(ASSETS)], check=True, stdout=subprocess.DEVNULL)
    drafts, drafts_bad = push_images(accounts, dry)
    print(drafts)
    if not dry:
        count("drafts push", not drafts_bad, drafts)
        index, index_bad = commit_index_lines(REPO, dry)
        if index:
            drafts += f", {index}"
            print(index)
        count("index PR", not index_bad, index)
        drafts_bad |= index_bad
        count("the run", True, "")
        tell_manager(new, drafts)
    line = f"{datetime.datetime.now():%Y-%m-%d %H:%M} {'DRY ' if dry else ''}{'PROBLEM' if bad or drafts_bad else 'OK'} | " + " | ".join(parts + [drafts])
    with (DAILY / "flow-daily.log").open("a") as f:
        f.write(line + "\n")
    print(line)
    return not (bad or drafts_bad)

if __name__ == "__main__":
    main()
