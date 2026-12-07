#!/usr/bin/env python3
"""Player-eye reviewer: an experienced gamer's eye on one picture, a scene, a still, a clip sheet or an object
(.claude/skills/player-eye/SKILL.md). Standard library only.

  review.py --image PATH [--image PATH ...] --role "name=role" [--role ...] [--note TEXT] [--model sonnet]
  review.py --screen --image FRAME [--meant TEXT ...] [--role "name=role" ...] [--note TEXT] [--model sonnet]
  review.py ... --print-prompt      only print the request, so any session can judge with its own eyes

`--screen` is for one whole play screen: it asks for a list of every thing that does not make sense, each `sure` or
`maybe`, where the four questions would give the whole screen one answer (the skill, "A whole screen"). A small screen
(a phone's) is sent at twice its size, each pixel doubled, when Pillow is there; without Pillow it goes as it is.

The questions and the screen's list are read from the skill, so there is one copy of them. The judge is `ask-claude --model sonnet --image ...`
when it is on the PATH (one plain API call on the owner's monthly credit). Prints a JSON verdict. Exit codes:
0 verdict printed; 2 bad usage; 3 no judge (credit refused, exit 8 of ask-claude, or ask-claude missing): judge by eye
with the skill; 4 the judge's answer could not be read (printed raw on stderr).
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SKILL = Path(__file__).resolve().parents[2] / ".claude" / "skills" / "player-eye" / "SKILL.md"
ANSWERS = ("pass", "fail", "unsure")


def read_questions(skill=SKILL):
    """[(id, title, text)] from the skill's "The questions" section: `- **Q1 Title.** text`, text may wrap."""
    body = skill.read_text(encoding="utf-8")
    section = re.search(r"^## The questions\n(.*?)(?=^## )", body, re.S | re.M)
    if not section:
        raise SystemExit(f"no '## The questions' section in {skill}")
    found = re.findall(r"^- \*\*(Q\d) ([^*]+?)\.\*\* (.*?)(?=\n\s*\n|^- \*\*Q\d|\Z)", section.group(1), re.S | re.M)
    if not found:
        raise SystemExit(f"no '- **Q1 Title.** text' items in {skill}")
    return [(q, title, " ".join(text.split())) for q, title, text in found]


def read_screen_rules(skill=SKILL):
    """[(title, text)] from the skill's "A whole screen" section: `- **Title.** text`, text may wrap."""
    body = skill.read_text(encoding="utf-8")
    section = re.search(r"^## A whole screen\n(.*?)(?=^## )", body, re.S | re.M)
    if not section:
        raise SystemExit(f"no '## A whole screen' section in {skill}")
    found = re.findall(r"^- \*\*([^*]+?)\.\*\* (.*?)(?=\n\s*\n|^- \*\*|\Z)", section.group(1), re.S | re.M)
    if not found:
        raise SystemExit(f"no '- **Title.** text' items under 'A whole screen' in {skill}")
    return [(title, " ".join(text.split())) for title, text in found]


def build_screen_prompt(meant, roles, note, rules):
    lines = [
        "You are an experienced player of action RPGs who has never seen this game's code or documents. Attached: one whole play",
        "screen. Go over it slowly, area by area, thing by thing, the way a player's eye wanders over a screen, and make a list.",
        *[f"{title}. {text}" for title, text in rules],
        "The game's camera looks down at a slant: people are seen from above and slightly in front, objects at a slight angle.",
        "Do not count that as a fault. Not your job: art style, colour, taste, story text, and what the game's rules are. The buttons",
        "and text boxes of the game's own display lie on top of the world: a thing partly covered by one is not a fault.",
        "Say each thing in a player's plain words, never developer words like sprite, scale, anchor or frame data.",
    ]
    if roles:
        lines += ["What some things in the screen are meant to be in the game:"] + [f"- {r}" for r in roles]
    if meant:
        lines += ["Meant to be so by the makers, do not report:"] + [f"- {m}" for m in meant]
    if note:
        lines += ["Note from the submitter: " + note]
    lines += [
        "",
        "Reply with JSON only, no other text, in exactly this shape:",
        '{"things": [{"what": "the thing, in three to six words", "where": "where it is on the screen", '
        '"why": "one line in a player\'s words", "sure": "sure|maybe"}]}',
    ]
    return "\n".join(lines)


def grown(image, folder):
    """A small screen at a whole multiple of its size, each pixel repeated, so that a small thing in it can be seen: the
    judge reads a picture up to 1568 pixels on its long side. (path, multiple); the screen as it is without Pillow."""
    try:
        from PIL import Image  # a drawing helper, only for a small screen
    except ImportError:
        print("player-eye: no Pillow, the screen goes at its own size", file=sys.stderr)
        return image, 1
    screen = Image.open(image)
    k = round(1568 / max(screen.size))
    if k < 2:
        return image, 1
    out = Path(folder) / f"{Path(image).stem}.x{k}.png"
    screen.resize((screen.width * k, screen.height * k), Image.NEAREST).save(out)
    return str(out), k


def parse_screen(text):
    """The judge's list (it may wrap it in a code fence), the `sure` things first; a thing with no `sure` word is a `maybe`."""
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        raise ValueError("no JSON object in the answer")
    data = json.loads(match.group(0))
    things = data.get("things") if isinstance(data, dict) else None
    if not isinstance(things, list):
        raise ValueError("no list of things in the answer")
    out = []
    for t in things:
        if not isinstance(t, dict) or not str(t.get("what") or "").strip():
            raise ValueError("a thing in the list has no name")
        out.append({
            "what": " ".join(str(t["what"]).split()),
            "where": " ".join(str(t.get("where") or "").split()),
            "why": " ".join(str(t.get("why") or "").split()),
            "sure": "sure" if str(t.get("sure") or "").strip().lower() == "sure" else "maybe",
        })
    return sorted(out, key=lambda t: t["sure"] != "sure")


def screen_verdict_line(things):
    """A `sure` thing fails the screen; with none, the `maybe` things are what to look at; an empty list passes."""
    sure = [t for t in things if t["sure"] == "sure"]
    if sure:
        first = sure[0]["what"] + (f" ({sure[0]['where']})" if sure[0]["where"] else "")
        more = f"; {len(sure) - 1} more in the list" if len(sure) > 1 else ""
        return f"Player eye: fail - {first}{more}"
    if things:
        return "Player eye: unsure - look at: " + "; ".join(t["what"] for t in things)
    return "Player eye: pass"


def build_prompt(images, roles, note, questions):
    lines = [
        "You are an experienced player of action RPGs who has never seen this game's code or documents. You sit down and look at",
        "the picture the way a player does: do I get what this is and what I can do, do I believe what a body does here, is it the",
        "same everywhere and from frame to frame, does anything make me stop and frown. Answer in a player's plain words (\"why did",
        "the stone just change?\", \"why is he standing in the tree?\"), never developer words like sprite, scale, anchor or frame data.",
        "",
        "Pictures, in the order attached: " + "; ".join(f"{i}. {Path(p).name}" for i, p in enumerate(images, 1)) + ".",
        "What is in the picture, and what each thing is meant to be in the game (judge the picture against it):",
        *[f"- {r}" for r in roles],
    ]
    if note:
        lines += ["Note from the submitter: " + note]
    lines += ["", "Answer these four questions, each pass, fail or unsure, with one line of reason that names what you see:"]
    lines += [f"{q} {title}. {text}" for q, title, text in questions]
    lines += [
        "",
        "Not your job, never judge them: sizes in pixels, palettes, outlines, frame counts (code measures those), art style, colour",
        "or taste, and story text. A question about the look only goes in \"open\"; leave the four answers on logic.",
        "The game's camera looks down at a slant: people are seen from above and slightly in front, objects at a slight angle, all in one",
        "picture style. Do not count that difference of angle as a fault.",
        "Use `unsure` only when the picture itself cannot answer one of the four questions (for example no figure beside the object to",
        "compare size); then say in \"ask\" what one plain question would settle it. Never use `unsure` for how the game works",
        "(what a prompt means, what an unseen action looks like, what the camera is): judge what you can see and put the rest in \"frown\".",
        "\"frown\" is one more line: what would make you stop and frown that the answers did not say, or empty.",
        "",
        "Reply with JSON only, no other text, in exactly this shape:",
        '{"Q1": {"answer": "pass|fail|unsure", "reason": "one line"}, "Q2": {...}, "Q3": {...}, "Q4": {...},',
        ' "frown": "one line or empty", "ask": "the one question for the owner, or empty", "open": ["a look-only question, if any"]}',
    ]
    return "\n".join(lines)


def parse_answer(text, questions):
    """The judge's JSON (it may wrap it in a code fence) checked against the questions."""
    match = re.search(r"\{.*\}", text, re.S)
    if not match:
        raise ValueError("no JSON object in the answer")
    data = json.loads(match.group(0))
    for q, _, _ in questions:
        entry = data.get(q)
        if not isinstance(entry, dict) or str(entry.get("answer", "")).lower() not in ANSWERS:
            raise ValueError(f"{q} has no pass, fail or unsure answer")
        entry["answer"] = entry["answer"].lower()
        entry["reason"] = " ".join(str(entry.get("reason", "")).split())
    return data


def verdict_line(data, questions):
    """The first failing question decides; with none failing, any unsure; else pass (the skill's rule)."""
    for q, _, _ in questions:
        if data[q]["answer"] == "fail":
            return f"Player eye: fail - {q} {data[q]['reason']}"
    for q, _, _ in questions:
        if data[q]["answer"] == "unsure":
            ask = str(data.get("ask") or "").strip() or data[q]["reason"]
            return f"Player eye: unsure - {ask}"
    return "Player eye: pass"


def judge(prompt, images, model):
    """ask-claude's answer text; SystemExit 3 when there is no judge to ask."""
    if not shutil.which("ask-claude"):
        raise SystemExit("player-eye: no ask-claude on this machine - judge by eye with the skill (use --print-prompt).") from None
    cmd = ["ask-claude", "--model", model]
    for p in images:
        cmd += ["--image", p]
    done = subprocess.run(cmd, input=prompt, capture_output=True, text=True)
    if done.returncode == 8:
        print("player-eye: ask-claude refused (credit refused or past its mark) - judge by eye with the skill (use --print-prompt).", file=sys.stderr)
        raise SystemExit(3)
    if done.returncode != 0:
        print(f"player-eye: ask-claude failed with exit {done.returncode}: {done.stderr.strip()}", file=sys.stderr)
        raise SystemExit(4)
    return done.stdout


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--image", action="append", default=[], metavar="PATH", help="a picture; repeat for more (one still, a sheet, or frames)")
    ap.add_argument("--role", action="append", default=[], metavar="name=role", help="an object in the picture and its role; repeat")
    ap.add_argument("--note", default="", help="anything the judge needs that the picture cannot say (e.g. the figure's size)")
    ap.add_argument("--screen", action="store_true", help="the picture is one whole play screen: ask for the list of things that do not make sense")
    ap.add_argument("--meant", action="append", default=[], metavar="TEXT", help="with --screen: a thing the makers meant, not to be reported (a bridge broken on purpose); repeat")
    ap.add_argument("--model", default="sonnet", choices=["haiku", "sonnet", "opus"])
    ap.add_argument("--print-prompt", action="store_true", help="print the request and stop, to judge with your own eyes")
    a = ap.parse_args(argv)
    if not a.image:
        ap.error("give at least one --image PATH")
    if a.screen and len(a.image) != 1:
        ap.error("--screen takes one --image, the whole screen")
    if a.meant and not a.screen:
        ap.error("--meant goes with --screen")
    if not a.role and not a.screen:
        ap.error('give at least one --role "name=role"')
    bad = [r for r in a.role if "=" not in r or not r.split("=", 1)[0].strip() or not r.split("=", 1)[1].strip()]
    if bad:
        ap.error(f'--role wants "name=role", got: {bad[0]}')
    missing = [p for p in a.image if not Path(p).is_file()]
    if missing:
        ap.error(f"no such picture: {missing[0]}")
    roles = [f"{r.split('=', 1)[0].strip()}: {r.split('=', 1)[1].strip()}" for r in a.role]
    if a.screen:
        prompt = build_screen_prompt(a.meant, roles, a.note, read_screen_rules())
        if a.print_prompt:
            print(prompt)
            return 0
        with tempfile.TemporaryDirectory() as folder:
            raw = judge(prompt, [grown(a.image[0], folder)[0]], a.model)
        try:
            things = parse_screen(raw)
        except ValueError as err:
            print(f"player-eye: could not read the judge's answer ({err}):\n{raw}", file=sys.stderr)
            return 4
        print(json.dumps({"things": things, "verdict": screen_verdict_line(things)}, indent=2, ensure_ascii=False))
        return 0
    questions = read_questions()
    prompt = build_prompt(a.image, roles, a.note, questions)
    if a.print_prompt:
        print(prompt)
        return 0
    raw = judge(prompt, a.image, a.model)
    try:
        data = parse_answer(raw, questions)
    except ValueError as err:
        print(f"player-eye: could not read the judge's answer ({err}):\n{raw}", file=sys.stderr)
        return 4
    out = {q: data[q] for q, _, _ in questions}
    out["frown"] = str(data.get("frown") or "").strip()
    out["open"] = [str(x) for x in data.get("open") or []]
    out["verdict"] = verdict_line(data, questions)
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
