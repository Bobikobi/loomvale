"""video_cycle_grid.py TAKE.mp4 OUT.png --frames N --rows R --cols C [--start S --end E | --find] [--cell W H]
Samples N frames at even steps over ONE cycle [S, E) of a Flow take (seconds; E itself is the first pose again, so it is left out),
removes the lit disc and its gold ring under the feet (below the ankle line: only skin, dilated 2 px, is kept), and lays the cells
as a grid on the plain ground colour, one figure per cell, for the grid cutter (nb3cells.py / groundcut.py).
--find picks the cycle: the span (0.6-2.5 s, and moving: its motion is at least 0.8 of the take's upper-quartile motion) whose last pose is most like its first, searched on the silhouette of the figure.
Prints the cycle it used and the frame times as one JSON line. Needs ffmpeg, numpy, Pillow."""
import argparse, json, subprocess, sys
import numpy as np
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument("take"); ap.add_argument("out")
ap.add_argument("--frames", type=int, default=8); ap.add_argument("--rows", type=int, default=2); ap.add_argument("--cols", type=int, default=4)
ap.add_argument("--start", type=float); ap.add_argument("--end", type=float); ap.add_argument("--find", action="store_true"); ap.add_argument("--minspan", type=float, default=0.6)
ap.add_argument("--plate", type=int, nargs=3, default=[182, 181, 176]); ap.add_argument("--cell", type=int, nargs=2, default=[260, 340]); ap.add_argument("--ankle", type=float, default=0.64)
a = ap.parse_args()
FPS = 24
W, H = 640, 360
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", a.take, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
V = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
BG = np.array([32, 38, 39])
def clean(f):
    f = f.astype(int); r, g, b = f[..., 0], f[..., 1], f[..., 2]
    skin = (r > 150) & (r > g + 25) & (g > b) & (b * 100 >= 58 * r)
    hair = (r > 170) & (g > 60) & (g < 140) & (b < 70)
    fig = skin | hair
    ys = np.nonzero(hair.any(1))[0]; top = ys.min() if len(ys) else 0
    sk = np.nonzero(skin.any(1))[0]; bot = sk.max() if len(sk) else H - 1
    line = int(top + a.ankle * (bot - top))
    # below the line keep skin (feet) with a 2 px rim for the outline; the rest is the disc and ring
    seed = np.zeros_like(skin); seed[max(0, line - 4):line + 1] = skin[max(0, line - 4):line + 1]
    conn = seed.copy()
    for _ in range(140):  # grow the legs down through skin pixels only: ring crumbs that do not touch a foot stay out
        n = conn.copy(); n[1:] |= conn[:-1]; n[:-1] |= conn[1:]; n[:, 1:] |= conn[:, :-1]; n[:, :-1] |= conn[:, 1:]; n &= skin
        if (n == conn).all(): break
        conn = n
    keep = conn | (skin & (np.arange(H)[:, None] < line))
    dark = (f.max(2) < 70) & ((r - b) < 15)    # the ink ring of the foot: dark and neutral; the brown disc and the gold ring are not
    for _ in range(2):
        k = keep.copy(); k[1:] |= keep[:-1]; k[:-1] |= keep[1:]; k[:, 1:] |= keep[:, :-1]; k[:, :-1] |= keep[:, 1:]; keep = keep | (k & (dark | skin))
    out = f.copy(); low = np.arange(H)[:, None] >= line
    kill = low & ~keep
    # clothes never reach the ankle line: anything below it that is not skin/outline is disc, ring or cast shadow
    out[kill] = BG
    # the dark video ground becomes the light plain plate the cutter keys: ground = what joins the picture's border within 14 of the video ground
    near = np.abs(out - BG).max(2) <= 14; g = np.zeros_like(near); g[0, :] = near[0, :]; g[-1, :] = near[-1, :]; g[:, 0] = near[:, 0]; g[:, -1] = near[:, -1]
    for _ in range(700):
        n = g.copy(); n[1:] |= g[:-1]; n[:-1] |= g[1:]; n[:, 1:] |= g[:, :-1]; n[:, :-1] |= g[:, 1:]; n &= near
        if (n == g).all(): break
        g = n
    out[g] = a.plate
    return out.astype(np.uint8), (top, bot, line)
def sil(f):
    """the picture of the figure, in grey, 80 x 45: shades and not only the outline, so a left-right swap of the legs (a front view) is not the same pose"""
    f = f.astype(int); g = np.abs(f - BG).max(2) > 60; g[int(H * 0.8):] = False
    return np.array(Image.fromarray((f.mean(2) * g).astype(np.uint8)).resize((80, 45), Image.BILINEAR), float) / 255
if a.find:
    S = [sil(v) for v in V]; best = None
    en = np.array([np.abs(S[k] - S[k + 3]).mean() for k in range(len(S) - 3)]); cs = np.concatenate([[0], np.cumsum(en)]); floor = 0.8 * float(np.percentile(en, 75))
    for p in range(int(a.minspan * FPS), min(int(2.5 * FPS), len(V) - 12)):
        for s in range(0, len(V) - p - 7):
            if (cs[min(s + p, len(en))] - cs[s]) / p < floor: continue
            d = sum(np.abs(S[s + o] - S[s + p + o]).mean() for o in (0, 3, 6) if s + p + o < len(S))  # three looks, so a crossing of the swing is not taken for a whole cycle
            if best is None or d < best[0] - 1e-9: best = (d, s, p)
    d, s, p = best; a.start, a.end = s / FPS, (s + p) / FPS
t = np.linspace(a.start, a.end, a.frames, endpoint=False); idx = np.round(t * FPS).astype(int)
fr = [clean(V[i])[0] for i in idx]
# one fixed window for the whole cycle: centred on the median centroid of the kept figure, standing on the lowest foot
cw, ch = a.cell
cxs = []; ybot = []
for f in fr:
    m = np.abs(f.astype(int) - np.array(a.plate)).max(2) > 60
    ys, xs = np.nonzero(m); cxs.append(np.median(xs)); ybot.append(ys.max())
cx = int(np.median(cxs)); yb = int(max(ybot)) + 8
x0 = max(0, min(W - cw, cx - cw // 2)); y0 = max(0, min(H - ch, yb - ch))
g = Image.new("RGB", (cw * a.cols, ch * a.rows), tuple(a.plate))
for k, f in enumerate(fr):
    g.paste(Image.fromarray(f).crop((x0, y0, x0 + cw, y0 + ch)), ((k % a.cols) * cw, (k // a.cols) * ch))
g.save(a.out)
print(json.dumps(dict(take=a.take, start=round(a.start, 3), end=round(a.end, 3), frames=a.frames, idx=idx.tolist(), window=[x0, y0, cw, ch])))
