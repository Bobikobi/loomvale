#!/usr/bin/env python3
"""sidejog.py - the finishing steps of a figure's drawn side jog (or any side move drawn as a few cells on a rig), by code, for any race.

  finish CELLS OUT --kit KITDIR --palette palette.ts --scale S [--top-rgb R,G,B] [--hair R,G,B --hair-shade R,G,B --hair-share 0.25]
      CELLS = f00.png... (128 px cells from process.py, in the rig's 12-pose order). Does, in this order:
      1 head fit: every cell scaled by S about its lowest row (S = idle head outline rows / the cell's head outline rows, measured by eye at 12x with a ruler;
        the whole body goes with it, a running body is lower by the crouch);
      2 place: whole-pixel sideways shift per cell, searched so every planted step is at least gate (g)'s bar, the spread is at most 1.8, and the head and hip
        travel (in body heights) is least; flight poses follow their planted neighbours;
      3 colour by PART, not by nearest colour: the raw drawing has the top and the shorts in one grey-olive, so the kit step (packclips.kit_frame) is run with the
        top's colour left out of the palette, the upper of the cell's two cloth blobs is the top (its lighter 65 % get --top-rgb, the darker keep the kit shade),
        the lower is the shorts; then the hair's shade colour is held to --hair-share of the hair pixels (strands, not a cap), most-surrounded pixels first.
  audit CHARS_DIR [GLOB] --idle NAME --top-rgb ...  : per sheet, per part, the main ramp share beside the idle's (top: px of the top colour a frame; shorts: the
      commonest of the dark ramp in the rows under the top; hair: the two hair colours), FLAG where the top's px a frame is under 40 % of idle's, or the shorts'
      or the hair's main ramp differs, and NOT-HERS where the hair colour covers more than --hair-max px a sheet or no top colour shows (another body: the second yes of "valley-ready"). A proxy: it is read, not obeyed.
  gate-g FRAMES_DIR [OUT.json] : gate (g) on the planted poses only (near foot poses 0-3, far foot 6-9 of the 12-pose rig); footspeed follows the cycle round, so
      the last step of each run (last pose back to the first, the WRAP step, about three strides) is left out here by code.
Python 3, numpy and Pillow only; the rig order and the poses it names planted are the side jog's (docs in this folder's README, "Side jog").
"""
import argparse, glob, itertools, json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import footspeed as F
import packclips as PC

NEAR, FAR = (0, 1, 2, 3), (6, 7, 8, 9)
HIDE_SHARE = 0.35


def blobs(mask, min_px=15):
    """8-connected blobs of a boolean mask: [(centre row, label array index, px)], upper first."""
    h, w = mask.shape; lab = np.zeros((h, w), int); out = []; n = 0
    for y0, x0 in zip(*np.nonzero(mask)):
        if lab[y0, x0]: continue
        n += 1; lab[y0, x0] = n; stack = [(y0, x0)]; px = []
        while stack:
            y, x = stack.pop(); px.append((y, x))
            for ny in range(max(0, y - 1), min(h, y + 2)):
                for nx in range(max(0, x - 1), min(w, x + 2)):
                    if mask[ny, nx] and not lab[ny, nx]: lab[ny, nx] = n; stack.append((ny, nx))
        out.append((float(np.mean([p[0] for p in px])), n, len(px)))
    return [b for b in sorted(out) if b[2] >= min_px], lab


def cloth_mask(a):
    """Opaque, dark and nearly grey: the raw drawing's top and shorts."""
    r, g, b = [a[..., i].astype(int) for i in range(3)]; mx = np.maximum(np.maximum(r, g), b); mn = np.minimum(np.minimum(r, g), b)
    return (a[..., 3] >= 128) & (mx < 135) & (mx - mn < 28)


def top_mask(a):
    """The upper of the two cloth blobs (the top); asserts there are two."""
    cl = cloth_mask(a); bl, lab = blobs(cl)
    bl = [b for b in bl if b[2] >= 0.12 * cl.sum()]
    if len(bl) < 2: raise SystemExit(f"part mask: {len(bl)} cloth blob(s), need the top and the shorts apart")
    return lab == bl[0][1]


def scale_cell(im, s, ground=None):
    """Scaled by s about the cell's own lowest opaque row (or `ground`, a row to stand every cell on), centred on its own x."""
    a = np.array(im); ys, xs = np.nonzero(a[..., 3] > 0); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1); c = im.crop(box)
    ground = box[3] - 1 if ground is None else ground
    c = c.convert('RGBa').resize((max(1, round(c.width * s)), max(1, round(c.height * s))), Image.LANCZOS).convert('RGBA')
    cx = (box[0] + box[2]) / 2; o = Image.new('RGBA', im.size, (0, 0, 0, 0)); o.alpha_composite(c, (max(0, int(round(cx - c.width / 2))), max(0, ground + 1 - c.height))); return o


def meas(a):
    m = a[..., 3] >= 128; ys, xs = np.where(m); top, bot = ys.min(), ys.max(); H = bot - top + 1
    lx = np.where(m[bot - 1:bot + 1].any(0))[0]
    return H, float(lx.mean()), float(np.where(m[top:top + max(3, H // 10)].any(0))[0].mean()), float(np.where(m[top + int(.50 * H):top + int(.58 * H)].any(0))[0].mean())


def shift(a, s):
    """The cell moved s px sideways, what leaves the frame is cut, not wrapped."""
    o = np.zeros_like(a)
    if s > 0: o[:, s:] = a[:, :-s]
    elif s < 0: o[:, :s] = a[:, -s:]
    else: o[:] = a
    return o


def bar_raw(fit=1.0):
    return F.PACE_WALK / F.POSES_PER_S_MAX / (fit * F.GAME_SCALE) + 0.15


def search_shifts(B, reach=3, spread_max=1.8):
    """Whole-pixel shift per pose: planted steps (wrap left out) at least the bar, one direction, spread <= spread_max; then the least head + hip travel."""
    bar = bar_raw()
    def group(idx):
        ok = []
        for sh in itertools.product(range(-reach, reach + 1), repeat=4):
            st = F.steps([shift(B[i], s) for i, s in zip(idx, sh)])[:-1]
            if len(st) != 3: continue
            ab = [abs(x) for x in st]
            if min(ab) >= bar and max(ab) / min(ab) <= spread_max and (all(x > 0 for x in st) or all(x < 0 for x in st)): ok.append(sh)
        return ok
    cache = {}
    def MC(i, d):
        if (i, d) not in cache: cache[(i, d)] = meas(shift(B[i], d))
        return cache[(i, d)]
    g1, g2 = group(NEAR), group(FAR)
    if not g1 or not g2: raise SystemExit("no whole-pixel placement keeps gate (g)'s bar at this scale: scale less")
    best = None
    for a in g1:
        for b in g2:
            sh = [0] * 12; sh[0:4] = a; sh[6:10] = b
            sh[4] = sh[5] = int(round(0.5 * (sh[3] + sh[6]))); sh[10] = sh[11] = int(round(0.5 * (sh[9] + sh[0])))
            Mn = [MC(i, sh[i]) for i in range(12)]
            c = np.ptp([m[2] / m[0] for m in Mn]) + np.ptp([m[3] / m[0] for m in Mn])
            if best is None or c < best[0]: best = (c, sh, Mn)
    return best


def finish(a):
    fs = sorted(glob.glob(a.cells + '/f*.png')); B = [np.array(scale_cell(Image.open(f).convert('RGBA'), a.scale)) for f in fs]
    assert len(B) == 12, "the side jog is 12 poses"
    c, sh, Mn = search_shifts(B)
    print('shifts', sh, 'head travel/H', round(np.ptp([m[2] / m[0] for m in Mn]), 3), 'hip travel/H', round(np.ptp([m[3] / m[0] for m in Mn]), 3))
    none = a.top_rgb == 'none'; top_rgb = None if none else np.array([int(x) for x in a.top_rgb.split(',')], np.uint8)
    H1 = np.array([int(x) for x in a.hair.split(',')], np.uint8); H2 = np.array([int(x) for x in a.hair_shade.split(',')], np.uint8)
    pal = PC.palette_of(a.palette, a.kit, a.ramps.split(',')); has = np.zeros(len(pal), bool) if none else (pal == top_rgb).all(1)
    if not none and not has.any(): raise SystemExit("the top colour is not in the kit palette")
    palnb = pal[~has]; os.makedirs(a.out, exist_ok=True)
    for i, img in enumerate(B):
        img = shift(img, sh[i]); k = img.copy() if a.no_kit else PC.kit_frame(img.copy(), palnb)
        if a.no_kit:                                  # the cells keep the colours they were cut with (the kit step of a race comes at its own pack)
            Image.fromarray(k).save(f'{a.out}/f{i:02d}.png'); continue
        if not none:                                  # --top-rgb none: the kit step's own colours stand (a race whose top and shorts are told apart by it)
            top = top_mask(img); lum = img[..., :3].astype(float) @ [0.3, 0.59, 0.11]
            inner = top & (k[..., 3] == 255) & ~(k[..., :3] == np.array(PC.INK, np.uint8)).all(-1)
            if not inner.any(): raise SystemExit(f'cell {i}: the top has no opaque non-ink pixel after the kit step')
            sel = inner & (lum >= np.quantile(lum[inner], HIDE_SHARE)); k[sel, :3] = top_rgb
        ys_ = np.nonzero((k[..., 3] == 255).any(1))[0]; head = np.zeros(k.shape[:2], bool); head[ys_.min():ys_.min() + int(0.3 * (ys_.max() - ys_.min() + 1))] = True   # hair is counted in the head rows only
        o = (k[..., :3] == H1).all(-1) & (k[..., 3] == 255) & head; r = (k[..., :3] == H2).all(-1) & (k[..., 3] == 255) & head
        while r.sum() > a.hair_share * (r.sum() + o.sum()):
            p = np.pad(r, 1); nb = sum(p[1 + dy:p.shape[0] - 1 + dy, 1 + dx:p.shape[1] - 1 + dx].astype(int) for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dy or dx)
            ys, xs = np.nonzero(r); j = max(range(len(ys)), key=lambda q: (nb[ys[q], xs[q]], -ys[q], -xs[q]))
            k[ys[j], xs[j], :3] = H1; r[ys[j], xs[j]] = False; o[ys[j], xs[j]] = True
        Image.fromarray(k).save(f'{a.out}/f{i:02d}.png')
    print('wrote 12 cells to', a.out)


def gate_g(a):
    A = [np.array(Image.open(f).convert('RGBA')) for f in sorted(glob.glob(a.frames + '/f*.png'))]
    bar = F.PACE_WALK / F.POSES_PER_S_MAX; k = F.GAME_SCALE; runs = {}; real = []; signed = []
    for name, idx in (('near 0-3', NEAR), ('far 6-9', FAR)):
        st = F.steps([A[i] for i in idx])
        runs[name] = {'steps_art': [round(abs(x) * k, 2) for x in st[:-1]], 'wrap_step_left_out_raw': abs(st[-1])}; real += [abs(x) for x in st[:-1]]; signed.append(st[:-1])
    art = [x * k for x in real]; why = []
    if min(art) < bar: why.append('step')
    if float(np.median(art)) < bar: why.append('median')
    if min(art) <= 0 or max(art) / min(art) > F.SPREAD_MAX: why.append('spread')
    if any(x < F.MIN_STEP for x in real): why.append('stall')
    if any(not (all(x > 0 for x in r) or all(x < 0 for x in r)) for r in signed): why.append('direction')
    out = {'gate': 'g (planted poses only, wrap step dropped by code)', 'verdict': 'FAIL' if why else 'PASS', 'why': why, 'bar_art_px_per_pose': round(bar, 2),
           'min_art': round(min(art), 2), 'max_art': round(max(art), 2), 'spread': round(max(art) / min(art), 2) if min(art) > 0 else None, 'runs': runs}
    print(json.dumps(out))
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)
    return 0 if not why else 1


def audit(a):
    top = tuple(int(x) for x in a.top_rgb.split(',')); H1 = tuple(int(x) for x in a.hair.split(',')); H2 = tuple(int(x) for x in a.hair_shade.split(','))
    dark = [tuple(int(x) for x in c.split(',')) for c in a.dark.split(';')]
    eq = lambda f, c: (f[..., :3] == c).all(-1) & (f[..., 3] == 255)
    rows = {}
    for p in sorted(set(glob.glob(f'{a.chars}/{a.glob}')) | {f'{a.chars}/{a.idle}.png'}):
        s = np.array(Image.open(p).convert('RGBA'))
        Wd = s.shape[0]; n = s.shape[1] // Wd; tb = []; sh = np.zeros(len(dark), int); hh = np.zeros(2, int)
        for i in range(n):
            f = s[:, i * Wd:(i + 1) * Wd]; b = eq(f, top); tb.append(int(b.sum())); ys = np.nonzero(b.any(1))[0]
            if len(ys):
                for q, c in enumerate(dark): sh[q] += int(eq(f[ys.max() + 3:ys.max() + 14], c).sum())
            hh += [int(eq(f, H1).sum()), int(eq(f, H2).sum())]
        rows[os.path.basename(p)[:-4]] = (float(np.median(tb)), sh, hh, n)
    ref = rows[a.idle]; print(f'{a.idle}: top px/frame {ref[0]:.0f} shorts main {dark[int(np.argmax(ref[1]))]} hair share {ref[2][1] / max(1, ref[2].sum()):.2f}')
    for k, (b, sh, hh, n) in rows.items():
        fl = []
        if b < 0.4 * ref[0]: fl.append('TOP-LOW')
        if sh.sum() > 50 and int(np.argmax(sh)) != int(np.argmax(ref[1])): fl.append('SHORTS-RAMP')
        if hh[0] > a.hair_max or b < 10: fl.append('NOT-HERS')
        if hh.sum() and abs(hh[1] / hh.sum() - ref[2][1] / max(1, ref[2].sum())) > 0.15: fl.append('HAIR-SHARE')
        print(f'{k:28s} n{n:3d} top {b:5.0f} shorts {tuple(int(x) for x in sh)} hair {tuple(int(x) for x in hh)} {" ".join(fl)}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); sub = ap.add_subparsers(dest='cmd', required=True)
    for n in ('finish', 'audit'):
        p = sub.add_parser(n); p.add_argument('--top-rgb', default='93,97,119'); p.add_argument('--hair', default='184,102,31'); p.add_argument('--hair-shade', default='168,48,47')
    p = sub.choices['finish']; p.add_argument('cells'); p.add_argument('out'); p.add_argument('--kit', required=True); p.add_argument('--palette', required=True)
    p.add_argument('--scale', type=float, required=True); p.add_argument('--hair-share', type=float, default=0.25, help='1.0 leaves the hair alone'); p.add_argument('--no-kit', action='store_true', help='place and scale only, no kit colour step'); p.add_argument('--ramps', default='wood,red,skin', help="the race's kit ramps (elf: wood,moss,skin)")
    p = sub.choices['audit']; p.add_argument('chars'); p.add_argument('glob', nargs='?', default='*.png'); p.add_argument('--idle', required=True)
    p.add_argument('--hair-max', type=int, default=1100, help="a sheet with more hair-colour px than this is another body (the man's skin is the hair's orange): the second yes of 'valley-ready'")
    p.add_argument('--dark', default='42,24,16;61,38,24;90,53,40', help="the shorts' dark ramp, r,g,b;r,g,b;...")
    p = sub.add_parser('gate-g'); p.add_argument('frames'); p.add_argument('out', nargs='?')
    a = ap.parse_args()
    sys.exit(gate_g(a) if a.cmd == 'gate-g' else (finish(a) if a.cmd == 'finish' else audit(a)) or 0)


if __name__ == '__main__':
    main()
