#!/usr/bin/env python3
"""Partition reviewed cuts in their existing tiled atlas and verify the standing plate.

Usage: python3 tools/split-painted-trees.py BASE OUTPUT
BASE is a built valley-v1 directory. OUTPUT receives only the changed files.
The comparison reads everything else straight from BASE.
Use --compare-only to compare two complete builds without writing any files.
"""

import argparse
from copy import deepcopy
import hashlib
import json
import math
from pathlib import Path
import zlib

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PLAN = ROOT / "tools/data/valley-v1.tree-splits.json"
PIECES = ROOT / "game/painted/valley-v1.pieces.json"


def read_json(path):
    return json.loads(path.read_text())


def write_json(path, value):
    path.write_text(json.dumps(value, separators=(",", ":")) + "\n")


def rgba(path):
    with Image.open(path) as image:
        return np.asarray(image.convert("RGBA")).copy()


def save_atlas(path, image):
    Image.fromarray(image).save(path, lossless=True, exact=True, method=4)
    decoded = rgba(path)
    if not np.array_equal(decoded, image):
        if not np.array_equal(decoded[image[:, :, 3] > 0], image[image[:, :, 3] > 0]):
            raise ValueError(f"{path}: visible pixels changed when re-encoding")


def mask(shape, points):
    image = Image.new("1", (shape[1], shape[0]))
    ImageDraw.Draw(image).polygon([tuple(p) for p in points], fill=1)
    return np.asarray(image)


def grow(area):
    image = Image.fromarray(area.astype(np.uint8))
    return np.asarray(image.filter(ImageFilter.MaxFilter(3)), dtype=bool)


def ownership(pixels, cut):
    leaf = mask(pixels.shape[:2], cut["leaf"])
    bark = mask(pixels.shape[:2], cut["bark"])
    red, green, blue = pixels[:, :, :3].astype(int).transpose(2, 0, 1)
    foliage = (green >= red - 3) & (green >= blue + 4)
    outline = grow(leaf) & (foliage | (grow(foliage) & (green <= 52)))
    return bark | ~grow(~leaf) | outline


def piece_id(pixels):
    height, width = pixels.shape[:2]
    visible = np.where(pixels[:, :, 3, None] > 0, pixels, 0)
    return hashlib.sha1(f"{width}x{height}:".encode() + visible.tobytes()).hexdigest()[:12]


def layers(unit):
    return {layer["name"]: layer for layer in unit["layers"]}


def split_wind(base, output, unit, masks):
    """Keep the old wind offsets and erase only the pixels released to the ground."""
    wind = read_json(base / unit["wind"])
    for sheet in wind["sheets"]:
        if not any(i in masks for i, *_ in sheet["place"]):
            continue
        for channel in ("c", "n"):
            atlas = rgba(base / sheet[channel])
            for i, lean, k, x, y in sheet["place"]:
                if i not in masks:
                    continue
                owner, opaque_rows = masks[i]
                top, foot = opaque_rows[0], opaque_rows[-1]
                span = max(1, foot - top)
                for row, owned in enumerate(owner):
                    up = max(0, min(1, (foot - row) / span))
                    weight = max(0, (up - 0.32) / 0.68)
                    left = x + lean + math.floor(k * weight ** 1.3 + 0.5)
                    atlas[y + row, left:left + len(owned)][~owned] = 0
            save_atlas(output / sheet[channel], atlas)


def split(base, output, scene, pieces, cuts):
    old_count = len(scene["objects"])
    by_unit = {}
    id_to_number = {piece: int(i) for i, piece in pieces.items()}
    for offset, cut in enumerate(cuts):
        i = id_to_number[cut["piece"]]
        ui, x, y = scene["tiles"]["pieces"][i]
        by_unit.setdefault(ui, []).append((cut, i, x, y, old_count + offset))
    new_objects = {}
    new_slots = {}
    rows = []
    for ui, selected in by_unit.items():
        unit = scene["tiles"]["units"][ui]
        art = layers(unit)
        colour, normal = [rgba(base / art[name]["file"]) for name in ("objects", "objects-n")]
        extra = 1 + max(scene["objects"][i]["h"] for _, i, *_ in selected)
        new_colour = np.pad(colour, ((0, extra), (0, 0), (0, 0)))
        new_normal = np.pad(normal, ((0, extra), (0, 0), (0, 0)))
        dest_x, dest_y = 0, colour.shape[0]
        masks = {}
        for cut, i, x, y, rest in selected:
            obj = scene["objects"][i]
            w, h = obj["w"], obj["h"]
            if dest_x + w > colour.shape[1] or dest_y + h >= 2048:
                raise ValueError("The added cuts do not fit the bottom strip")
            pixels = colour[y:y + h, x:x + w]
            owner = ownership(pixels, cut)
            alpha = pixels[:, :, 3]
            if not alpha[owner].any() or not alpha[~owner].any():
                raise ValueError(f"{i}: empty tree or ground")
            masks[i] = owner, np.where((alpha >= 128).any(axis=1))[0]
            for target in (new_colour, new_normal):
                old = target[y:y + h, x:x + w]
                remainder = target[dest_y:dest_y + h, dest_x:dest_x + w]
                remainder[~owner] = old[~owner]
                old[~owner] = 0
            new_objects[rest] = {**obj, "i": rest, "kind": "plant",
                                 "sx": dest_x, "sy": dest_y}
            new_slots[rest] = [ui, dest_x, dest_y]
            ground_id = piece_id(new_colour[dest_y:dest_y + h, dest_x:dest_x + w])
            pieces[str(rest)] = ground_id
            rows.append({"tree": cut["piece"], "ground": ground_id, "number": i,
                         "groundNumber": rest, "tile": cut["tile"]})
            dest_x += w + 1
        for target, name in ((new_colour, "objects"), (new_normal, "objects-n")):
            layer = art[name]
            path = output / layer["file"]
            save_atlas(path, target)
            layer.update(h=target.shape[0], bytes=path.stat().st_size)
        (output / unit["alpha"]).write_bytes(zlib.compress(new_colour[:, :, 3].tobytes(), 9))
        unit["pieces"] += len(selected)
        split_wind(base, output, unit, masks)
    for i in range(old_count, old_count + len(cuts)):
        scene["objects"].append(new_objects[i])
        scene["tiles"]["pieces"].append(new_slots[i])
    return rows


def composite(scene, read, relief):
    width, height = scene["width"], scene["height"]
    image = Image.new("RGBA", (width, height))
    units = scene["tiles"]["units"]
    atlases = []
    for name in ("ground", "walls", "objects"):
        for unit in units:
            art = layers(unit)
            if name not in art:
                if name == "objects":
                    atlases.append(None)
                continue
            colour = Image.open(read(art[name]["file"])).convert("RGBA")
            if relief:
                normal = Image.open(read(art[f"{name}-n"]["file"])).convert("RGBA")
                normal.putalpha(colour.getchannel("A"))
                colour = normal
            if name == "objects":
                atlases.append(colour)
            else:
                image.alpha_composite(colour, (unit["x"], unit["y"]))
    for o in sorted(scene["objects"], key=lambda o: o["fy"]):
        ui, x, y = scene["tiles"]["pieces"][o["i"]]
        picture = atlases[ui].crop((x, y, x + o["w"], y + o["h"]))
        image.alpha_composite(picture, (o["x0"], o["y0"]))
    return np.asarray(image)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--compare-only", action="store_true")
    args = parser.parse_args()
    base, output = args.base, args.output
    old = read_json(base / "scene.json")
    assert old["tiles"] == read_json(base / "tiles/index.json")
    if not args.compare_only:
        (output / "tiles").mkdir(parents=True, exist_ok=True)
        scene = deepcopy(old)
        base_ids = base / "pieces.json"
        ids = read_json(base_ids if base_ids.exists() else PIECES)
        cuts = [cut for cut in read_json(PLAN)["cuts"] if cut.get("tile")]
        rows = split(base, output, scene, ids["pieces"], cuts)
        assert rows
        write_json(output / "scene.json", scene)
        write_json(output / "tiles/index.json", scene["tiles"])
        write_json(output / "pieces.json", ids)
    scene = read_json(output / "scene.json")
    assert scene["tiles"] == read_json(output / "tiles/index.json")
    for relief in (False, True):
        before = composite(old, lambda path: base / path, relief)
        after = composite(scene, lambda path: (output if (output / path).exists() else base) / path, relief)
        differences = np.count_nonzero(np.any(before != after, axis=2))
        print(f"{'Normal' if relief else 'Colour'}: {differences} different pixels over {scene['width']} × {scene['height']}")
        if not differences:
            print(f"  RGBA SHA-256 {hashlib.sha256(after.tobytes()).hexdigest()}")
        else:
            raise SystemExit(1)
    if not args.compare_only:
        write_json(output / "split-rows.json", rows)


if __name__ == "__main__":
    main()
