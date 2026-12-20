"""The painting's own bark and leaf ramps, read from the plate's oaks and stalls (no drawing, no model: docs/art/REUSE.md step 3).

The kit's oak, log, dead tree and berry bush take their colours from these on a painted land (game/src/painted-bark.ts): each pixel of the kit piece is ranked by its own
lightness and drawn in the plate's colour at the same rank. Written to game/src/painted-bark.json (keyed by scene id): `ramps` (4096 steps each, hex rrggbb: the kit's pieces have a few thousand pixels, so a step is about a pixel of the plate's own ramp) and `plate`, the trunk the painting itself shows for each tree kind on it (mean L*, hue, chroma of the kind's
trunk pixels, over its trees of 300 pixels or more); `kinds` and `pieces` (the place's tree kinds and which kit piece is which) are written by hand and kept as they are.

    python3 docs/art/reuse/painted-bark/ramps.py <built painted land, e.g. game/dist/painted/valley-v1>

Pixels are taken as the page trial did (every third opaque pixel of each piece, in raster order), classed by their CIELAB lightness, chroma and hue.
"""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'painted-woods'))
from woodlib import Plate

STEPS = 4096
# the kit standing stone is drawn in the grey of the two lighter boulders by the well (scene objects #82 and #90); the plate's darker rocks are shaded ones
STONE_OBJECTS = (82, 90)

def lab(rgb):
    c = rgb.astype(np.float64) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    x = (0.4124 * c[:, 0] + 0.3576 * c[:, 1] + 0.1805 * c[:, 2]) / 0.95047
    y = 0.2126 * c[:, 0] + 0.7152 * c[:, 1] + 0.0722 * c[:, 2]
    z = (0.0193 * c[:, 0] + 0.1192 * c[:, 1] + 0.9505 * c[:, 2]) / 1.08883
    f = lambda t: np.where(t > 0.008856, np.cbrt(t), 7.787 * t + 16 / 116)
    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)

def classes(rgb):
    L, a, b = lab(rgb)
    C = np.hypot(a, b); h = (np.degrees(np.arctan2(b, a)) + 360) % 360
    out = np.full(len(L), 'other', dtype='<U5')
    out[C <= 16] = 'stone'
    out[(C > 8) & (h >= 30) & (h < 85)] = 'wood'
    out[(C > 10) & (h >= 85) & (h < 200)] = 'leaf'
    out[(C > 30) & ((h < 40) | (h > 340))] = 'red'
    return L, out

def drawn(plate, base):
    """The pixels of each piece as the game draws it: a leaning piece from the rest frame of its wind sheet (the frame is the piece plus its lean's padding), the others from the objects sheet."""
    sc = plate.sc; wind = {}
    for u in sc['tiles']['units']:
        if not u.get('wind'): continue
        for sh in json.load(open(os.path.join(base, u['wind'])))['sheets']:
            img = np.array(Image.open(os.path.join(base, sh['c'])).convert('RGBA'))
            for i, lean, k, x, y in sh['place']:
                if k == 0:
                    o = sc['objects'][i]; wind[i] = img[y:y + o['h'], x:x + o['w'] + 2 * lean].copy()
    return lambda i: wind[i] if i in wind else plate.piece(i)

def main(base):
    plate = Plate(base); sc = plate.sc; piece = drawn(plate, base)
    ramp = {'leaf': [], 'wood': [], 'stone': []}
    for i, o in enumerate(sc['objects']):
        want = ['leaf', 'wood'] if o['kind'] == 'oak' else ['wood'] if o['kind'] == 'stall' else ['stone'] if o['kind'] == 'rock' and i in STONE_OBJECTS else None
        if not want: continue
        px = piece(i).reshape(-1, 4)[::3]
        px = px[px[:, 3] >= 200]
        if not len(px): continue
        L, k = classes(px[:, :3])
        for name in want:
            # the plate's boulders: the pixels of the stone class (grey, chroma 16 and under: moss and stains stay out), the kit standing stone's source of colour
            m = (k == name) if name != 'stone' else ((k != 'leaf') & (k != 'red'))  # a boulder's whole drawing but its moss: the lit tan-grey is class 'wood' or 'other' by chroma
            ramp[name] += [(float(l), tuple(int(v) for v in c)) for l, c in zip(L[m], px[m, :3])]
    out = {}
    for name, v in ramp.items():
        v.sort(key=lambda t: t[0])
        out[name] = ''.join('%02x%02x%02x' % v[min(len(v) - 1, int((j + 0.5) / STEPS * len(v)))][1] for j in range(STEPS))
        print(name, len(v), 'pixels ->', STEPS, 'steps (hex rrggbb each)')
    out_plate = {}
    for kind in ('oak', 'snag', 'pine'):
        rows = []
        for i, o in enumerate(sc['objects']):
            if o['kind'] != kind: continue
            p = piece(i); H, W = p.shape[:2]
            px = p.reshape(-1, 4); op = px[:, 3] >= 200
            if op.sum() < 300: continue
            L, k = classes(px[:, :3]); lab3 = lab(px[:, :3])
            Y = (np.arange(H * W) // W) / H
            # a trunk: the wood-coloured pixels and the dark ones low down; a pine's bark is no wood colour, so its lower part that is not leaf
            m = op & ((k == 'wood') | ((L < 14) & (Y > 0.68) & (k != 'leaf'))) if kind != 'pine' else op & (Y > 0.6) & (k != 'leaf') & (k != 'red')
            if m.sum() < 30: continue
            rows.append((m.sum(), L[m].mean(), lab3[1][m].mean(), lab3[2][m].mean()))
        r = np.array(rows)
        out_plate[kind] = {'L': round(float(r[:, 1].mean()), 1), 'hue': round(float(np.degrees(np.arctan2(r[:, 3].mean(), r[:, 2].mean())) % 360), 1), 'C': round(float(np.hypot(r[:, 2].mean(), r[:, 3].mean())), 1), 'trees': len(rows)}
        print('plate', kind, out_plate[kind])
    dest = os.path.join(os.path.dirname(__file__), '..', '..', '..', '..', 'game', 'src', 'painted-bark.json')
    data = json.load(open(dest)) if os.path.exists(dest) else {}
    data[sc['id']] = {**data.get(sc['id'], {}), 'ramps': out, 'plate': out_plate}
    if os.environ.get('STONE_ONLY') and sc['id'] in json.load(open(dest)):  # add the stone ramp and leave every other number as it was
        data[sc['id']] = {**json.load(open(dest))[sc['id']], 'ramps': {**json.load(open(dest))[sc['id']]['ramps'], 'stone': out['stone']}}
    json.dump(data, open(dest, 'w'), separators=(',', ':'))
    print('wrote', os.path.normpath(dest), os.path.getsize(dest), 'bytes')

if __name__ == '__main__':
    main(sys.argv[1])
