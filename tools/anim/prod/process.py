#!/usr/bin/env python3
"""Frames -> a delivered clip: snapped to the race's kept palette, re-snapped to the kept ground row, gated.

  process.py --kept KEPT --out OUT --race skeleton --view left --motion strike --route p SRC... [options]

SRC are 128 x 128 PNGs in play order (files, or folders holding f*.png). Writes OUT/<race>/<motion>-<view>[-<variant>]/f00.png..
and clip.json (the gate numbers and the facts passed in). The eye read (gate d) and the verdict are added with `verdict.py`."""
import argparse, glob, json, math, os, sys
from pathlib import Path
from PIL import Image
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gates


def expand(srcs):
    files = []
    for s in srcs:
        p = Path(s)
        files += sorted(glob.glob(str(p / "f[0-9]*.png")) or glob.glob(str(p / "*.png")), key=gates.frame_order) if p.is_dir() else [str(p)]
    return files


def key_range(kept, race, motion):
    hs = [gates.height(gates.load(f)) for f in sorted(glob.glob(str(Path(kept) / race / motion / "f[0-9]*.png")))]
    return (min(hs) - 0, max(hs)) if hs else None


def preview(frames, path, ms, tile=None, zoom=3):
    n = frames[0].shape[0] * zoom
    if tile:
        t = np.array(Image.open(tile).convert("RGBA"))
        bg = Image.fromarray(gates.scale(t, n // t.shape[0]))
    else:
        bg = Image.new("RGBA", (n, n), (70, 96, 58, 255))
    out = []
    for a in frames:
        g = bg.copy()
        g.alpha_composite(Image.fromarray(gates.scale(a, zoom)))
        out.append(g.convert("RGB"))
    out[0].save(path, save_all=True, append_images=out[1:], loop=0, duration=ms, disposal=1)


def ints(s):
    return [int(x) for x in s.split(",") if x != ""]


def load_standard():
    """The clip gates' standard (public #1066): process.py runs only with it loaded. One clear line when it is missing."""
    path = Path(os.environ.get("VERDICT_STANDARDS_DIR") or Path(__file__).resolve().parents[2] / "standards") / "clip-gates.json"
    repair = "run pnpm standards:recompute --tool clip-gates"
    try:
        std = json.loads(path.read_text())
    except FileNotFoundError:
        sys.exit(f"standard missing: tools/standards/clip-gates.json - {repair} before clips are processed")
    except (OSError, ValueError):
        sys.exit(f"standard unreadable: tools/standards/clip-gates.json - {repair}")
    if (not isinstance(std, dict) or std.get("tool") != "clip-gates"
            or type(std.get("threshold")) not in (int, float) or not math.isfinite(std["threshold"])
            or not isinstance(std.get("liked"), list) or not isinstance(std.get("must_fail"), list)):
        sys.exit(f"standard malformed: tools/standards/clip-gates.json has invalid tool, threshold or example sets - {repair}")
    return std


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("src", nargs="+")
    ap.add_argument("--kept", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--race", required=True); ap.add_argument("--view", default="left"); ap.add_argument("--motion", required=True)
    ap.add_argument("--size", type=int, default=gates.SIZE, choices=gates.SIZES, help="frame size: 128, or 192 for a clip with room above the head (the kept stance is stood on it bottom-centred)"); ap.add_argument("--keyrange", default="", help="LO,HI: the standing height the take is gated against when the figure carries something taller than the stance (a stone over the head); else --keys or the stance"); ap.add_argument("--route", default="p"); ap.add_argument("--variant", default="")
    ap.add_argument("--ms", type=int, default=120); ap.add_argument("--air", default=""); ap.add_argument("--bend", default=""); ap.add_argument("--effect", default="", help="frames that carry a drawn effect (a hit flash): left out of gate c, written to the manifest")
    ap.add_argument("--drop", default="", help="indexes (of the listed sources) to leave out"); ap.add_argument("--loop", action="store_true"); ap.add_argument("--ends-low", action="store_true", help="a fall (die): gate (c) holds the last frame lowest, low and on the sole line instead of holding the ends to the stance"); ap.add_argument("--loop-from", type=int, default=0, help="first frame of the looping part (guard: the hold)")
    ap.add_argument("--pingpong", type=int, default=-1, help="hold build: from this frame on, play forward then back (frames N..last, then last-1..N+1), so the hold loops; sets --loop-from"); ap.add_argument("--anchor-x", action="store_true", help="pin the feet band midpoint to frame 0 by whole pixels (kept key frames translate the whole figure)"); ap.add_argument("--no-resnap", action="store_true"); ap.add_argument("--keys", default="", help="kept motion folder (e.g. chop-left) whose height range replaces the stance height in gate c")
    ap.add_argument("--gait", choices=("walk", "run", "sneak", "slow_walk"), default=None, help="gate (g): hold the side-view clip to the game's pace for this gait (footspeed.py)"); ap.add_argument("--fit", type=float, default=None, help="the clip's fit_permille / 1000 for gate (g); default 0.719")
    ap.add_argument("--src-cells", dest="src_cells", default="", help="gate (h) holes: a folder of the SOURCE cells (the picture's own pixels, aligned to the frames, f*.png, with plate.json = {\"plate\": [r, g, b]}); the keyed frames may not be see-through where the source has paint")
    ap.add_argument("--head-check", action="store_true", help="gate (h) also counts any dot of ground the hair encloses in the head (the key eats hair that is the plate's own colour): for a standing, idle, walking figure, where the head is the top and nothing is lifted or carried by it")
    ap.add_argument("--meta", default="{}", help="json: job ids, seeds, generations, effects, notes"); ap.add_argument("--tile", default="")
    ap.add_argument("--crouch", default="", help="a move that never stands (a sneak): the packed sheet of the same move in another view; gate (c) reads the height against that crouch, not the stance")
    ap.add_argument("--own-ramps", action="store_true", help="a figure packed on ramps of its own: gate (i) here compares hair of other colours and is wrong, so it is left to headsize.py after the pack")
    a = ap.parse_args(argv)
    std = load_standard()
    ref = gates.Reference(a.kept, a.race, a.view, a.size)
    files = expand(a.src); drop = set(ints(a.drop))
    files = [f for i, f in enumerate(files) if i not in drop]
    frames = [gates.load(f) for f in files]
    sfiles = None
    if a.head_check and not a.src_cells:
        sys.exit("--head-check needs --src-cells: gate (h) reads n/a without the source cells")
    if a.src_cells:
        sfiles = [f for i, f in enumerate(expand([a.src_cells])) if i not in drop]
        assert len(sfiles) == len(frames), f"--src-cells holds {len(sfiles)} cells for {len(frames)} frames"
    if a.pingpong >= 0:
        if sfiles:
            sfiles = sfiles + sfiles[-2:a.pingpong:-1]
        frames = frames + frames[-2:a.pingpong:-1]
        a.loop, a.loop_from = True, a.pingpong
    kr = key_range(a.kept, a.race, a.keys) if a.keys else (tuple(ints(a.keyrange)) if a.keyrange else None)
    src = None
    if sfiles:
        src = ([gates.load(f) for f in sfiles], json.loads((Path(a.src_cells) / "plate.json").read_text())["plate"])
    fr, m = gates.run(frames, ref, air=ints(a.air), bend=ints(a.bend), effect=ints(a.effect), loop=a.loop, loop_from=a.loop_from, no_resnap=a.no_resnap, anchor_x=a.anchor_x, key_range=kr, gait=a.gait, fit=a.fit, ends_low=a.ends_low, src=src, head_check=a.head_check)
    if a.crouch:
        import headsize
        mine, theirs, m["gate_c"] = gates.crouch_height(fr, headsize.cells(a.crouch))
        m["c_against"] = f"the crouch {Path(a.crouch).name}, not the stance: {mine:g} against {theirs:g}"
    if a.own_ramps:
        m["gate_i"] = "after the pack: headsize.py"
    name = f"{a.motion}-{a.view}" + (f"-{a.variant}" if a.variant else "")
    d = Path(a.out) / a.race / name
    d.mkdir(parents=True, exist_ok=True)
    for old in d.glob("f*.png"):
        old.unlink()
    for i, x in enumerate(fr):
        Image.fromarray(x).save(d / gates.frame_name(i, len(fr)))
    m.update({"race": a.race, "motion": a.motion, "view": a.view, "route": a.route.upper(), "variant": a.variant, "ms": a.ms, "loops": a.loop,
              "key_height_range": kr, "pingpong_from": a.pingpong, "sources": files, "meta": json.loads(a.meta)})
    old = d / "clip.json"
    if old.exists():
        prev = json.loads(old.read_text())
        for k in ("eye", "verdict", "tries"):
            if k in prev:
                m[k] = prev[k]
    old.write_text(json.dumps(m, indent=1))
    preview(fr, d / "preview.gif", a.ms, a.tile or None)
    brief = {k: m[k] for k in ("frames", "a_raw_spread", "a_spread_after", "a_bob_px", "gate_a", "b_identity_max", "gate_b", "c_heights", "c_upright_dev_max", "c_lowest_height", "c_against", "gate_c", "e_close", "e_step_max", "gate_e", "gate_g", "h_holes_max", "gate_h", "i_head_median", "gate_i", "f_flags") if k in m}
    print(name, json.dumps(brief), f"standard clip-gates: {len(std['liked'])} liked, {len(std['must_fail'])} must-fail, threshold {std['threshold']}")
    return m


if __name__ == "__main__":
    main()
