#!/usr/bin/env python3
"""The torch in her hand: makes game/src/held-torch.data.json, the registered patch sprites and the flame sprites (public track #1204).

  python3 tools/art/held_torch.py            write the files into the repo
  python3 tools/art/held_torch.py --out DIR  write them under DIR instead (the same paths below it)
  python3 tools/art/held_torch.py --check    write into a temp folder and compare with the repo: exit 1 and one line per difference

Inputs (tools/art/held-torch/): the drawn hand-and-torch patch of each view, the stand frame it was drawn on, its box, the flame anchor and the rows that
shorten the stick (src.json), the flame sheets; and the kit's own sheets (content/kit/core/chars/<race>_<verb>_<view>.png, kit.json for each view's fit).
Nobody draws pixels here: a patch is moved to the stand pose the figure's own sheets show, and a shortened stick is the same patch with rows cut out.

Writes:
  content/kit/core/chars/<race>_torch_<view>.png  the stand with the torch in her hand (box of the stand replaced by the patch, what the box cut loose dropped)
  content/kit/core/props/torch.png                the torch alone (thrown, lying): with its flame as long as the one in the hand is on the screen, whoever holds it
  content/kit/core/props/torch_flame_<h>.png      the flame, 8 frames, a one-pixel ink ring each (10: the torch alone's, for the hand's flame is drawn at the figure's fit); _e is its mask (the flame keeps its own colour by night)
  game/src/held-torch.data.json                   boxes, flame anchors, each frame's offset from the stand, the rubbed-out old hands, `front`
                                                  (the patch's lowest row where her other arm swings before the torch), and `light`:
                                                  where the drawn flame's centre stands from her standing sole, art px (the held light's place, light.ts)
"""
import argparse
import json
import os
import sys
import tempfile
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'tools', 'art', 'held-torch')
CHARS = 'content/kit/core/chars/'
PROPS = 'content/kit/core/props/'
DATA = 'game/src/held-torch.data.json'
INK = (27, 26, 46, 255)
# the flame sprite's foot lies this far under its anchor on the torch's head (held-torch.ts FLAME_SEAT)
FLAME_SEAT = 4
LOOSE = 220
# the frame of the torch alone, px: odd, so its middle is the middle of a head five wide
ALONE = 31
VIEWS = {'human': ['front', 'left', 'back'], 'elf': ['front', 'left', 'back'], 'skeleton': ['front', 'left', 'back']}


def frames(path):
    im = np.array(Image.open(path).convert('RGBA')).astype(np.int32)
    return [im[y:y + 128, x:x + 128] for y in range(0, im.shape[0], 128) for x in range(0, im.shape[1], 128)]


def match(ref, y0, x0, f, ry, rx):
    """The offset of the head `ref` (at y0, x0 in the stand) inside frame f: least colour difference over the pixels either has."""
    best = None
    for dy in ry:
        for dx in rx:
            if y0 + dy < 0 or x0 + dx < 0 or y0 + dy + ref.shape[0] > 128 or x0 + dx + ref.shape[1] > 128:
                continue
            w = f[y0 + dy:y0 + dy + ref.shape[0], x0 + dx:x0 + dx + ref.shape[1]]
            d = np.abs(w - ref)
            d[..., :3] *= (ref[..., 3:4] > 127) | (w[..., 3:4] > 127)
            e = d.sum()
            if best is None or e < best[0]:
                best = (e, dx, dy)
    return int(best[1]), int(best[2])


def islands(a, limit):
    """The pieces of a mask joined to nothing of `limit` pixels or more."""
    h, w = a.shape
    seen = np.zeros((h, w), bool)
    out = np.zeros((h, w), bool)
    for y, x in zip(*np.nonzero(a)):
        if seen[y, x]:
            continue
        q = deque([(y, x)])
        seen[y, x] = True
        comp = []
        while q:
            cy, cx = q.popleft()
            comp.append((cy, cx))
            for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1), (cy + 1, cx + 1), (cy - 1, cx - 1), (cy + 1, cx - 1), (cy - 1, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and a[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        if len(comp) < limit:
            for c in comp:
                out[c] = True
    return out


def inked(c):
    """The kit's ink edge (tools/src/kit/ink.ts, `pnpm kit:ink`): an opaque pixel that touches a transparent one (4 neighbours) or the frame's border is ink."""
    solid = c[:, :, 3] == 255
    pad = np.pad(solid, 1)
    edge = solid & (~pad[:-2, 1:-1] | ~pad[2:, 1:-1] | ~pad[1:-1, :-2] | ~pad[1:-1, 2:])
    out = c.copy()
    out[edge] = INK
    return out


def ringed(c):
    """A one-pixel ink ring laid round the drawn pixels, over none of them."""
    on = c[:, :, 3] > 127
    near = np.zeros_like(on)
    near[1:] |= on[:-1]
    near[:-1] |= on[1:]
    near[:, 1:] |= on[:, :-1]
    near[:, :-1] |= on[:, 1:]
    out = c.copy()
    out[near & ~on] = INK
    return out


def shorten(moved, spec):
    """Cut rows out of the torch's own columns (the band) and close the gap: what lies above the fist moves down by the rows cut over it, what lies below moves up.
    Returns the picture and how many rows were cut above the fist (the flame moves down by as many)."""
    xa, xb = spec['band']
    fist = spec['fist']
    rows = set(spec['rows'])
    band = moved[:, xa:xb + 1].copy()
    above = [y for y in range(0, fist) if y not in rows]
    below = [y for y in range(fist, 128) if y not in rows]
    out = np.zeros_like(band)
    for i, y in enumerate(reversed(above)):
        out[fist - 1 - i] = band[y]
    for i, y in enumerate(below):
        out[fist + i] = band[y]
    res = moved.copy()
    res[:, xa:xb + 1] = out
    return res, sum(1 for y in rows if y < fist)


def fit_of(kit, race, view):
    """The kit's fit of the race's standing sheet in a view (art px per sheet px), kit.json clip.fit_permille."""
    return kit['kit']['sprites'][f'chars/{race}_hit_{view}']['clip']['fit_permille'] / 1000


def build(out_root, cuts=True):
    src = json.load(open(os.path.join(SRC, 'src.json')))
    kit = json.load(open(os.path.join(ROOT, 'content/kit/core/kit.json')))
    for sub in (CHARS, PROPS, os.path.dirname(DATA)):
        os.makedirs(os.path.join(out_root, sub), exist_ok=True)
    data = {'pieces': {}, 'sheets': {}}
    light = {}
    for race, views in VIEWS.items():
        for view in views:
            key = f'{race}_{view}'
            spec = src['pieces'][key]
            full = frames(os.path.join(SRC, spec['full']))[0]
            base = frames(os.path.join(ROOT, CHARS, f'{race}_hit_{view}.png'))[0]
            top = int(np.nonzero(base[:, :, 3] > 127)[0].min())
            hx = np.nonzero(base[top:top + 22, :, 3] > 127)[1]
            ref = base[top:top + 22, hx.min():hx.max() + 1]
            x0 = int(hx.min())
            # the patch was drawn on its own stand frame: move it to the stand pose the figure's sheets show
            rx, ry = match(ref, top, x0, full, range(-10, 11), range(-14, 15))
            patch = Image.open(os.path.join(SRC, spec['patch'])).convert('RGBA')
            moved = Image.new('RGBA', patch.size, (0, 0, 0, 0))
            moved.paste(patch, (-rx, -ry))
            m = np.array(moved)
            b = spec['box']
            fl = spec['flame']
            box = [b[0] - rx, b[1] - ry, b[2] - rx, min(127, b[3] - ry)]
            flame = [fl[0] - rx, fl[1] - ry]
            if cuts and 'cut_rows' in spec:
                m, down = shorten(m, spec['cut_rows'])
                flame[1] += down
            lowest = int(np.nonzero(m[:, flame[0] - 4:flame[0] + 5, 3] > 127)[0].max()) + 1
            data['pieces'][key] = {'box': box, 'cut': lowest, 'flame': flame}
            c = base.copy()
            mi = m.astype(np.int32)
            c[box[1]:box[3] + 1, box[0]:box[2] + 1] = mi[box[1]:box[3] + 1, box[0]:box[2] + 1]
            c[islands(c[:, :, 3] > 127, LOOSE)] = 0
            c = inked(c)
            Image.fromarray(c.astype(np.uint8), 'RGBA').save(os.path.join(out_root, CHARS, f'{race}_torch_{view}.png'))
            # the light stands at the flame's centre: its foot (the seat under the anchor) less half its height; from her standing sole (the lowest row of the stand,
            # the middle of its lowest three rows), across and up, in art px by the view's fit
            ys = np.nonzero(base[:, :, 3] > 127)[0]
            sole = int(ys.max())
            xs = np.concatenate([np.nonzero(base[y, :, 3] > 127)[0] for y in range(sole - 2, sole + 1)])
            sx = (xs.min() + xs.max()) / 2
            k = fit_of(kit, race, view)
            cy = flame[1] + FLAME_SEAT - src['flames'][race] / 2
            light[key] = {'out': round((flame[0] - sx) * k, 1), 'up': round((sole - cy) * k, 1)}
            for verb in ['hit', 'idle', 'jog', 'slow_walk']:
                for suf in ['', '_v2']:
                    name = f'{race}_{verb}_{view}{suf}'
                    p = os.path.join(ROOT, CHARS, f'{name}.png')
                    if suf == '_v2' and verb != 'idle':
                        continue
                    if not os.path.exists(p) or name in src.get('skip', {}):
                        continue
                    if suf == '_v2':
                        data['sheets'][name] = None  # a fidget that turns the body: she holds the stand
                        continue
                    fr = frames(p)
                    if verb == 'hit':
                        fr = fr[:1]
                    offs = []
                    for f in fr:
                        if f[:, :, 3].max() == 0:
                            break
                        offs.append(list(match(ref, top, x0, f, range(-8, 32), range(-16, 17))))
                    data['sheets'][name] = offs
    data['rub'] = src['rub']
    data['front'] = src['front']
    data['light'] = light
    s = json.dumps(data, separators=(',', ':')).replace('},"', '},\n"').replace(']],"', ']],\n"')
    with open(os.path.join(out_root, DATA), 'w') as f:
        f.write(s + '\n')
    # the torch alone, at the size a hand holds it: the head is the hand's own (rows of its patch cut), the stick is cut from the torch's own drawing
    # (tools/kit-gen/torch.json) in the hand's woods, and the ink is laid round both, over none of them
    head, stick = (np.array(Image.open(os.path.join(SRC, src['alone'][k]['full'])).convert('RGBA')) for k in ('head', 'stick'))
    x0, y0, x1, y1 = src['alone']['head']['box']
    head = head[[y for y in range(y0, y1 + 1) if y not in src['alone']['head']['cut_rows']], x0:x1 + 1].copy()
    # the patch's ink is the ring this tool lays itself
    head[(head == INK).all(axis=2)] = 0
    stick = stick[[y for y in range(stick.shape[0]) if y not in src['alone']['stick']['cut_rows']]]
    prop = np.zeros((ALONE, ALONE, 4), np.uint8)
    rows = head.shape[0] + stick.shape[0]
    top, left = (ALONE - rows) // 2, (ALONE - head.shape[1]) // 2
    prop[top:top + head.shape[0], left:left + head.shape[1]] = head
    at = left + src['alone']['stick']['at']
    prop[top + head.shape[0]:top + rows, at:at + stick.shape[1]] = stick
    Image.fromarray(ringed(prop)).save(os.path.join(out_root, PROPS, 'torch.png'))
    # the flames: props (their own frame size), a one-pixel ink ring round each frame as every sprite wears, and the mask that keeps the flame its own colour by night
    small = src['alone']['flame']
    for h, of, cut in [(h, h, []) for h in sorted(set(src['flames'].values()))] + [(small['of'] - len(small['cut_rows']), small['of'], small['cut_rows'])]:
        im = np.array(Image.open(os.path.join(SRC, f'flame-h{of}.png')).convert('RGBA'))
        im = im[[y for y in range(of) if y not in cut]]
        fw = im.shape[1] // 8
        sheet = np.zeros((h + 2, (fw + 2) * 8, 4), np.uint8)
        mask = np.zeros_like(sheet)
        for i in range(8):
            f = np.zeros((h + 2, fw + 2, 4), np.uint8)
            f[1:h + 1, 1:fw + 1] = im[0:h, i * fw:(i + 1) * fw]
            on = f[:, :, 3] > 127
            sheet[:, i * (fw + 2):(i + 1) * (fw + 2)] = ringed(f)
            mask[:, i * (fw + 2):(i + 1) * (fw + 2)][on] = (255, 255, 255, 255)
        Image.fromarray(sheet).save(os.path.join(out_root, PROPS, f'torch_flame_{h}.png'))
        Image.fromarray(mask).save(os.path.join(out_root, PROPS, f'torch_flame_{h}_e.png'))


def outputs():
    out = [DATA]
    for race, views in VIEWS.items():
        out += [CHARS + f'{race}_torch_{v}.png' for v in views]
    out += [PROPS + 'torch.png']
    out += [PROPS + f'torch_flame_{h}{e}.png' for h in (10, 13, 14, 18) for e in ('', '_e')]
    return out


def differences(a_root, b_root):
    """One line per output that differs: the data file byte for byte, a picture pixel for pixel."""
    lines = []
    for rel in outputs():
        pa, pb = os.path.join(a_root, rel), os.path.join(b_root, rel)
        if not os.path.exists(pb):
            lines.append(f'missing {rel}')
        elif rel.endswith('.json'):
            if open(pa, 'rb').read() != open(pb, 'rb').read():
                lines.append(f'differs {rel}')
        elif not np.array_equal(np.array(Image.open(pa).convert('RGBA')), np.array(Image.open(pb).convert('RGBA'))):
            lines.append(f'differs {rel}')
    return lines


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default=ROOT)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    if a.check:
        with tempfile.TemporaryDirectory() as t:
            build(t)
            lines = differences(t, ROOT)
        for line in lines:
            print(line)
        print(f'{len(lines)} output(s) differ from what the tool makes')
        return 1 if lines else 0
    build(a.out)
    print('wrote', len(outputs()), 'files under', a.out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
