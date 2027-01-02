"""Contact sheets for tools/src/fellable-trees-cli.ts, at the plate's native scale."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw

PER_PAGE = 12
PAD = 20
PAPER = (48, 49, 46, 255)


def read_json(path):
    return json.loads(path.read_text())


def open_layers(plate, units, name):
    for unit in units:
        layer = next((layer for layer in unit["layers"] if layer["name"] == name), None)
        if layer:
            with Image.open(plate / layer["file"]) as image:
                yield unit, image.convert("RGBA").crop((0, 0, layer["w"], layer["h"]))


def composite(under, picture, x, y):
    """Pillow clips a piece to the scene or crop, including at negative offsets."""
    under.alpha_composite(picture, (x, y))


def load_plate(plate):
    scene = read_json(plate / "scene.json")
    ids = read_json(plate / "pieces.json")["pieces"]
    index = scene["tiles"]
    units = index["units"]
    background = Image.new("RGBA", (scene["width"], scene["height"]), PAPER)
    for layer in ("ground", "walls"):
        for unit, image in open_layers(plate, units, layer):
            composite(background, image, unit["x"], unit["y"])
    atlases = {(u["ux"], u["uy"]): image for u, image in open_layers(plate, units, "objects")}
    pieces = {}
    for obj, (unit, x, y) in zip(scene["objects"], index["pieces"], strict=True):
        u = units[unit]
        cut = atlases[u["ux"], u["uy"]].crop((x, y, x + obj["w"], y + obj["h"]))
        pieces[ids[str(obj["i"])]] = (obj, cut)
    return background, pieces


def panels(tree, background, pieces, ordered):
    own = {tree["piece"], *tree["parts"]}
    boxes = [pieces[key][0] for key in own]
    left = min(o["x0"] for o in boxes) - PAD
    top = min(o["y0"] for o in boxes) - PAD
    right = max(o["x0"] + o["w"] for o in boxes) + PAD
    bottom = max(o["y0"] + o["h"] for o in boxes) + PAD
    before = background.crop((left, top, right, bottom))
    after = before.copy()
    alone = Image.new("RGBA", before.size, PAPER)
    for key in ordered:
        o, picture = pieces[key]
        x, y = o["x0"], o["y0"]
        if x >= right or y >= bottom or x + o["w"] <= left or y + o["h"] <= top:
            continue
        composite(before, picture, x - left, y - top)
        composite(alone if key in own else after, picture, x - left, y - top)
    block = Image.new("RGB", (before.width * 3 + 8, before.height + 28), PAPER[:3])
    ink = ImageDraw.Draw(block)
    ink.text((0, 0), f'{tree["piece"]}  {tree["kind"]}  {tree["x"]},{tree["y"]}', fill="white")
    for n, (picture, label) in enumerate(zip((before, after, alone), ("Before", "Gone", "Alone"), strict=True)):
        x = n * (before.width + 4)
        ink.text((x, 14), label, fill="white")
        block.paste(picture, (x, 28))
    return block


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plate", type=Path, default=Path(".scratch/game-dist/painted/valley-v1"))
    parser.add_argument("--list", type=Path, default=Path(".scratch/tree-list.json"))
    parser.add_argument("--out", type=Path, default=Path(".scratch/sheets"))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    background, pieces = load_plate(args.plate)
    ordered = sorted(pieces, key=lambda key: pieces[key][0]["fy"])
    whole = [r for r in read_json(args.list) if r["verdict"] == "whole"]
    for page, start in enumerate(range(0, len(whole), PER_PAGE), 1):
        crops = [panels(r, background, pieces, ordered) for r in whole[start:start + PER_PAGE]]
        rows = [crops[i:i + 2] for i in range(0, len(crops), 2)]
        sheet = Image.new("RGB", (max(sum(p.width + 8 for p in row) for row in rows),
                                  sum(max(p.height for p in row) + 8 for row in rows)), PAPER[:3])
        top = 0
        for row in rows:
            left = 0
            for crop in row:
                sheet.paste(crop, (left, top))
                left += crop.width + 8
            top += max(crop.height for crop in row) + 8
        sheet.save(args.out / f"{page:02}.png", compress_level=1)


if __name__ == "__main__":
    main()
