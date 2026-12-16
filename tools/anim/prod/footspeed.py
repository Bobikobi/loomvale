#!/usr/bin/env python3
"""Gate (g), the foot speed of a walking clip: how far the planted foot travels under the body from one pose to the next. Library plus CLI.
numpy + Pillow only; the one file it reads of its own is the game's params (`PARAMS`).

A walk or run sheet is played distance-locked (game/src/work.ts `poseFrame`): the pose shown is the one for the art pixels walked, so
the cycle must be as long as the strides the game covers. Poses come at most `POSES_PER_S_MAX` (30) a second (two 60 Hz frames a pose),
so a pose must cover at least pace / 30 art px of ground. A drawn clip that bounces in place (PixelLab, 28.11: the walk 4.7 art px a pose,
the run 4.5) holds its feet only up to 4.5 x 30 = 140 px/s; the game's empty-handed walk is 64000 / 364 = 175.8 art px/s, its run 351.6, its sneak 87.9 (read from `content/core/params.json`, see `paces_from_params`).
A walk drawn for the game's pace holds the foot at 175.8 / 30 = 5.9 art px a pose; the 28.11 bounce-in-place clips (4.5-4.7) sit under it.

  foot step      the planted foot's travel along the ground (x) between two poses it is on the ground in both, in raw px
  art step       raw step x fit (`fit_permille`/1000 of the clip's kit row; default 0.719, the human left clips) x GAME_SCALE: the sheet is
                 drawn at the kit's 67 px figure and the painted lands draw the figure at 50 (game/src/contact.ts, the owner 16.12: a person's body is shown at 50/67 of its sheet), so a step on
                 screen is 50/67 of the sheet's; it was the sheet's own from 07.12 to 16.12 (figure 67), and 50/67 too from 29.11 to 07.12 (5.12: the gate counted at the sheet's fit, ~69 px, and passed clips that show 33-43 poses a second)
  poses/s        the poses a second the game would have to show to hold the foot at a pace: pace / art step
  gate (g)       PASS when, at every pace the clip is meant for (walk 5.9, run 11.7 at the figure's art px, the walk by default), (median) the median art step is >= pace / POSES_PER_S_MAX,
                 (step) EVERY art step is >= it, and (spread) the longest step is at most SPREAD_MAX times the shortest. The median alone passed a cycle of
                 alternating short and long steps (5.12, the figure-walk lane): the short steps are poses the engine drops at 30 a second, and the long ones are
                 the planted foot sliding; (stall) at most a third of the steps may be a plant (a foot held on two poses). `why` names the checks that failed.
                 The factor is the adult human's (the figure on the painted lands); a clip of another body gets the same factor until its own is given.

A foot is a blob of the frame's lowest rows (`SOLE_ROWS`): the foot on the ground in that pose (give it frames that stand on one ground row, the
processed set, not a raw job). The same foot is followed to the next pose as the nearest blob within `MAX_STEP` raw px. The median is taken over the steps at least `MIN_STEP` raw px (a foot standing still on
two poses is a plant, not a stride; the plants are counted as `stalled`, and too many of them fail the gate). Front and back views give no usable x travel (the feet travel toward the camera, which the
ground row flattens): the gate is for the side view."""
from __future__ import annotations
import glob
import sys
from pathlib import Path
import numpy as np
from PIL import Image

PARAMS = Path(__file__).resolve().parents[3] / "content" / "core" / "params.json"
TILE_ART_PX = 64                                           # art px a tile: the pace is TILE_ART_PX * 1000 / ms a tile


def paces_from_params(path=PARAMS):
    """(walk, run, sneak, slow_walk) in art px a second from the game's params, the way the kernel takes them (kernel/src/load.ts `gaitStepMs`): the walk is the
    LIGHT step (`load.light_step_ms`, 364 ms: the empty-handed pace pick of 2026-11-29, game/src/config.ts), not `walk_step_ms` (406, the steady load);
    the run takes that step divided by `gait.run_div` (whole division), the sneak times `gait.sneak_mul`."""
    import json
    p = json.loads(Path(path).read_text())["params"]
    walk_ms = p["load"]["light_step_ms"]["value"]
    run_ms = walk_ms // p["gait"]["run_div"]["value"]
    sneak_ms = walk_ms * p["gait"]["sneak_mul"]["value"]
    slow_ms = p["load"]["slow_walk_step_ms"]["value"]
    return tuple(TILE_ART_PX * 1000.0 / ms for ms in (walk_ms, run_ms, sneak_ms, slow_ms))


PACE_WALK, PACE_RUN, PACE_SNEAK, PACE_SLOW_WALK = paces_from_params()
PACES = {"walk": PACE_WALK, "run": PACE_RUN, "sneak": PACE_SNEAK, "slow_walk": PACE_SLOW_WALK}
POSES_PER_S_MAX = 30
FIT = 0.719
FIGURE_ART_H, FIGURE_NATIVE_ART_H = 50, 67     # game/src/contact.ts: the figure's painted height over the height the kit's native sheets draw the adult at (a test reads both)
GAME_SCALE = FIGURE_ART_H / FIGURE_NATIVE_ART_H
SPREAD_MAX = 2.0                               # the longest planted-foot step over the shortest; the composites of 5.12 slid 6 to 20 px a step (3.3), a steady walk drawn by hand 1.1-1.4
SOLE_ROWS, MAX_STEP, MIN_STEP = 3, 40, 1.0
AIR_SHARE_MIN_DEN = 6                           # the frames in the air are at least 1/6 of the clip's, and at least two
AIR_ROWS, LEVEL_ROWS = 3, 1                    # a frame whose lowest row is more than AIR_ROWS above the clip's ground is in the air; a foot follows only to a sole within LEVEL_ROWS of its own row
STALL_MAX_SHARE = 1 / 3                        # the share of a foot's steps shorter than MIN_STEP (a plant held) a cycle may have: one held pose in a walk is a plant, every other pose is a freeze


def blobs(a):
    """The feet of one RGBA frame: [(centre x, bottom row)] of the runs of columns the lowest `SOLE_ROWS` rows hold."""
    m = a[..., 3] > 127
    rows = np.where(m.any(1))[0]
    if rows.size == 0:
        return []
    low = int(rows.max())
    xs = np.where(m[max(0, low - SOLE_ROWS + 1):low + 1].any(0))[0]
    out, s, p = [], xs[0], xs[0]
    for x in xs[1:]:
        if x - p > 2:
            out.append(((s + p) / 2, low))
            s = x
        p = x
    out.append(((s + p) / 2, low))
    return out


def grounded(frames):
    """(the feet of each frame that stands on the clip's ground, whether any frame was in the air). A frame whose lowest row is more than `AIR_ROWS` above the lowest row of the whole clip
    has no foot on the ground (the flight and swing poses of a jog: the lowest thing in it is a foot in the air); it gives no feet."""
    feet = [blobs(f) for f in frames]
    ground = max((b[0][1] for b in feet if b), default=0)
    on = [b if b and b[0][1] >= ground - AIR_ROWS else [] for b in feet]
    air = sum(1 for b, f in zip(on, feet) if not b and f)
    # a flight phase is a real share of the loop (a jog is in the air a fifth to a third of it): one low pose, a bob or a stray pixel is no flight, and the walk is read as before
    return on, air >= 2 and air * AIR_SHARE_MIN_DEN >= len(feet)


def steps(frames):
    """The planted-foot steps of a looping clip, raw px along x, signed (positive = the foot moves right): one per planted foot per pose pair.

    A walk that keeps a foot on the ground in every pose is read as it always was: the nearest blob of the next pose within `MAX_STEP`.

    A clip with a flight phase (a jog, 16.12: the planted sole moved exactly 7 px six times of six, yet the blob of the lowest rows in a flight pose is a foot in the air, and following it
    read 1 to 23 px steps) is judged on the frames with a foot on the ground only (`grounded`): a pair needs both poses on the ground, on the same sole level (within `LEVEL_ROWS`: a stance
    at another height is another stance), and two feet that reach for the same blob (a double support whose rear foot lifts) leave it to the one that travels the way the clip travels;
    the other is the foot that lifted, and takes no step."""
    on, flight = grounded(frames)
    n = len(on)
    if not flight:
        out = []
        for i in range(n):
            for x, _ in on[i]:
                near = [nx - x for nx, _ in on[(i + 1) % n] if abs(nx - x) <= MAX_STEP]
                if near:
                    out.append(min(near, key=abs))
        return out
    pairs = []
    for i in range(n):
        for x, low in on[i]:
            near = [(bi, nx - x) for bi, (nx, nlow) in enumerate(on[(i + 1) % n]) if abs(nx - x) <= MAX_STEP and abs(nlow - low) <= LEVEL_ROWS]
            if near:
                pairs.append((i, *min(near, key=lambda t: abs(t[1]))))
    moving = [d for _, _, d in pairs if abs(d) >= MIN_STEP]
    way = 1 if not moving or float(np.median(moving)) >= 0 else -1
    out = []
    for i in range(n):
        claim = {}
        for pose, bi, d in pairs:
            if pose != i:
                continue
            held = claim.get(bi)
            if held is None or (d * way >= 0) > (held * way >= 0) or ((d * way >= 0) == (held * way >= 0) and abs(d) < abs(held)):
                claim[bi] = d
        out.extend(claim.values())
    return out


def measure(frames, fit=FIT, scale=GAME_SCALE):
    """{poses, raw, art, walk_poses_s, run_poses_s, steps, art_steps, min, max, spread, stalled, total}: the median planted-foot step and the poses a second that hold it
    at each pace. `steps` are raw px, `art_steps` the same at the clip's fit and the game's scale; `min`, `max` (art px) and `spread` (max / min) are over the steps
    of at least MIN_STEP raw px; `stalled` counts the steps under it (a foot held on two poses) of `total`."""
    every = [abs(d) for d in steps(frames)]
    st = [d for d in every if d >= MIN_STEP]
    stalled = len(every) - len(st)
    if not st:
        return {"poses": len(frames), "raw": 0.0, "art": 0.0, "walk_poses_s": None, "run_poses_s": None, "steps": [], "art_steps": [], "min": 0.0, "max": 0.0,
                "spread": None, "stalled": stalled, "total": len(every)}
    raw = float(np.median(st))
    k = fit * scale
    art = raw * k
    art_steps = sorted(float(d * k) for d in st)
    return {"poses": len(frames), "raw": round(raw, 2), "art": round(art, 2), "walk_poses_s": round(PACE_WALK / art, 1),
            "run_poses_s": round(PACE_RUN / art, 1), "steps": sorted(float(round(d, 1)) for d in st), "art_steps": [round(d, 2) for d in art_steps],
            "min": round(art_steps[0], 2), "max": round(art_steps[-1], 2), "spread": round(float(max(st) / min(st)), 2),
            "stalled": stalled, "total": len(every)}


def gate_g(frames, fit=FIT, paces=(PACE_WALK,), scale=GAME_SCALE):
    """'PASS' when the median step, every step and the spread of the steps all hold at every pace named, else 'FAIL'; with the measure, the needs and `why`
    (the failed checks: "median", "step", "spread", "stall"; "no-steps" when no foot was found to follow)."""
    m = measure(frames, fit, scale)
    need = {p: p / POSES_PER_S_MAX for p in paces}
    top = max(need.values())
    short = sum(1 for d in m["art_steps"] if d < top)
    why = []
    if m["art"] <= 0:
        why.append("no-steps")
    else:
        if any(m["art"] < n for n in need.values()):
            why.append("median")
        if any(m["min"] < n for n in need.values()):
            why.append("step")
        if m["spread"] > SPREAD_MAX:
            why.append("spread")
        if m["stalled"] > STALL_MAX_SHARE * m["total"]:
            why.append("stall")
    return ("FAIL" if why else "PASS"), {**m, "air": [i for i, b in enumerate(grounded(frames)[0]) if not b] if grounded(frames)[1] else [], "needs": {str(int(p)): round(n, 1) for p, n in need.items()}, "short": short, "why": why}


def load(folder):
    return [np.array(Image.open(f).convert("RGBA")) for f in sorted(glob.glob(str(Path(folder) / "*.png")))]


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(description="gate (g): the planted foot's travel per pose of a side-view clip")
    ap.add_argument("dirs", nargs="+", help="folders of the clip's frames (p*.png or f*.png, 128 x 128)")
    ap.add_argument("--fit", type=float, default=FIT, help="the clip's fit_permille / 1000")
    ap.add_argument("--run", action="store_true", help="also hold the clip to the run pace (351.6 art px/s, params.json)")
    ap.add_argument("--gait", choices=PACES, default="walk", help="the base pace to check")
    a = ap.parse_args()
    for d in a.dirs:
        paces = (PACES[a.gait], PACE_RUN) if a.run else (PACES[a.gait],)
        verdict, info = gate_g(load(d), a.fit, paces)
        print(d, verdict, info)
