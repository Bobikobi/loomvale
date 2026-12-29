"""Read the grass and its colours from a finished valley export.

Usage: python3 tools/art/read-real-grass.py PATH/painted/valley-v1 OUTPUT
Requires NumPy and Pillow. Writes separate data for the real grass trial.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


def read_layer(source, unit, name, mode):
    layer = next(layer for layer in unit["layers"] if layer["name"] == name)
    return np.asarray(Image.open(source / layer["file"]).convert(mode))[:unit["h"], :unit["w"]]


def box_mean(values, radius):
    d = 2 * radius + 1
    a = np.pad(values, radius, mode="edge").cumsum(0).cumsum(1)
    a = np.pad(a, ((1, 0), (1, 0)))
    return (a[d:, d:] - a[:-d, d:] - a[d:, :-d] + a[:-d, :-d]) / d**2


def soft(values, radius):
    kernel = np.exp(-np.arange(-3 * radius, 3 * radius + 1)**2 / (2 * radius**2))
    kernel /= kernel.sum()
    for axis in (0, 1):
        values = np.apply_along_axis(lambda row: np.convolve(row, kernel, "same"), axis, values)
    return values


def distance_to_path(ground):
    r, g, b = ground.transpose(2, 0, 1)
    sand = (r > 1.08 * g) & (r > 85) & (b < .7 * r)
    path = sand & (box_mean(sand, 3) > 26 / 49)
    distance = np.full(path.shape, 21, dtype=np.uint8)
    distance[path] = 0
    for k in range(1, 21):
        near = distance == k - 1
        towards = np.pad(near, 1)
        next_to = towards[:-2, 1:-1] | towards[2:, 1:-1] | towards[1:-1, :-2] | towards[1:-1, 2:]
        distance[(distance == 21) & next_to] = k
    return distance, sand & (box_mean(sand, 3) > .24)


def heights(shape):
    rng = np.random.default_rng(291229)
    h, w = shape

    def noise(cell):
        grid = rng.normal(size=(h // cell + 3, w // cell + 3)).astype(np.float32)
        v = np.asarray(Image.fromarray(grid).resize((w + 2 * cell, h + 2 * cell), Image.Resampling.BICUBIC))
        v = v[cell:cell + h, cell:cell + w]
        return (v - v.mean()) / v.std()

    n = .75 * noise(46) + .5 * noise(19) + .2 * noise(7)
    clump = np.clip((n + .05) / .75, 0, 1)
    return 6.3 + .7 * n + clump * clump * (3 - 2 * clump) * 5.6


def disc(mask, x, y, radius):
    x0, x1 = max(0, x - radius), min(mask.shape[1], x + radius + 1)
    y0, y1 = max(0, y - radius), min(mask.shape[0], y + radius + 1)
    if x1 <= x0 or y1 <= y0:
        return
    dy, dx = np.ogrid[y0-y:y1-y, x0-x:x1-x]
    mask[y0:y1, x0:x1] |= dx**2 + dy**2 <= radius**2


def fire_ring(source, shape):
    """How far inside the camp fire's ring of stones a pixel is (0 outside it, 1 at its middle), and the meadow just below it.

    The painted ground keeps the stain of an older hearth there; no part of the game stands on it, so it is meadow."""
    rests = source / "rests.json"
    fire = json.loads(rests.read_text()).get("hearth", {}).get("whole", {}).get("fire") if rests.exists() else None
    if not fire:
        return np.zeros(shape), np.zeros(shape, bool)
    y, x = np.ogrid[:shape[0], :shape[1]]
    inside = np.clip(1 - np.hypot((x - fire[0]) / 26, (y - (fire[1] - 7)) / 22), 0, 1)
    return inside, np.hypot((x - fire[0]) / 44, (y - (fire[1] + 12)) / 30) <= 1


def bake(source, output):
    scene = json.loads((source / "scene.json").read_text())
    tiles = scene["tiles"]
    units = tiles["units"]
    shape = (max(u["y"] + u["h"] for u in units), max(u["x"] + u["w"] for u in units))
    ground = np.zeros((*shape, 3), np.uint8)
    old = np.zeros(shape, bool)
    blocked = np.zeros(shape, bool)
    slices = []
    for i, u in enumerate(units):
        area = np.s_[u["y"]:u["y"]+u["h"], u["x"]:u["x"]+u["w"]]
        slices.append(area)
        ground[area] = read_layer(source, u, "ground", "RGB")
        old[area] = np.asarray(Image.open(source / tiles["grass"]["mask"][i]).convert("L"))[:u["h"], :u["w"]] > 127
        blocked[area] = read_layer(source, u, "walls", "RGBA")[..., 3] > 127

    if tiles.get("still"):
        water = Image.open(source / tiles["still"]["field"]).convert("RGBA").getchannel("A")
        blocked[:water.height*4, :water.width*4] |= np.asarray(water.resize((water.width*4, water.height*4), Image.Resampling.NEAREST)) > 127
    for x, y, radius in scene["feet"]:
        disc(blocked, round(x), round(y), round(radius))
    # The camp fire's stones: no blade inside them, and the meadow comes up to them on every side.
    ring, stain = fire_ring(source, shape)
    blocked |= ring > 0
    material = json.loads((source / "ground.json").read_text())
    for kind, x0, y0, x1, y1 in material.get("patches", []):
        if kind in ("s", "w"):
            blocked[y0:y1, x0:x1] = True
    for first, spans in json.loads((source / "grass.json").read_text()).get("keep", []):
        for y, span in enumerate(spans, first):
            if span:
                blocked[y, max(0, span[0]):span[1]+1] = True

    distance, path = distance_to_path(ground.astype(np.float32))
    r, g, b = ground.transpose(2, 0, 1)
    R, G, B = (box_mean(c, 5) for c in (r, g, b))
    green = (G > 1.02 * R) & (G > 1.25 * B)
    bright = (r > 185) & (g > 175) & (b > 85)
    leaf = (g > 1.85 * r) & (g > 55)
    stone = (g <= 1.02 * r) & (b > .64 * g) & (r > 58)
    stain &= ~blocked
    blocked |= path | bright | leaf | stone
    on = (old | green) & ~blocked | stain
    woods = on & ~old & (G < 75) & ~stain
    source_ink = on & (g > 1.08 * r)

    # Average the grass's own colours at the two radii from the approved recipe.
    near, far = soft(source_ink, 3), soft(source_ink, 9)
    trust = np.clip(near * 4, 0, 1)
    palette = []
    for c, fallback in zip((r, g, b), (R, G, B)):
        a = soft(c * source_ink, 3) / np.maximum(near, 1e-3)
        z = soft(c * source_ink, 9) / np.maximum(far, 1e-3)
        palette.append(np.where(far > 1e-3, a * trust + z * (1 - trust), fallback))
    plain = np.clip(np.rint(np.stack(palette, -1) * .81), 0, 255).astype(np.uint8)
    # Inside the stones the ground is worn to earth, in the path's own colour; it meets the meadow's under the stones.
    earth = np.stack([c[path].mean() for c in (r, g, b)]) * .55
    worn = np.clip(ring / .3, 0, 1)[..., None]
    plain = np.where(ring[..., None] > 0, np.rint(plain * (1 - worn) + earth * worn), plain).astype(np.uint8)
    shown = on | (ring > 0)
    patch = np.dstack((np.where(shown[..., None], plain, 0), shown.astype(np.uint8) * 255))
    # Red is 255 for meadow and 128 for wood floor, green is path distance,
    # blue is the clump field in sixteenths of an art pixel, before path taper.
    data = np.dstack((np.where(on, np.where(woods, 128, 255), 0),
                      np.where(on, np.maximum(1, distance), 0),
                      np.where(on, np.rint(heights(shape) * 16), 0))).astype(np.uint8)

    output.mkdir(parents=True, exist_ok=True)
    baseline = sparse = 0
    for u, area in zip(units, slices):
        suffix = f'{u["ux"]}-{u["uy"]}'
        ink = output / f"ground-{suffix}.webp"
        mask = output / f"grass-{suffix}.png"
        Image.fromarray(patch[area]).save(ink, lossless=True, method=1)
        Image.fromarray(data[area]).save(mask, optimize=True)
        baseline += next(layer["bytes"] for layer in u["layers"] if layer["name"] == "ground")
        sparse += ink.stat().st_size
    print(f"Ground colour bytes: original {baseline:,}, baked patch {sparse:,}")
    print(f"Grass data bytes: {sum(f.stat().st_size for f in output.glob('grass-*.png')):,}")
    print(f"Roots eligible: old mask {(old & on).sum():,}, added {(~old & on).sum():,}, wood {woods.sum():,}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    bake(args.source, args.output)
