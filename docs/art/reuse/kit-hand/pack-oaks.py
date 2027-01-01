"""Extract the valley oak cuts from a local copy of the streamed painting."""
import argparse
from functools import lru_cache
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
ART = ROOT / "game/painted"
OAK = "props/tree_oak"
SOURCES = (
    "8984c3f11f2c", "351912a3aad8", "cf67da891426", "e1e36d630fde",
    "c23f9027c8fc", "76a8893f73b2", "36e38ba732ae",
)


def read(path):
    return json.loads(path.read_text())


@lru_cache
def picture(path):
    return Image.open(path).convert("RGBA")


def plate_cut(scene, folder, i):
    o = scene["objects"][i]
    unit, sx, sy = scene["tiles"]["pieces"][i]
    layer = next(p for p in scene["tiles"]["units"][unit]["layers"] if p["name"] == "objects")
    return picture(folder / layer["file"]).crop((sx, sy, sx + o["w"], sy + o["h"])), o


def pack(folder):
    scene = read(folder / "scene.json")
    assert scene["id"] == "valley-v1"
    ids = {v: int(k) for k, v in read(ART / "valley-v1.pieces.json")["pieces"].items()}
    woods = read(ART / "valley-v1.woods.json")["trees"]
    meta = ART / "valley-v1.cuts.json"
    png = meta.with_suffix(".png")
    data = read(meta)
    data["pieces"] = [p for p in data["pieces"] if not p["id"].startswith("valley-oak-")]
    width = data["sheet"]["w"]
    floor = max(p["sy"] + p["h"] for p in data["pieces"])
    atlas = Image.new("RGBA", (width, floor + 256))
    atlas.paste(picture(png).crop((0, 0, width, floor)))
    x, y, row = 0, floor, 0

    def add(kind, id, im, fx, source, **position):
        nonlocal x, y, row
        if x + im.width > width:
            x, y, row = 0, y + row, 0
        atlas.paste(im, (x, y))
        data["kinds"][kind] = {"pad": 0} if kind == OAK else {"pad": 0, "stageOf": OAK}
        data["pieces"].append(dict(kind=kind, id=f"valley-oak-{id}", sx=x, sy=y,
                                   w=im.width, h=im.height, fx=fx, source=source, **position))
        x += im.width
        row = max(row, im.height)

    # Pack the short oak with the growth stages. Keep drawing order independent of the packing.
    start = len(data["pieces"])
    for key in sorted(SOURCES, key=lambda k: -scene["objects"][ids[k]]["h"]):
        i = ids[key]
        im, o = plate_cut(scene, folder, i)
        assert o["kind"] == "oak"
        if key == "c23f9027c8fc":
            # The west edge holds a sliver of ground. Copy only the oak.
            im = im.crop((6, 0, im.width, im.height))
        trim = o["w"] - im.width
        add(OAK, key, im, o["fx"] - o["x0"] - trim, f"valley-v1.pieces.json#{key}",
            **{"from": [o["fx"], o["fy"] + 1]},
            also=[[t["x"], t["y"]] for t in woods if t["src"] == i])

    data["pieces"][start:] = sorted(data["pieces"][start:], key=lambda p: SOURCES.index(p["id"].removeprefix("valley-oak-")))

    stump = ROOT / "content/kit/core/props/oak_stump.png"
    im = picture(stump)
    l, t, r, b = im.getchannel("A").getbbox()
    # Keep the source frame's centre at the trunk's foot.
    half = max(im.width // 2 - l, r - im.width // 2)
    im = im.crop((im.width // 2 - half, t, im.width // 2 + half, b))
    add("props/oak_stump", "stump", im, half, "content/kit/core/props/oak_stump.png")
    for kind, id in (("sapling", "w03"), ("young_tree", "w09")):
        t = next(t for t in woods if t["id"] == id)
        sx, sy = t["sx"], t["sy"]
        im = picture(ART / "valley-v1.woods.png").crop((sx, sy, sx + t["w"], sy + t["h"]))
        add(f"props/{kind}", kind, im, round(t["fx"]), f"valley-v1.woods.json#{id}")
    data["sheet"]["h"] = y + row
    atlas.crop((0, 0, width, y + row)).save(png)
    meta.write_text(json.dumps(data, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene", type=Path, help="directory holding scene.json and tiles/")
    pack(parser.parse_args().scene)
