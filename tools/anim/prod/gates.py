#!/usr/bin/env python3
"""Gates for one animation clip of a kept figure (anim lane, #716). Library: numpy + Pillow only, no paths of its own.

A clip is a list of 128 x 128 RGBA frames (192 x 192 for a clip that needs room above the head). The kept set is `<kept>/<race>/<motion>-<view>/f0..f3.png`; the reference of a
(race, view) is its `idle-<view>` set: the ground row (lowest opaque row of f0), the stance height, the palettes.

Gates, as the brief of 14.11 words them:
 (a) feet:     lowest-row spread <= 2 px after the whole-pixel re-snap, bob the re-snap adds <= 3 px. Airborne frames exempt.
 (b) identity: mean Lab distance of a frame's colours to the race's kept palette <= 18 (worst frame is the number kept).
 (c) size:     height within 3 px of the kept stance on every upright frame, first and last at least. Frames the eye
               declares a bend, crouch, recoil or reach (`bend`) are the motion; the lowest height is written.
 (e) loop:     mean absolute difference last -> first <= the largest mean absolute difference between neighbours.
 (g) foot speed: a gait clip (`gait`, side view) holds its planted foot: the foot's median step per pose, in art px, is at least
               the game's pace / 30 poses a second (normal 5.9, slow walk 4.1, run 11.7, sneak 2.9: paces from content/core/params.json, the walk is the light step), at the figure's painted size, every step and an even spread. `footspeed.py`; "n/a" for any other clip.
 (i) head:     the head's own colours (on the stance's head, nowhere below it) cover a linear size within 10 % of the stance's, median over the frames; a bend or a lie does not move it.
 (f) aid:      components and area per frame, so a detached swoosh or line, or an area spike, is flagged for the eye.
Gate (d), the eye, is a human reading and lives in the manifest, not here."""
from __future__ import annotations
import glob
import re
from pathlib import Path
import numpy as np
from PIL import Image

SIZE = 128
# A clip that needs room above the head (a stone held over it) is drawn on a 192 px frame: the 128 px frame bottom-centred on it, so the feet keep
# their column and stand 64 rows lower (embed_stance).
SIZES = (128, 192)
FEET_SPREAD_MAX, BOB_MAX, IDENTITY_MAX, HEIGHT_DEV_MAX = 2, 3, 18.0, 3
ENDS_LOW_SLACK = 2   # `ends_low`: how far above the clip's lowest height the last frame may stand, px


def lab(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]])
    x = c @ m.T / np.array([.95047, 1, 1.08883])
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def frame_name(i, n):
    """The file name of frame i of n frames: f00.png up to 100 frames (every clip on disk), one digit wider when the count needs it
    (f000.png for 101 and more), so a plain sorted() of a clip's names reads it in play order: f100 never sorts between f10 and f11."""
    return f"f{i:0{max(2, len(str(n - 1)))}d}.png"


def frame_order(path):
    """A sort key on the frame number in a file name: f2 before f10, f100 after f99, whatever width the names were written at."""
    m = re.search(r"(\d+)\D*$", Path(path).stem)
    return (int(m.group(1)) if m else -1, str(path))


def load(path):
    a = np.array(Image.open(path).convert("RGBA"))
    assert a.shape in [(n, n, 4) for n in SIZES], f"{path}: frames must be {' or '.join(f'{n}x{n}' for n in SIZES)}"
    return a


def embed_stance(a, size):
    """A 128 px kept frame stood on a `size` px canvas, bottom-centred: the frame a larger clip is measured against."""
    if size == a.shape[0]:
        return a
    out = np.zeros((size, size, 4), a.dtype)
    out[size - a.shape[0]:, (size - a.shape[1]) // 2:(size - a.shape[1]) // 2 + a.shape[1]] = a
    return out


def colours(arrays):
    px = [a[..., :3][a[..., 3] > 0] for a in arrays]
    return np.unique(np.concatenate(px), axis=0)


def extent(a):
    m = a[..., 3] > 0
    r = np.where(m.any(1))[0]
    c = np.where(m.any(0))[0]
    return int(r[0]), int(r[-1]), int(c[0]), int(c[-1])


def height(a):
    e = extent(a)
    return e[1] - e[0] + 1


class Reference:
    """What a (race, view) keeps: ground row, stance height, palettes, ink share of the stance."""

    def __init__(self, kept, race, view, size=SIZE):
        base = Path(kept) / race
        stance = sorted(glob.glob(str(base / f"idle-{view}" / "f[0-9]*.png")))
        assert stance, f"no kept stance at {base}/idle-{view}"
        self.stance_frames = [embed_stance(load(p), size) for p in stance]
        self.stance = self.stance_frames[0]
        self.ground = extent(self.stance)[1]
        self.stand_h = height(self.stance)
        self.idle_palette = colours(self.stance_frames)
        allf = [load(p) for p in glob.glob(str(base / "*" / "f[0-9]*.png"))]
        self.race_palette = colours(allf)
        self.stance_area = int((self.stance[..., 3] > 0).sum())
        self.ink = ink_share(self.stance)


def snap(a, palette):
    out = np.zeros_like(a)
    m = a[..., 3] >= 128
    if m.any():
        px, pl = lab(a[..., :3][m]), lab(palette)
        out[..., :3][m] = palette[((px[:, None] - pl[None]) ** 2).sum(-1).argmin(1)]
        out[..., 3][m] = 255
    return out


def identity(a, palette):
    m = a[..., 3] > 0
    if not m.any():
        return None
    px, pl = lab(a[..., :3][m]), lab(palette)
    return round(float(np.sqrt(((px[:, None] - pl[None]) ** 2).sum(-1)).min(1).mean()), 1)


def ink_share(a):
    m = a[..., 3] > 0
    s = np.pad(m, 1)
    edge = m & ~(s[:-2, 1:-1] & s[2:, 1:-1] & s[1:-1, :-2] & s[1:-1, 2:])
    dark = (a[..., :3].astype(int).sum(-1) < 150) & m
    return round(float((dark & edge).sum() / max(1, edge.sum())), 3)


def lowest_x(a):
    m = a[..., 3] > 0
    r = np.where(m.any(1))[0][-1]
    return round(float(np.where(m[r - 1:r + 1].any(0))[0].mean()), 1)


def foot_edges(a, band=14):
    """Left and right x of the opaque pixels in the lowest `band` rows: where the toes and the heel stand. A planted foot keeps its edge until it lifts."""
    m = a[..., 3] > 0
    r = np.where(m.any(1))[0][-1]
    xs = np.where(m[max(0, r - band + 1):r + 1].any(0))[0]
    return [int(xs[0]), int(xs[-1])]


def shift_rows(a, s):
    y = np.roll(a, s, axis=0)
    if s > 0:
        y[:s] = 0
    elif s < 0:
        y[s:] = 0
    return y


def components(a):
    """Areas of the 8-connected opaque components, largest first."""
    m = a[..., 3] > 0
    seen = np.zeros_like(m)
    areas = []
    for y, x in zip(*np.where(m)):
        if seen[y, x]:
            continue
        stack, n = [(y, x)], 0
        seen[y, x] = True
        while stack:
            cy, cx = stack.pop()
            n += 1
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < m.shape[0] and 0 <= nx < m.shape[1] and m[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
        areas.append(n)
    return sorted(areas, reverse=True)


def scale(a, z):
    """Whole-number nearest-neighbour enlargement by repeat. (Pillow 12.1.1 on this machine returns NULL from resize(NEAREST).)"""
    return np.repeat(np.repeat(a, z, axis=0), z, axis=1)


def mad(a, b):
    """Mean absolute difference of two RGBA frames over every pixel and channel."""
    return float(np.abs(a.astype(float) - b.astype(float)).mean())


def enclosed_clear(a, thr=128):
    """Transparent pixels (alpha < thr) the body encloses: not 4-connected to the frame's border through transparent pixels."""
    t = a[..., 3] < thr
    h, w = t.shape
    seen = np.zeros_like(t)
    st = [(y, x) for y in range(h) for x in (0, w - 1) if t[y, x]] + [(y, x) for x in range(w) for y in (0, h - 1) if t[y, x]]
    for p in st:
        seen[p] = True
    while st:
        y, x = st.pop()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and t[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                st.append((ny, nx))
    return t & ~seen


HOLE_LIGHT_MAX, HOLE_SHADOW_MAX, HOLE_CHROMA_MAX = 28, 100, 9


def plate_like(src, plate, shadow_rows=None):
    """True where a source pixel is the sheet's own ground: its flat plate colour (little chroma, lightness within HOLE_LIGHT_MAX of the plate either way), or,
    on the rows `shadow_rows` allows (a boolean per row), its flat cast shadow (neutral, up to HOLE_SHADOW_MAX darker). A cast shadow lies on the ground, so the
    lower half of the figure only: a grey beard, grey hair or a dark pupil higher up is paint. Anything else on a cell is paint."""
    dv = src[..., :3].astype(float) - np.asarray(plate, float)
    lum = dv.mean(2)
    neutral = np.abs(dv - lum[..., None]).max(2) <= HOLE_CHROMA_MAX
    shadow = np.ones(lum.shape[0], bool) if shadow_rows is None else np.asarray(shadow_rows, bool)
    return neutral & (lum <= HOLE_LIGHT_MAX) & ((lum >= -HOLE_LIGHT_MAX) | ((lum >= -HOLE_SHADOW_MAX) & shadow[:, None]))


HEAD_BAND, HEAD_STRIP = 0.16, 0.12


def head_window(frame):
    """The head window (y0, y1, x0, x1) of head_pockets, or None for a frame with no figure."""
    op = frame[..., 3] >= 128
    rows = np.flatnonzero(op.any(1))
    if len(rows) < 8:
        return None
    top, bot = rows[0], rows[-1]
    mid = (top + bot) // 2
    ys, xs = np.nonzero(op[mid:])
    cx = int(np.median(xs))
    hh = bot - top + 1
    w = max(2, int(0.12 * hh))
    srows = np.flatnonzero(op[:, max(0, cx - w):cx + w + 1].any(1))
    if not len(srows):
        return None
    sy = srows[0]
    bh = bot - sy + 1
    y0, y1 = sy, sy + int(HEAD_BAND * bh)
    x0, x1 = max(0, cx - int(HEAD_STRIP * bh)), cx + int(HEAD_STRIP * bh) + 1
    # the head's own width: in each row of the window the leftmost and rightmost opaque pixel within HEAD_STRIP of the centre; their medians are the hair's edges, so
    # a staff close beside the head (a gap of 6 px or less would be closed too) falls outside the window
    ls, rs = [], []
    for y in range(y0, min(y1, op.shape[0])):
        xs_ = np.flatnonzero(op[y, x0:x1])
        if len(xs_):
            ls.append(x0 + xs_[0]); rs.append(x0 + xs_[-1])
    if ls:
        x0, x1 = max(x0, int(np.median(ls)) - 1), min(x1, int(np.median(rs)) + 2)
    return y0, y1, x0, x1


HEAD_SIZE_TOL = 0.10


def head_colours(stance):
    """The colours that are on the head of the stance frame and nowhere below it (the hair's own ramp), as a set of (r, g, b); empty when the head shares all its colours with the body."""
    win = head_window(stance)
    if win is None:
        return set()
    y0, y1, x0, x1 = win
    op = stance[..., 3] >= 128
    head = {tuple(int(c) for c in p[:3]) for p in stance[y0:y1, x0:x1][op[y0:y1, x0:x1]]}
    below = {tuple(int(c) for c in p[:3]) for p in stance[y1:][op[y1:]]}
    return head - below


def head_px(frame, colours):
    """sqrt of the pixels in the head's own colours: a linear size that a turn of the body (lying, crouching) does not change."""
    if not colours:
        return 0.0
    rgb = frame[..., :3].astype(np.int32)
    m = np.zeros(frame.shape[:2], bool)
    for c in colours:
        m |= (rgb == np.array(c)).all(-1)
    return float(np.sqrt((m & (frame[..., 3] >= 128)).sum()))


def head_size(frames, stance):
    """Gate (i) head size: the median over frames of the head's linear size over the stance's, within HEAD_SIZE_TOL. Returns (ratios per frame, median, verdict).
    A whole figure drawn 1.5x too large reads 1.5 here whatever the pose (the 20.12 down-left take: 1.63, lying and crouching cells were taller than her standing)."""
    cols = head_colours(stance)
    ref = head_px(stance, cols)
    if ref == 0.0:
        return [], None, "n/a"
    ratios = [round(head_px(f, cols) / ref, 2) for f in frames]
    return _head_verdict(ratios)


def _head_verdict(ratios):
    med = float(np.median(ratios))
    return ratios, round(med, 2), "PASS" if abs(med - 1.0) <= HEAD_SIZE_TOL else "FAIL"


def head_size_packed(frames, idle, hair):
    """Gate (i) on a PACKED sheet, against the figure's own packed idle of the same view: the pixels in the hair ramp's steps `hair` (r, g, b), the reference being the median idle cell.
    `head_size` finds the hair by the colours the still has nowhere below the head. A figure repacked on ramps of her own shares none of the still's exact colours, so it read six good
    moves of seven as a wrong size (22.12); with one ramp on both sides the same seven read 0.94 to 1.01. The command is headsize.py."""
    ref = float(np.median([head_px(f, hair) for f in idle])) if idle else 0.0
    if ref == 0.0:
        return [], None, "n/a"
    return _head_verdict([round(head_px(f, hair) / ref, 2) for f in frames])



def crouch_height(frames, low):
    """Gate (c) for a move that never stands (a sneak), against the same move in another view: (median height, the reference's, verdict), the bar HEIGHT_DEV_MAX as on the stance."""
    def height(fs):
        rows = [np.nonzero((f[..., 3] > 127).any(1))[0] for f in fs]
        return float(np.median([r[-1] + 1 - r[0] for r in rows]))
    mine, theirs = height(frames), height(low)
    return mine, theirs, "PASS" if abs(mine - theirs) <= HEIGHT_DEV_MAX else "FAIL"


def head_pockets(frame):
    """Transparent pixels the head's hair ENCLOSES (not 4-connected to the frame's border), inside the head window: never ground, whatever the source's colour says
    (the flood key takes grey or white hair, which is the plate's own colour, for ground, and leaves 1-3 px dots and bands in the middle of it; gate (h) called them
    explained because their source is plate-like). Ground open to the outside stays open, however thin the gap: a crown's round corners, the notch at the ear, the
    gap to a staff are never counted or filled (19.12, the manager: the first version closed pockets by a morphological closing and squared Maru's crown).
    The head window: from the first opaque row of the strip round the body's centre (a staff or a raised hand beside it does not set the top) down HEAD_BAND (the hair and
    the upper head, above the neck) of the figure's height, between the hair's own edges."""
    out = np.zeros(frame.shape[:2], bool)
    w_ = head_window(frame)
    if w_ is None:
        return out
    y0, y1, x0, x1 = w_
    out[y0:y1, x0:x1] = enclosed_clear(frame)[y0:y1, x0:x1]
    return out


def unexplained_holes(frame, src, plate, head=False):
    """The transparent pixels the body of `frame` encloses whose source pixel is paint (a boolean mask); the cast shadow is accepted only in the figure's lower half."""
    rows = np.flatnonzero((frame[..., 3] >= 128).any(1))
    shadow = np.zeros(frame.shape[0], bool)
    if len(rows):
        shadow[(rows[0] + rows[-1]) // 2:] = True
    mask = enclosed_clear(frame) & ~plate_like(src, plate, shadow)
    return mask | head_pockets(frame) if head else mask


def holes(frames, srcs, plate, head=False):
    """Gate (h): the keyed cell must not be see-through where the source cell has paint. Per frame: the transparent pixels the body encloses whose
    source pixel is not the plate's own ground or shadow. More than 0 in any frame is a FAIL (a near-white beard or bone lost to a light-ground key)."""
    assert len(frames) == len(srcs), f"{len(srcs)} source cells for {len(frames)} frames"
    return [int(unexplained_holes(f, s, plate, head).sum()) for f, s in zip(frames, srcs)]


def run(frames, ref, *, air=(), bend=(), loop=False, loop_from=0, no_resnap=False, key_range=None, effect=(), anchor_x=False, gait=None, fit=None, ends_low=False, src=None, head_check=False):
    """frames: list of RGBA arrays. Returns (delivered frames, measures dict).

    `ends_low` is for a clip that ends on the ground or low (a death): gate (c) then does not hold the first and last frame to the stance. It asks instead that the last frame is the
    lowest of the clip within `ENDS_LOW_SLACK` px and lower than the stance by more than the bar (a clip that stays up is no fall), that its lowest row is on the sole line, and that no frame
    stands taller than the stance plus the bar."""
    air, effect = set(air), set(effect)
    bend = set(bend) - {0, len(frames) - 1}   # the first and last frame are always held to the stance
    sn = [snap(f, ref.race_palette) for f in frames]
    low = [extent(x)[1] for x in sn]
    shifts = [0 if (i in air or no_resnap) else ref.ground - low[i] for i in range(len(sn))]
    fr = [shift_rows(x, s) for x, s in zip(sn, shifts)]
    xshift = [0] * len(fr)
    if anchor_x:   # the whole figure translates between kept key frames: pin the feet band's midpoint to frame 0's, by whole pixels
        mid = lambda x: sum(foot_edges(x)) / 2
        target = mid(fr[0])
        for i, x in enumerate(fr):
            xshift[i] = 0 if i in air else int(round(target - mid(x)))
        fr = [np.roll(x, d, axis=1) if d else x for x, d in zip(fr, xshift)]
        for i, d in enumerate(xshift):
            if d:   # nothing may wrap or leave the frame
                assert (fr[i][:, :max(d, 0)][..., 3] == 0).all() and (fr[i][:, fr[i].shape[1] + min(d, 0):][..., 3] == 0).all(), f"frame {i}: the x anchor pushed the figure out of the frame"
    ext = [extent(x) for x in fr]
    heights = [e[1] - e[0] + 1 for e in ext]
    grounded = [i for i in range(len(fr)) if i not in air]
    raw_spread = max(low[i] for i in grounded) - min(low[i] for i in grounded) if grounded else 0
    after = [ext[i][1] for i in grounded]
    spread_after = (max(after) - min(after)) if after else 0
    bob = max(abs(s) for s in shifts)
    ids = [identity(f, ref.idle_palette) for f in frames]
    idv = [v for v in ids if v is not None]
    upright = [i for i in range(len(fr)) if i not in air and i not in bend and i not in effect]   # an effect frame is judged by the eye, not by height
    lo, hi = (ref.stand_h, ref.stand_h) if key_range is None else key_range
    dev = [max(0, lo - heights[i], heights[i] - hi) for i in upright]
    ends = [i for i in (0, len(fr) - 1) if i in upright]
    m = {
        "frames": len(fr), "airborne": sorted(air), "bend": sorted(bend), "effect_frames": sorted(effect),
        "a_raw_low_rows": low, "a_raw_spread": raw_spread, "a_shifts": shifts, "a_bob_px": bob,
        "a_spread_after": spread_after,
        "b_identity_per_frame": ids, "b_identity_max": max(idv), "b_identity_mean": round(sum(idv) / len(idv), 1),
        "c_heights": heights, "c_stance_height": ref.stand_h, "c_lowest_height": min(heights), "c_highest_height": max(heights),
        "c_upright_dev_max": max(dev) if dev else 0, "c_ends_dev_max": max([dev[upright.index(i)] for i in ends], default=0),
        "aid_lowest_x": [lowest_x(x) for x in fr], "aid_foot_edges": [foot_edges(x) for x in fr], "aid_x_shifts": xshift, "aid_centre_x": [round((e[2] + e[3]) / 2, 1) for e in ext],
        "aid_ink_share": [ink_share(x) for x in fr], "aid_kept_ink_share": ref.ink,
        "aid_area_ratio": [round(float((x[..., 3] > 0).sum() / ref.stance_area), 2) for x in fr],
    }
    comps = [components(x) for x in fr]
    area = np.array([sum(c) for c in comps], float)
    flags = []
    for i, c in enumerate(comps):
        detached = [s for s in c[1:] if s >= 2]
        nb = [area[j] for j in (i - 1, i + 1) if 0 <= j < len(fr)]
        spike = area[i] > 1.35 * float(np.median(nb)) if nb else False
        if detached or spike:
            flags.append({"frame": i, "detached_areas": detached, "area_spike": bool(spike)})
    m["f_components_per_frame"] = [len(c) for c in comps]
    m["f_flags"] = flags
    m["gate_a"] = "PASS" if spread_after <= FEET_SPREAD_MAX and bob <= BOB_MAX else "FAIL"
    m["gate_b"] = "PASS" if m["b_identity_max"] <= IDENTITY_MAX else "FAIL"
    m["gate_c"] = "PASS" if m["c_upright_dev_max"] <= HEIGHT_DEV_MAX else "FAIL"
    if ends_low:   # a fall: the last frame is the lowest and low, on the sole line, and nothing stands above the stance plus the bar (the first and last frame are not held to the stance)
        last = len(fr) - 1
        why = []
        if heights[last] > min(heights) + ENDS_LOW_SLACK:
            why.append("last-not-lowest")
        if ref.stand_h - heights[last] <= HEIGHT_DEV_MAX:
            why.append("no-fall")
        if ext[last][1] != ref.ground:
            why.append("last-off-sole-line")
        if max(heights) > ref.stand_h + HEIGHT_DEV_MAX:
            why.append("too-tall")
        m["c_ends_low"] = {"last_height": heights[last], "lowest_height": min(heights), "tallest": max(heights), "stance": ref.stand_h, "last_row": ext[last][1], "ground": ref.ground, "why": why}
        m["gate_c"] = "FAIL" if why else "PASS"
    lp = fr[loop_from:]   # a clip whose hold loops (guard) closes its loop on the hold, not on the raise
    steps = [mad(lp[i], lp[i + 1]) for i in range(len(lp) - 1)]
    m["e_loop_from"] = loop_from
    m["e_step_max"] = round(max(steps), 3) if steps else 0.0
    m["e_close"] = round(mad(lp[-1], lp[0]), 3)
    m["gate_e"] = ("PASS" if m["e_close"] <= m["e_step_max"] else "FAIL") if loop else "n/a"
    if src:   # (h) holes: src = (source cells aligned to frames, the plate colour); n/a without a source cut
        per = holes(frames, src[0], src[1], head_check)
        m["h_holes"], m["h_holes_max"] = per, max(per) if per else 0
        m["gate_h"] = "PASS" if m["h_holes_max"] == 0 else "FAIL"
    else:
        m["h_holes_max"], m["gate_h"] = None, "n/a"
    m["i_head_ratios"], m["i_head_median"], m["gate_i"] = head_size(fr, ref.stance)   # (i) the head as large as the stance's, within 10 % (a whole-figure scale error)
    if gait:   # (g) a walking clip's planted foot must travel pace / 30 art px a pose; side view only (footspeed.py)
        import footspeed
        m["gate_g"], m["g_foot"] = footspeed.gate_g(fr, fit or footspeed.FIT, (footspeed.PACES[gait],))
    else:
        m["gate_g"] = "n/a"
    return fr, m
