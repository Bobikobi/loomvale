"""groundcut.py: the figure mask by FLOOD from the border (townsfolk lane, 19.12.2026, manager's mend).

The old key took every pixel within a colour distance of the plate for ground, so a near-white beard or grey hair on a light grey plate
became see-through. Now ground is only what is JOINED to the picture's border through plate-like pixels (tight on colour: the plate's lightness
tolerance of the key AND a chroma tolerance, so warm hair on a neutral plate is not plate). Everything enclosed by the body stays; an enclosed real
gap (staff and robe, between the legs) opens only when it is plate-flat and larger than a few pixels. The flat ground shadow's one tone is taken
only where it touches the ground. Prints what it opened."""
import os
from collections import deque
import numpy as np


def label(mask):
    """8-connected labelling of a boolean mask: (labels, [{"ids": [k], "area": n}, ...]). Plain numpy + a queue: no scipy or cv2 needed."""
    h, w = mask.shape
    out = [0] * (h * w); flat = mask.ravel().tolist(); found = []; k = 0
    for s in np.flatnonzero(mask.ravel()).tolist():
        if out[s]: continue
        k += 1; out[s] = k; q = deque([s]); n = 0
        while q:
            p = q.popleft(); y, x = divmod(p, w); n += 1
            for ny in (y - 1, y, y + 1):
                if 0 <= ny < h:
                    for nx in (x - 1, x, x + 1):
                        if 0 <= nx < w:
                            t = ny * w + nx
                            if flat[t] and not out[t]: out[t] = k; q.append(t)
        found.append(dict(ids=[k], area=n))
    return np.array(out, np.int32).reshape(h, w), found


def plate(a, bg, light_tol=28.0, chroma_tol=9.0):
    dv = a - bg
    lum = dv.mean(2)
    chroma = np.abs(dv - lum[..., None]).max(2)
    return (np.abs(dv).max(2) <= light_tol) & (chroma <= chroma_tol), lum


def body_mask(rgb, blobs=None, report=None):
    blobs = blobs or label
    a = rgb.astype(int); b = 6
    bg = np.median(np.concatenate([a[:b].reshape(-1, 3), a[-b:].reshape(-1, 3), a[:, :b].reshape(-1, 3), a[:, -b:].reshape(-1, 3)]), axis=0)
    thr = float(os.environ.get("NB3_FG_THR", "28"))
    pl, lum = plate(a, bg, thr, float(os.environ.get("NB3_CHROMA_TOL", "9")))
    lab, found = blobs(pl)
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    ground = np.isin(lab, list(edge))
    opened = kept_small = 0
    min_gap = int(os.environ.get("NB3_GAP_MIN", "12")); flat = float(os.environ.get("NB3_GAP_FLAT", "12"))
    for f in found:
        k = f["ids"][0]
        if k in edge: continue
        m = lab == k if f["area"] >= min_gap else None
        if m is None:
            kept_small += f["area"]; continue
        if float(np.abs(lum[m]).mean()) <= flat:   # a real gap: the plate's flat colour, tight
            ground |= m; opened += f["area"]
        else:
            kept_small += f["area"]
    mx, mn = a.max(2), a.min(2)
    neu = (mx - mn < 14) & (mx > bg.max() - 55) & (mx < bg.max() - 25)
    tone = int(np.bincount(mx[neu]).argmax()) if neu.any() else -99
    band = (mx - mn < 14) & (np.abs(mx - tone) <= 5) & ~ground
    # shadow tone pixels count only where they touch the ground (8-neighbourhood of the ground), so a grey beard inside the body keeps its pixels
    def dil(m):
        q = np.pad(m, 1); o = np.zeros_like(m)
        for dy in (0, 1, 2):
            for dx in (0, 1, 2): o |= q[dy:dy + m.shape[0], dx:dx + m.shape[1]]
        return o
    near_g = dil(ground)
    sh = band & near_g
    while True:
        nx = band & dil(sh)
        if nx.sum() == sh.sum(): break
        sh = nx
    body = ~(ground | sh)
    if report is not None:
        report.update(dict(bg=bg.tolist(), tone=tone, ground_px=int(ground.sum()), gaps_opened_px=opened, enclosed_plate_kept_px=kept_small, shadow_px=int(sh.sum()), body_px=int(body.sum())))
    return body


def fill_enclosed(cell, src, plate):
    """After the reduction: a transparent pixel the body encloses, whose source pixel is paint (not the plate's ground or flat shadow), is body:
    it takes the source pixel's colour. A box-filtered sliver between hair and hood is one such pixel. Returns (cell, pixels set)."""
    import gates
    h = gates.unexplained_holes(cell, src, plate)   # the enclosed paint only; the head is fill_head's
    out = cell.copy()
    out[h, :3] = src[h, :3]; out[h, 3] = 255
    return out, int(h.sum())


def fill_head(cell, src=None, plate=None, paint=True):
    """Fill the dots of ground the head's hair encloses (gates.head_pockets; open ground is never touched): the key eats grey or white hair that is the plate's own colour. A pixel becomes body and takes
    the median colour of its opaque neighbours, layer by layer from the edge, so the hair's own tones go on across it; with the source cell and its plate a pixel whose
    source is paint (an eye white the key took, skin) takes the source's colour instead (`paint=False`: not from behind, where a pocket is hair and has no eyes). The key's matte
    leaves pixels round a taken-out hole, and lone ones in the hair, far brighter than the source (255 against 182): in the head window an opaque pixel more than 30
    lighter than its source goes back to the source's colour. Returns (cell, pixels set)."""
    import gates
    out = cell.copy()
    n = 0
    filled = np.zeros(cell.shape[:2], bool)
    for _ in range(3):   # the window follows the hair's edge, which a fill moves: look again until nothing is left
        pk = gates.head_pockets(out)
        if not pk.any():
            break
        todo = pk.copy()
        filled |= pk
        pt = pk & ~gates.plate_like(src, plate, np.zeros(pk.shape[0], bool)) if src is not None and paint else np.zeros_like(pk)
        if pt.any():
            out[pt, :3] = src[pt, :3]; out[pt, 3] = 255; todo &= ~pt
        before = int((out[..., 3] >= 128).sum())
        for _ in range(8):
            if not todo.any():
                break
            op = out[..., 3] >= 128
            nxt = todo.copy()
            for y, x in zip(*np.nonzero(todo)):
                ys, xs = slice(max(0, y - 1), y + 2), slice(max(0, x - 1), x + 2)
                m = op[ys, xs]
                if m.sum() >= 2:
                    out[y, x, :3] = np.median(out[ys, xs, :3][m], axis=0).astype(np.uint8)
                    out[y, x, 3] = 255
                    nxt[y, x] = False
            # a layer fills from the pixels opaque BEFORE it: the new ones count only on the next round
            todo = nxt
        n += int((out[..., 3] >= 128).sum()) - before + int(pt.sum())
    w_ = gates.head_window(out) if src is not None else None
    if w_ is not None:
        win = np.zeros(out.shape[:2], bool)
        win[w_[0]:w_[1] + 2, w_[2]:w_[3]] = True
        bright = win & (out[..., 3] >= 128) & (out[..., :3].astype(int).mean(2) > src[..., :3].astype(int).mean(2) + 30)
        out[bright, :3] = src[bright, :3]
    return out, n
