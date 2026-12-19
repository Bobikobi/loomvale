#!/usr/bin/env python3
"""python3 tools/anim/prod/selftest.py - builds synthetic frames and shows each gate reads them right. No pictures, no network, no paths outside a temp folder."""
import json, re, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gates, process, verdict, manifest, jobs, plspec, card

BONE, DARK, SKIN = (226, 190, 140), (40, 24, 28), (170, 120, 90)
GROUND, STAND = 117, 60


def figure(top=GROUND - STAND + 1, feet=GROUND, x0=50, arm=0, colour=BONE, blob=None):
    """A stick figure: head, body, two legs ending on `feet`, optional arm reaching left by `arm` px, optional detached blob."""
    a = np.zeros((128, 128, 4), np.uint8)
    def box(y0, y1, x0_, x1_, c):
        a[y0:y1 + 1, x0_:x1_ + 1, :3] = c; a[y0:y1 + 1, x0_:x1_ + 1, 3] = 255
    box(top, top + 9, x0 + 4, x0 + 13, colour)
    box(top + 10, top + (feet - top) // 2, x0 + 3, x0 + 14, SKIN)
    box(top + (feet - top) // 2 + 1, feet, x0 + 3, x0 + 7, colour)
    box(top + (feet - top) // 2 + 1, feet, x0 + 10, x0 + 14, colour)
    box(top, top, x0 + 4, x0 + 13, DARK)
    if arm:
        box(top + 14, top + 16, x0 + 3 - arm, x0 + 2, colour)
    if blob:
        box(blob[0], blob[0] + 3, blob[1], blob[1] + 3, (255, 255, 255))
    return a


def kept(tmp):
    for race in ("t",):
        for motion in ("idle-left", "chop-left"):
            d = Path(tmp) / race / motion
            d.mkdir(parents=True)
            for i in range(4):
                Image.fromarray(figure(top=GROUND - STAND + 1 + (0 if motion == "idle-left" else -4 * (i % 2)))).save(d / f"f{i}.png")
    return Path(tmp)


def check(name, cond):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        check.bad += 1
check.bad = 0


def pack_one(tmp, size):
    """A take of `size` px frames packed against a synthetic walk: the kit row packclips writes for it."""
    import packclips
    tmp = Path(tmp); kit = tmp / "kit"; (kit / "chars").mkdir(parents=True)
    hexes = ["#%02x%02x%02x" % c for c in (BONE, DARK, SKIN, (27, 26, 46))]
    walk = np.concatenate([figure(), figure()], axis=1)
    Image.fromarray(walk, "RGBA").save(kit / "chars" / "human_left.png")
    (kit / "kit.json").write_text(json.dumps({"kit": {"palette": hexes, "sprites": {"chars/human_left": {"file": "chars/human_left.png", "w": 128, "h": 128, "frames": 2, "density": 4,
        "stride": {"travel_mpx": 1, "anchor": [64, GROUND]}}}}}))
    take = tmp / "set" / "human" / "carry-left"; take.mkdir(parents=True)
    for i in range(4):
        f = gates.embed_stance(figure(arm=4 * (i % 2)), size)
        Image.fromarray(f, "RGBA").save(take / f"f{i:02d}.png")
    (take / "clip.json").write_text(json.dumps({"verdict": "PASS (eye)", "ms": 100, "c_stance_height": STAND}))
    (tmp / "table.md").write_text("| verb | human left |\n|---|---|\n| carry | PASS |\n")
    (tmp / "palette.ts").write_text("")
    argv = sys.argv
    sys.argv = ["packclips.py", "--set", str(tmp / "set"), "--table", str(tmp / "table.md"), "--kit", str(kit), "--palette", str(tmp / "palette.ts"), "--write", "--write-kit"]
    try:
        packclips.main()
    finally:
        sys.argv = argv
    row = json.loads((kit / "kit.json").read_text())["kit"]["sprites"]["chars/human_carry_left"]
    sheet = Image.open(kit / row["file"])
    return row, sheet.size


def main():
    with tempfile.TemporaryDirectory() as tmp:
        k = kept(Path(tmp) / "kept")
        ref = gates.Reference(k, "t", "left")
        check("reference reads the kept ground row and stance height", (ref.ground, ref.stand_h) == (GROUND, STAND))
        clean = [figure(), figure(arm=8), figure(arm=14), figure()]
        fr, m = gates.run(clean, ref)
        check("clean clip: a, b, c pass", (m["gate_a"], m["gate_b"], m["gate_c"]) == ("PASS", "PASS", "PASS"))
        # (h) holes: a see-through pixel inside the body where the source cell has paint fails; where the source is the plate's own ground it passes; no source cut reads n/a
        PL = (182, 181, 177)
        hole = [f.copy() for f in clean]; ys, xs = np.nonzero(hole[0][..., 3]); cy, cx = int(np.median(ys)), int(np.median(xs))
        for f in hole: f[cy, cx, 3] = 0
        painted = [f.copy() for f in clean]
        flat = [f.copy() for f in clean]
        for f in flat: f[cy, cx, :3] = PL
        _, m = gates.run(hole, ref, src=(painted, PL))
        check("h: a 1 px hole where the source has paint fails", (m["gate_h"], m["h_holes_max"]) == ("FAIL", 1))
        _, m = gates.run(hole, ref, src=(flat, PL))
        check("h: the same hole where the source is the plate's colour passes", (m["gate_h"], m["h_holes_max"]) == ("PASS", 0))
        _, m = gates.run(clean, ref)
        check("h: without a source cut the gate reads n/a", m["gate_h"] == "n/a")
        _, m = gates.run([figure(), figure(feet=GROUND - 2, top=GROUND - STAND - 1), figure()], ref)
        check("a: a 2 px lift is re-snapped (spread 0, bob 2)", m["a_raw_spread"] == 2 and m["a_spread_after"] == 0 and m["a_bob_px"] == 2 and m["gate_a"] == "PASS")
        _, m = gates.run([figure(), figure(feet=GROUND - 5, top=GROUND - STAND - 4), figure()], ref)
        check("a: a 5 px bob fails the 3 px bob limit", m["a_bob_px"] == 5 and m["gate_a"] == "FAIL")
        _, m = gates.run([figure(), figure(feet=GROUND - 20, top=GROUND - STAND - 19), figure()], ref, air=[1])
        check("a: an airborne frame is exempt", m["gate_a"] == "PASS" and m["a_shifts"][1] == 0)
        _, m = gates.run([figure(), figure(colour=(255, 0, 255)), figure()], ref)
        check("b: a magenta body fails identity", m["gate_b"] == "FAIL" and m["b_identity_max"] > 18)
        crouch = figure(top=GROUND - STAND + 15)
        _, m = gates.run([figure(), crouch, figure()], ref)
        check("c: an undeclared crouch fails", m["gate_c"] == "FAIL")
        _, m = gates.run([figure(), crouch, figure()], ref, bend=[1])
        check("c: a declared crouch is the motion, lowest height written", m["gate_c"] == "PASS" and m["c_lowest_height"] == STAND - 14)
        _, m = gates.run([crouch, figure(), figure()], ref, bend=[0])
        check("c: the first frame is held to the stance even when declared", m["gate_c"] == "FAIL")
        fall = [figure(), figure(top=GROUND - STAND + 12), figure(top=GROUND - STAND + 30), figure(top=GROUND - STAND + 40)]
        _, m = gates.run(fall, ref)
        check("c: a fall without the flag fails (the ends are held to the stance)", m["gate_c"] == "FAIL")
        _, m = gates.run(fall, ref, ends_low=True)
        check("c: a fall ending lowest, low and on the sole line passes with ends_low", m["gate_c"] == "PASS" and m["c_ends_low"]["why"] == [] and m["c_ends_low"]["last_height"] == STAND - 39)
        _, m = gates.run([figure(), figure(arm=4), figure(arm=8), figure()], ref, ends_low=True)
        check("c: a standing clip fails ends_low (no fall: the last frame is not lower than the stance by more than the bar)", m["gate_c"] == "FAIL" and "no-fall" in m["c_ends_low"]["why"])
        _, m = gates.run([figure(), figure(top=GROUND - STAND + 40), figure(top=GROUND - STAND + 12)], ref, ends_low=True)
        check("c: ends_low fails a clip whose last frame rises again", m["gate_c"] == "FAIL" and "last-not-lowest" in m["c_ends_low"]["why"])
        _, m = gates.run([figure(), figure(top=GROUND - STAND - 8), figure(top=GROUND - STAND + 40)], ref, ends_low=True)
        check("c: ends_low fails a frame standing taller than the stance plus the bar", m["gate_c"] == "FAIL" and "too-tall" in m["c_ends_low"]["why"])
        _, m = gates.run([figure(), figure(arm=8), figure(arm=14), figure(arm=8), figure()], ref, loop=True)
        check("e: a loop that returns passes", m["gate_e"] == "PASS" and m["e_close"] <= m["e_step_max"])
        _, m = gates.run([figure(), figure(arm=3), figure(arm=6), figure(arm=9), figure(arm=30)], ref, loop=True)
        check("e: a jump from the last frame to the first fails", m["gate_e"] == "FAIL")
        _, m = gates.run([figure(), figure(arm=4), figure(arm=8), figure(arm=4)], ref, loop=True, loop_from=1)
        check("e: a hold that loops on its own frames passes (loop_from)", m["gate_e"] == "PASS")
        _, m = gates.run([figure(), figure(arm=4), figure(arm=8), figure(arm=4)], ref, loop=True)
        check("g: a clip with no gait is n/a", m["gate_g"] == "n/a")
        _, m = gates.run([figure(), figure(arm=4), figure(arm=8), figure(arm=4)], ref, loop=True, gait="walk")
        check("g: feet that bounce in place fail the walk gate", m["gate_g"] == "FAIL" and m["g_foot"]["needs"] == {"175": 5.9})
        _, m = gates.run([figure(), figure(blob=(20, 100)), figure()], ref)
        check("f: a detached blob is flagged for the eye", [f["frame"] for f in m["f_flags"]] == [1])
        _, m = gates.run([figure(), figure(blob=(20, 100)), figure()], ref, effect=[1])
        check("f: an effect frame is declared and left out of c", m["effect_frames"] == [1])
        sl = [figure(), figure(x0=59), figure(x0=45), figure()]
        _, m = gates.run(sl, ref)
        check("feet edges read a figure that translated 9 px", m["aid_foot_edges"][1][0] - m["aid_foot_edges"][0][0] == 9)
        _, m = gates.run(sl, ref, anchor_x=True)
        check("anchor_x pins the feet midpoint to frame 0 by whole pixels", len({tuple(e) for e in m["aid_foot_edges"]}) == 1 and m["aid_x_shifts"] == [0, -9, 5, 0])
        sn = gates.snap(figure(colour=(250, 250, 250)), ref.race_palette)
        check("snap: every opaque pixel lands on a kept colour", {tuple(c) for c in sn[..., :3][sn[..., 3] > 0]} <= {tuple(c) for c in ref.race_palette})
        # the CLI end to end, the verdict guard, the manifest
        src = Path(tmp) / "src"; src.mkdir()
        for i, f in enumerate(clean):
            Image.fromarray(f).save(src / f"f{i}.png")
        out = Path(tmp) / "set"
        process.main([str(src), "--kept", str(k), "--out", str(out), "--race", "t", "--motion", "strike", "--route", "p", "--meta", '{"jobs":["J0"],"seeds":[1]}'])
        d = out / "t" / "strike-left"
        check("process writes frames, preview and clip.json", len(list(d.glob("f*.png"))) == 4 and (d / "preview.gif").exists() and (d / "clip.json").exists())
        # a clip of more than 99 frames (process.py wrote f%02d: f100 sorted between f10 and f11 for every consumer that sorts the names)
        def long_clip(n, tag):
            lsrc = Path(tmp) / f"long{n}"; lsrc.mkdir()
            for i in range(n):
                Image.fromarray(clean[0]).save(lsrc / f"f{i}.png")  # unpadded sources: f10 sorts before f2 as text
            lout = Path(tmp) / "setlong"  # not `out`: the manifest checks below count the clips of that folder
            lm = process.main([str(lsrc), "--kept", str(k), "--out", str(lout), "--race", "t", "--motion", tag, "--route", "p"])
            return lout / "t" / f"{tag}-left", lm
        ld, lm = long_clip(120, "walk")
        names = sorted(p.name for p in ld.glob("f*.png"))
        check("a 120 frame clip: every name is f000..f119 and a plain sort reads them in play order", names == [f"f{i:03d}.png" for i in range(120)])
        check("a 120 frame clip: the unpadded sources are read in numeric order (f2 before f10)", [int(re.search(r"\d+", Path(f).stem).group()) for f in lm["sources"]] == list(range(120)))
        import packclips
        check("a 120 frame clip: packclips takes all 120 frames, not the first 100", len(packclips.load_take(ld)[0]) == 120)
        d100, _ = long_clip(100, "hundred")
        check("a 100 frame clip keeps the two digit names of every clip on disk (f00..f99)", sorted(p.name for p in d100.glob("f*.png")) == [f"f{i:02d}.png" for i in range(100)])
        d101, _ = long_clip(101, "hundred-one")
        check("a 101 frame clip is the first to need three digits (f000..f100)", sorted(p.name for p in d101.glob("f*.png")) == [f"f{i:03d}.png" for i in range(101)])
        verdict.main([str(d), "--eye", "yes,yes,yes", "--verdict", "PASS (eye)", "--tries", "1", "--gens", "1"])
        try:
            verdict.main([str(d), "--eye", "yes,no,yes", "--verdict", "PASS (eye)"]); refused = False
        except SystemExit:
            refused = True
        check("verdict refuses PASS (eye) with a no", refused)
        manifest.main([str(out), str(Path(tmp) / "m.json")])
        rows = json.loads((Path(tmp) / "m.json").read_text())["rows"]
        check("manifest has one row with the verdict and gates", len(rows) == 1 and rows[0]["verdict"] == "PASS (eye)" and rows[0]["gates"]["gate_a"] == "PASS")
        led = Path(tmp) / "ledger.jsonl"
        led.write_text("\n".join(json.dumps(r) for r in (
            {"at": "2026-11-14T10:05:00", "before": 90.0, "after": 70.0, "server_spent": 20.0, "own_count": 5, "note": "later run"},
            {"at": "2026-11-14T10:00:00", "before": 100.0, "after": 90.0, "server_spent": 10.0, "own_count": 4, "note": "first run"})) + "\n")
        manifest.main([str(out), str(Path(tmp) / "m2.json"), "--ledger", str(led), "--cap", "50"])
        sp = json.loads((Path(tmp) / "m2.json").read_text())["spend"]
        check("manifest spend is first before minus last after, whatever the file order", sp["generations_spent"] == 30.0 and sp["cap"] == 50 and len(sp["runs_over_8_generations"]) == 2)
        # the moves of a row, the job list, the card's helpers
        check("manifest rows name the weapon family and the kernel's move id", rows[0]["weapon_family"] == "bare" and rows[0]["move"] == "attack")
        check("a felling side swing has no move id yet and is listed", manifest.what_it_is("fell", "side-s703")[1] == "none-yet" and manifest.what_it_is("fell", "")[1] == "fell"
              and manifest.what_it_is("hit", "nf")[1] == "hit" and manifest.what_it_is("quarry", "")[1] == "")
        kd = Path(tmp) / "kd"; kd.mkdir(); Image.fromarray(clean[0]).save(kd / "key.png")
        cells = [{"id": "t-strike", "first": str(kd / "key.png"), "last": str(kd / "key.png"), "frames": 8, "seeds": [1, 2], "action": "x"}]
        jl = jobs.build_jobs(cells, Path(tmp) / "job" / "keys")
        check("jobs.py writes one job per seed, ids with the seed, keys copied beside the job", [j["id"] for j in jl] == ["t-strike_S1", "t-strike_S2"] and Path(jl[0]["first"]).exists()
              and plspec.gens(8) == 2 and sum(plspec.gens(j["frames"]) for j in jl) == 4)
        try:
            jobs.build_jobs([{"id": "bad id", "first": str(kd / "key.png"), "frames": 8, "seeds": [1], "action": "x"}], Path(tmp) / "job2"); bad_id = False
        except SystemExit:
            bad_id = True
        check("jobs.py refuses an id with a space", bad_id)
        tile = Path(tmp) / "tile.png"; Image.fromarray(np.full((64, 64, 4), 90, np.uint8)).save(tile)
        info = card.make_gif(d, "skeleton", 100, tile, Path(tmp) / "c.gif")
        gif = Image.open(Path(tmp) / "c.gif")
        check("card.py writes a moving 384 px GIF with the halo layer behind", gif.size == (384, 384) and gif.n_frames == info["frames"] * info["loops"] and gif.n_frames > 1)
        r128, sz128 = pack_one(Path(tmp) / "p128", 128)
        r192, sz192 = pack_one(Path(tmp) / "p192", 192)
        check("a 192 px take is packed as 192 px frames, 4 side by side", (r192["w"], r192["h"], sz192) == (192, 192, (768, 192)) and (r128["w"], sz128) == (128, (512, 128)))
        check("a 192 px frame keeps the feet on the same anchor as a 128 px frame: the same fit, the anchor 64 rows lower, the figure's column in the middle",
              r192["clip"]["fit_permille"] == r128["clip"]["fit_permille"] and r192["clip"]["anchor"][1] == r128["clip"]["anchor"][1] + 64 and r192["clip"]["anchor"][0] == 96)
        ref192 = gates.Reference(k, "t", "left", 192)
        _, m192 = gates.run([gates.embed_stance(figure(), 192), gates.embed_stance(figure(arm=8), 192), gates.embed_stance(figure(), 192)], ref192)
        check("gates read a 192 px clip against the stance stood on it: the ground row is 64 lower, the stance height is the same", ref192.ground == GROUND + 64 and ref192.stand_h == STAND and m192["gate_a"] == m192["gate_c"] == "PASS")
    import packclips
    ring = np.zeros((40, 40, 4), np.uint8)
    ring[...] = (120, 80, 60, 255)
    ring[10:13, 10:13, 3] = 0      # a 9 px pocket: a speck
    ring[20:32, 15:30, 3] = 0      # a 180 px pocket: the gap between a deer's legs and its belly
    filled = packclips.fill_specks(ring)
    check("a see-through pocket of at most 24 px is filled and a bigger one (a gap between legs) stays open",
          filled[11, 11, 3] == 255 and filled[25, 20, 3] == 0 and int((filled[..., 3] == 0).sum()) == 180)
    import packmoves
    bs = {"retired": ["chars/human_left"], "waiting": ["chars/human_die_left"], "bases": {"human": {"left": "chars/human_hit_left"}}, "clips": {"chars/human_jump_left": "chars/human_hit_left", "chars/human_run_left": "chars/human_left"}}
    bp = lambda race, base: packmoves.base_problem(bs, race, base)
    check("packmoves takes the race's base and a clip drawn from it, and refuses a missing base, a retired sheet, a waiting clip, a clip drawn from a retired sheet and another race's picture",
          bp("human", "chars/human_hit_left") is None and bp("human", "chars/human_jump_left") is None and bp("human", None) is not None and bp("human", "chars/human_left") is not None
          and bp("human", "chars/human_die_left") is not None and bp("human", "chars/human_run_left") is not None and bp("human", "chars/elf_hit_left") is not None)
    print("selftest:", "FAILED %d" % check.bad if check.bad else "all passed")
    return 1 if check.bad else 0


if __name__ == "__main__":
    sys.exit(main())
