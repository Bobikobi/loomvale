#!/usr/bin/env python3
"""A still for the player-eye reviewer: a kit object beside a reference human at game scale.

Needs Pillow (a drawing helper, not part of review.py). The object's drawn height is its kit `scale`
(characters, content/kit/<kit>/kit.json); the reference is the first frame of a human sheet, both cut to their
drawn pixels and set on one grey ground. Nothing is drawn: it only places existing sprites.

The reference follows what is judged. A standing character sheet (a name with `idle` or `stand` in it, in
`chars/`) is set beside a standing adult, the first frame of the player's idle sheet facing the same way
(`chars/human_idle_front`, `_left` or `_back`): a person standing, judged beside a person standing. Everything
else (a prop, an item, an interaction clip such as a lift, carry or throw) keeps the action reference, the first
frame of `chars/human_down`, a figure caught in motion. `--ref standing|action` forces one.

  python3 tools/player-eye/compose.py props/rock_small OUT.png [--kit core] [--grow 3] [--ref auto|standing|action]
"""
import argparse
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]

ACTION_REF = "chars/human_down"
STANDING_REFS = {"front": "chars/human_idle_front", "left": "chars/human_idle_left", "back": "chars/human_idle_back"}


def is_standing_sheet(name):
    """A character sheet of a person standing: `chars/`, and `idle` or `stand` as a whole word of its name."""
    return name.startswith("chars/") and bool({"idle", "stand"} & set(name.split("/")[-1].split("_")))


def reference_for(name, ref="auto"):
    """The kit sprite the judged one is set beside: a standing adult for a standing sheet, else the action figure.
    A standing sheet must name its view (front, left or back); another view stops the run rather than get the wrong way round."""
    if ref == "action" or (ref == "auto" and not is_standing_sheet(name)):
        return ACTION_REF
    words = name.split("/")[-1].split("_")
    views = [w for w in ("front", "left", "back") if w in words]
    if len(views) == 1:
        return STANDING_REFS[views[0]]
    if not views and ref == "standing" and not is_standing_sheet(name):
        return STANDING_REFS["front"]  # forced on a prop or item: no facing to match
    raise SystemExit(f"{name}: a standing sheet names one view (front, left or back); there is no standing reference for another")


def trim(img):
    box = img.getbbox()
    return img.crop(box) if box else img


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name", help="sprite name in the kit, e.g. props/rock_small")
    ap.add_argument("out")
    ap.add_argument("--kit", default="core")
    ap.add_argument("--ref", choices=("auto", "standing", "action"), default="auto", help="the reference human: a standing adult for a standing sheet (auto), or force one")
    ap.add_argument("--grow", type=int, default=3, help="whole-number enlargement of the finished still (default 3)")
    a = ap.parse_args()
    kit = ROOT / "content" / "kit" / a.kit
    sprites = json.loads((kit / "kit.json").read_text())["kit"]["sprites"]
    spec = sprites[a.name]
    if "scale" not in spec:
        raise SystemExit(f"{a.name} declares no scale: it is not a world sprite, so there is no size to set beside a figure")
    ref_name = reference_for(a.name, a.ref)
    fig_spec = sprites[ref_name]
    fig = trim(Image.open(kit / fig_spec["file"]).convert("RGBA").crop((0, 0, fig_spec["w"], fig_spec["h"])))
    obj = trim(Image.open(kit / spec["file"]).convert("RGBA").crop((0, 0, spec["w"], spec["h"])))
    # the figure is `fig_spec.scale` characters tall; the object is spec.scale characters tall
    px_per_char = fig.height / fig_spec["scale"]
    height = max(1, round(spec["scale"] * px_per_char))
    obj = obj.resize((max(1, round(obj.width * height / obj.height)), height), Image.NEAREST)
    pad = 12
    w = fig.width + obj.width + 3 * pad
    h = max(fig.height, obj.height) + 2 * pad
    still = Image.new("RGBA", (w, h), (198, 202, 214, 255))
    still.alpha_composite(fig, (pad, h - pad - fig.height))
    still.alpha_composite(obj, (2 * pad + fig.width, h - pad - obj.height))
    still = still.resize((w * a.grow, h * a.grow), Image.NEAREST)
    still.convert("RGB").save(a.out)
    print(f"{a.out}: figure {ref_name} {fig.height} px tall (1 character), object {obj.height} px ({spec['scale']} characters), enlarged x{a.grow}")


if __name__ == "__main__":
    main()
