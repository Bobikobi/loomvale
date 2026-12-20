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
import argparse, glob, itertools, json, os, re, sys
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


PARTS = {'clear': 0, 'top': 1, 'shorts': 2, 'hair': 3, 'skin': 4, 'ink': 5, 'other': 6}


def split_cloth(cl, cl_body=None):
    """The top among the cloth pixels: the upper of two blobs; when the top and the shorts touch in one blob, the cloth cut at the row two-means of its rows finds (the mask's own fallback, the colouring still asks for two blobs)."""
    if not cl.any(): return np.zeros_like(cl)                                  # no cloth in view (hidden by arms or hair): no top
    bl, lab = blobs(cl); bl = [b for b in bl if b[2] >= 0.12 * cl.sum()]
    if len(bl) >= 2: return lab == bl[0][1]
    ys = np.nonzero(cl)[0].astype(float)
    if cl_body is not None and (ys.max() - ys.min() + 1) < 0.25 * (cl_body[1] - cl_body[0] + 1):   # one garment shows, the other is hidden: by place, as split_cloth_gap does
        return cl if (ys.mean() - cl_body[0]) / (cl_body[1] - cl_body[0] + 1) < 0.40 else np.zeros_like(cl)
    c = np.array([ys.min(), ys.max()])
    for _ in range(20): c = np.array([ys[abs(ys - c[0]) <= abs(ys - c[1])].mean(), ys[abs(ys - c[0]) > abs(ys - c[1])].mean()])
    cut = c.mean(); top = np.zeros_like(cl); top[:int(cut) + 1] = cl[:int(cut) + 1]; return top


def split_cloth_gap(cl, cl_body=None):
    """The top among the cloth pixels of one cell, by the rows' profile: the cut is the deepest valley of the cloth's pixel count a row (the midriff), a row whose count is under 40% of the
    larger peak on each side and both peaks at least 6 px; the top is what lies above. With no valley one garment shows (the other hidden by the hair or the arms) and it is the top when its
    centre sits above 40% of the body's height (`cl_body` = first and last row of the figure), else the shorts; with neither, the cloth is cut as `split_cloth` does."""
    cnt = cl.sum(1).astype(float); rows = np.nonzero(cnt)[0]
    if len(rows) < 2: return split_cloth(cl, cl_body)
    best = None
    for v in range(rows[0] + 1, rows[-1]):
        a, b = cnt[:v].max(), cnt[v + 1:].max()
        if min(a, b) >= 6 and cnt[v] <= 0.4 * min(a, b) and (best is None or cnt[v] / min(a, b) < best[0]): best = (cnt[v] / min(a, b), v)
    if best is not None:
        up = np.zeros_like(cl); up[:best[1] + 1] = cl[:best[1] + 1]; return up
    if cl_body is not None:
        return cl if (rows.mean() - cl_body[0]) / (cl_body[1] - cl_body[0] + 1) < 0.40 else np.zeros_like(cl)
    return split_cloth(cl, cl_body)


def part_mask(raw, hair_refs, skin_refs, top_refs='', shorts_refs='', ink_l=22.0, other_d=40.0):
    """The part mask of one raw cell (the owner 19.12: the top's colour is free and a player may choose it later, so every finished sheet keeps its mask): a uint8 image, one index a pixel,
    0 clear, 1 top, 2 shorts, 3 hair, 4 skin, 5 ink (the dark outline), 6 other (eyes, a ribbon).
    With reference colours for every part (`--top-refs`, `--shorts-refs`, `--hair-refs`, `--skin-refs`: colours read off the race's approved drawing) each opaque pixel takes the part of its nearest reference in Lab,
    not by row (a long hair falls below the head); a pixel over `other_d` from every reference is `other`, a very dark one (L under `ink_l`) is ink. Without top and shorts references (the woman: her raw top and shorts
    are one grey-olive) the top is the upper of the two cloth blobs and the shorts the other cloth."""
    m = raw[..., 3] >= 128; out = np.zeros(raw.shape[:2], np.uint8); out[m] = PARTS['other']
    ref = lambda t: [np.array([int(x) for x in r.split(',')], np.uint8) for r in t.split(';') if r]
    by_ref = bool(top_refs and shorts_refs)
    groups = [('top', ref(top_refs)), ('shorts', ref(shorts_refs)), ('hair', ref(hair_refs)), ('skin', ref(skin_refs))]
    if not by_ref:
        cl = cloth_mask(raw) & m; ys_b = np.nonzero(m.any(1))[0]; top = split_cloth(cl, (ys_b.min(), ys_b.max())); out[cl & ~top] = PARTS['shorts']; out[top] = PARTS['top']; free = m & ~cl; groups = groups[2:]
    else: free = m
    refs = [(n, c) for n, g in groups for c in g]
    if refs and free.any():
        px = PC.lab(raw[..., :3][free]); R = PC.lab(np.array([c for _, c in refs]))
        d = ((px[:, None] - R[None]) ** 2).sum(-1) ** 0.5; j = d.argmin(1)
        cls = np.array([PARTS[refs[k][0]] for k in j], np.uint8); cls[d.min(1) > other_d] = PARTS['other']
        edge = ~(m & np.pad(m, 1)[:-2, 1:-1] & np.pad(m, 1)[2:, 1:-1] & np.pad(m, 1)[1:-1, :-2] & np.pad(m, 1)[1:-1, 2:])[free]   # on the silhouette's edge (a 4-neighbour is clear)
        dark = px[:, 0] < ink_l
        # outline is ink; a dark shade inside the figure is a dark shade of its part (very dark shorts), kept as ink only where it borders skin or hair and is not itself near a garment reference
        cls[dark & (edge | (d.min(1) > 12))] = PARTS['ink']; out[free] = cls
        if by_ref:                                    # cloth is never in the head's rows: a dark hair shade there is hair
            ys = np.nonzero(m.any(1))[0]; head = np.zeros_like(m); head[ys.min():ys.min() + int(0.17 * (ys.max() - ys.min() + 1))] = True
            out[head & ((out == PARTS['top']) | (out == PARTS['shorts']))] = PARTS['hair']
            for part in ('top', 'shorts'):             # a garment is one piece: its stray pixels (a dark strand of hair over it) take their neighbours' part
                bl, lab = blobs(out == PARTS[part], min_px=1)
                if len(bl) > 1:
                    keep = {b[1] for b in bl if b[2] >= 8} or {max(bl, key=lambda b: b[2])[1]}; pad = np.pad(out, 1)   # a blob of 8 px or more is a piece of the garment (top and shorts colours overlap: the olive top can read as shorts)
                    for y, x in zip(*np.nonzero((out == PARTS[part]) & ~np.isin(lab, list(keep)))):
                        nb = [v for v in pad[y:y + 3, x:x + 3].ravel() if v not in (0, PARTS[part], PARTS['ink'])]; out[y, x] = max(set(nb), key=nb.count) if nb else PARTS['other']
        if by_ref:
            cl = (out == PARTS['top']) | (out == PARTS['shorts'])                  # the two garments' colours are close and differ from sheet to sheet: the colour says cloth, the place says which (the top is the upper blob)
            if cl.any(): ys_ = np.nonzero(m.any(1))[0]; up = split_cloth_gap(cl, cl_body=(ys_.min(), ys_.max())); out[cl & up] = PARTS['top']; out[cl & ~up] = PARTS['shorts']
            out = _tidy_mask(out, m, head)
    return out


def _tidy_mask(out, m, head):
    """What the colour reference alone gets wrong, by the neighbours: a dark pixel with all 8 neighbours opaque and 3 or more of them garment or hair is shading, not outline, so it takes the part its neighbours mostly have; an `other`
    pixel below the head rows (eyes only live there) the same; a top or shorts pixel with 4 or more hair neighbours is hair (a strand over the garment). Four passes."""
    P = PARTS
    for _ in range(4):
        pad = np.pad(out, 1); mp = np.pad(m, 1)
        nbs = np.stack([pad[1 + dy:pad.shape[0] - 1 + dy, 1 + dx:pad.shape[1] - 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy, dx) != (0, 0)])
        full = np.stack([mp[1 + dy:mp.shape[0] - 1 + dy, 1 + dx:mp.shape[1] - 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy, dx) != (0, 0)]).all(0)
        new = out.copy()
        for y, x in zip(*np.nonzero(m)):
            v = out[y, x]; nb = nbs[:, y, x]; good = [q for q in nb if q in (P['top'], P['shorts'], P['hair'], P['skin'])]
            if v == P['ink'] and full[y, x]:                       # inside a garment or the hair, a dark shade is shading; between limbs and on the edge it stays outline
                cloth = [q for q in nb if q in (P['top'], P['shorts'], P['hair'])]
                if len(cloth) >= 3: new[y, x] = max(set(cloth), key=cloth.count)
            elif v == P['other'] and not head[y, x] and good: new[y, x] = max(set(good), key=good.count)
            elif v in (P['top'], P['shorts']) and (nb == P['hair']).sum() >= 4: new[y, x] = P['hair']
        out = new
    return out


def save_masks(masks, out_dir):
    """One mask picture a cell (masks/fNN.png, mode L) and the whole sheet's (mask-sheet.png: the cells side by side, as the kit sheet is laid)."""
    os.makedirs(out_dir + '/masks', exist_ok=True)
    for i, m in enumerate(masks): Image.fromarray(m, 'L').save(f'{out_dir}/masks/f{i:02d}.png')
    Image.fromarray(np.concatenate(masks, 1), 'L').save(f'{out_dir}/mask-sheet.png')


def bar_raw(fit=1.0):
    return F.PACE_WALK / F.POSES_PER_S_MAX / (fit * F.GAME_SCALE) + 0.15


def search_shifts(B, reach=3, spread_max=1.8, minimax=False):
    """Whole-pixel shift per pose: planted steps (wrap left out) at least the bar, one direction, spread <= spread_max; then the least head + hip travel
    (`minimax`: the least of the larger of the two, the sum only breaks a tie, so neither the head nor the hip is left to travel while the other is mended)."""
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
            ch, cp = np.ptp([m[2] / m[0] for m in Mn]), np.ptp([m[3] / m[0] for m in Mn])
            c = (max(ch, cp), ch + cp) if minimax else ch + cp
            if best is None or c < best[0]: best = (c, sh, Mn)
    return best


def finish(a):
    fs = sorted(glob.glob(a.cells + '/f*.png')); cs = {int(k): float(v) for k, v in (x.split('=') for x in a.cell_scale.split(',') if x)}   # a cell drawn in another picture has its own head fit
    B = [np.array(scale_cell(Image.open(f).convert('RGBA'), a.scale * cs.get(i, 1.0))) for i, f in enumerate(fs)]
    assert len(B) == 12, "the side jog is 12 poses"
    c, sh, Mn = search_shifts(B, reach=a.reach, minimax=a.minimax)
    th, tp = round(float(np.ptp([m[2] / m[0] for m in Mn])), 3), round(float(np.ptp([m[3] / m[0] for m in Mn])), 3)
    print('shifts', sh, 'head travel/H', th, 'hip travel/H', tp, 'bound', a.travel_max, 'MET' if max(th, tp) <= a.travel_max else 'NOT MET')
    none = a.top_rgb == 'none'; top_rgb = None if none else np.array([int(x) for x in a.top_rgb.split(',')], np.uint8)
    H1 = np.array([int(x) for x in a.hair.split(',')], np.uint8); H2 = np.array([int(x) for x in a.hair_shade.split(',')], np.uint8)
    pal = PC.palette_of(a.palette, a.kit, a.ramps.split(',')); has = np.zeros(len(pal), bool) if none else (pal == top_rgb).all(1)
    if not none and not has.any(): raise SystemExit("the top colour is not in the kit palette")
    palnb = pal[~has]; os.makedirs(a.out, exist_ok=True); masks = []
    for i, img in enumerate(B):
        img = shift(img, sh[i]); masks.append(part_mask(img, a.hair_refs, a.skin_refs, a.top_refs, a.shorts_refs)); k = img.copy() if a.no_kit else PC.kit_frame(img.copy(), palnb)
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
    save_masks(masks, a.out); print('wrote 12 cells and their part masks (masks/, mask-sheet.png) to', a.out)


def ramp_steps(palette_src, rid):
    """The six steps of a core ramp of tools/src/kit/palette.ts, dark to light, as rgb."""
    for r, steps in re.findall(r"\{ id: '(\w+)', for: '\w+', steps: \[([^\]]*)\] \}", open(palette_src).read()):
        if r == rid: return np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in re.findall(r"#[0-9a-fA-F]{6}", steps)], np.uint8)
    raise SystemExit(f'no ramp {rid} in {palette_src}')


def lab_l(rgb):
    """CIE lightness L* (0-100) of sRGB pixels, shape (..., 3) uint8."""
    c = rgb.astype(float) / 255; c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = c @ [0.2126, 0.7152, 0.0722]; f = np.where(y > 216 / 24389, np.cbrt(y), (24389 / 27 * y + 16) / 116); return 116 * f - 16


def recolor_lum(A, O, sel, ramp, part, spec):
    """One part by LIGHTNESS, no stretching: every pixel takes the ramp step (0-5) whose L* is nearest its own (the ramp's lightest and darkest steps cap it); a pixel whose step no neighbour of
    the part shares (8-neighbourhood) takes the median step of its neighbours, so no lone pixel of a shade the drawing does not have. The steps are coarser than the drawing's shading, so nearest
    alone can widen the spread: the part's lightness is pulled toward its median by the smallest k (0, .05, .1 ...) that brings the spread of L*/100 (p90 - p10) down to the drawing's, the median
    kept within 0.04. Prints median and spread raw and mapped."""
    rl = lab_l(ramp); Ls = [lab_l(x[..., :3]) if s_.any() else None for x, s_ in zip(A, sel)]
    allL = np.concatenate([L[s_] for L, s_ in zip(Ls, sel) if L is not None] or [np.zeros(1)]) / 100; M = float(np.median(allL) * 100)
    sp = lambda v: float(np.percentile(v, 90) - np.percentile(v, 10))

    def run(k):
        out_steps, new = [], []
        for L, s_ in zip(Ls, sel):
            if L is None: out_steps.append(None); continue
            step = np.abs((L + (M - L) * k)[..., None] - rl).argmin(-1); step = np.where(s_, step, -1)
            pad = np.pad(step, 1, constant_values=-1); nb = np.stack([pad[1 + dy:pad.shape[0] - 1 + dy, 1 + dx:pad.shape[1] - 1 + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy, dx) != (0, 0)])
            same = (nb == step).sum(0); out = step.copy()
            for y_, x_ in zip(*np.nonzero(s_ & (same == 0) & ((nb >= 0).sum(0) >= 2))):
                out[y_, x_] = int(np.median(nb[:, y_, x_][nb[:, y_, x_] >= 0]))
            out_steps.append(out); new.append(rl[out[s_]])
        return out_steps, np.concatenate(new or [np.zeros(1)]) / 100
    for k in np.arange(0, 0.61, 0.05):
        out_steps, n = run(k)
        if sp(n) <= sp(allL) + 1e-9 or k > 0.59: break
    for o, out, s_ in zip(O, out_steps, sel):
        if out is not None: o[s_, :3] = ramp[out[s_]]
    ok = abs(np.median(allL) - np.median(n)) <= 0.04 and sp(n) <= sp(allL) + 1e-9
    print(f'{part:7s} {spec:6s} k {k:.2f} median L raw {np.median(allL):.3f} kit {np.median(n):.3f} (diff {abs(np.median(allL) - np.median(n)):.3f}) spread raw {sp(allL):.3f} kit {sp(n):.3f}  {"OK" if ok else "OUT OF BAND"}')


def recolor(a):
    """recolor CELLS OUT --masks DIR --map top=moss,shorts=wood,hair=linen,skin=skin [--palette palette.ts]: the colours of every part by its mask, never by nearest colour. A part takes a core ramp (its
    pixels, over all cells, ranked by luminance and spread evenly over steps 1-5, so the shading keeps its order) or one colour (`top=93,97,119`, also how a player's choice of the top will land).
    Ink takes the kit's ink, `other` (the eyes) keeps its own colour. Cells and masks are those `finish` wrote."""
    fs = sorted(glob.glob(a.cells + '/f*.png')); A = [np.array(Image.open(f).convert('RGBA')) for f in fs]
    M = [np.array(Image.open(f'{a.masks}/f{i:02d}.png')) for i in range(len(fs))]; os.makedirs(a.out, exist_ok=True)
    O = [x.copy() for x in A]; lum = lambda c: c[..., :3].astype(float) @ [0.3, 0.59, 0.11]
    for part, spec in (x.split('=') for x in re.split(r',(?=[a-z]+=)', a.map)):
        idx = PARTS[part]; sel = [(m == idx) & (x[..., 3] >= 128) for m, x in zip(M, A)]
        if ',' in spec:
            col = np.array([int(v) for v in spec.split(',')], np.uint8)
            for o, s_ in zip(O, sel): o[s_, :3] = col
            continue
        ramp = ramp_steps(a.palette, spec)
        if a.by == 'lum':
            recolor_lum(A, O, sel, ramp, part, spec); continue
        L = np.concatenate([lum(x)[s_] for x, s_ in zip(A, sel)])
        if not len(L): continue
        srt = np.sort(L)
        for o, x, s_ in zip(O, A, sel):
            q = np.searchsorted(srt, lum(x)[s_], side='right') / len(srt); o[s_, :3] = ramp[1 + np.clip(np.round(q * 4).astype(int), 0, 4)]
    for o, m in zip(O, M): o[(m == PARTS['ink']) & (o[..., 3] >= 128), :3] = PC.INK
    for i, o in enumerate(O): Image.fromarray(o).save(f'{a.out}/f{i:02d}.png')
    print('recoloured', len(O), 'cells by part:', a.map)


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
    p.add_argument('--scale', type=float, required=True); p.add_argument('--hair-share', type=float, default=0.25, help='1.0 leaves the hair alone'); p.add_argument('--cell-scale', default='', help="N=factor,N=factor: a cell's own factor on --scale (a cell redrawn in another picture: its head measured against the others')"); p.add_argument('--reach', type=int, default=3, help='the largest whole-pixel shift tried per pose'); p.add_argument('--minimax', action='store_true', help='place by the larger of the head and hip travel, not their sum'); p.add_argument('--travel-max', type=float, default=0.045, help='the bound on head and hip travel in body heights the placing is reported against (the manager 19.12: under 0.045)'); p.add_argument('--top-refs', default='', help='r,g,b;r,g,b of the top, for the part mask (with --shorts-refs: the mask is told by colour, not by blob)'); p.add_argument('--shorts-refs', default=''); p.add_argument('--hair-refs', default='', help="r,g,b;r,g,b of the hair, for the part mask"); p.add_argument('--skin-refs', default='', help="r,g,b;r,g,b of the skin, for the part mask"); p.add_argument('--no-kit', action='store_true', help='place and scale only, no kit colour step'); p.add_argument('--ramps', default='wood,red,skin', help="the race's kit ramps (elf: wood,moss,skin)")
    p = sub.choices['audit']; p.add_argument('chars'); p.add_argument('glob', nargs='?', default='*.png'); p.add_argument('--idle', required=True)
    p.add_argument('--hair-max', type=int, default=1100, help="a sheet with more hair-colour px than this is another body (the man's skin is the hair's orange): the second yes of 'valley-ready'")
    p.add_argument('--dark', default='42,24,16;61,38,24;90,53,40', help="the shorts' dark ramp, r,g,b;r,g,b;...")
    p = sub.add_parser('recolor'); p.add_argument('cells'); p.add_argument('out'); p.add_argument('--masks', required=True); p.add_argument('--map', required=True); p.add_argument('--palette', required=True); p.add_argument('--by', choices=['lum', 'rank'], default='lum')
    p = sub.add_parser('gate-g'); p.add_argument('frames'); p.add_argument('out', nargs='?')
    a = ap.parse_args()
    sys.exit(gate_g(a) if a.cmd == 'gate-g' else (recolor(a) if a.cmd == 'recolor' else finish(a) if a.cmd == 'finish' else audit(a)) or 0)


if __name__ == '__main__':
    main()
