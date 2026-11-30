"""Writes tools/art/tags-maps/figure-moves-skeleton.json (public #929, the skeleton PR). Run once from the figure-moves lane's worktree that holds
the local folder .scratch/sk-drafts (SK = its path); the JSON is the committed result, this script is the provenance.
The folder names are the lane's own record: `<verb>-<view>-<take>.png` is the Gemini grid of that clip, `gem-sk-<verb>-<view>-<take>/out/pNN.png`
the frames cut from it (left is the side view). Every picture there is the skeleton."""
import glob, hashlib, json, os, re, collections
SK = os.environ.get("SK", ".scratch/sk-drafts")
def sha(f): return hashlib.sha256(open(f, "rb").read()).hexdigest()[:16]
VIEW = {"left": "side", "front": "front", "back": "back"}
groups = collections.defaultdict(set)
for f in sorted(glob.glob(SK + "/**/*.png", recursive=True)):
    rel = os.path.relpath(f, SK)
    m = re.match(r"^(?:gem-sk-)?([a-z_]+)-(left|front|back)-\d+(?:/out/p\d+)?(?:\.png)?$", rel[:-4] if rel.endswith(".png") and "/" not in rel else rel)
    if not m: print("unparsed", rel); continue
    groups[f"skeleton|{m[1]}|{VIEW[m[2]]}"].add(sha(f))
json.dump({"rule": "figure-moves-skeleton", "label": "figure-moves-skeleton",
           "note": "The skeleton's Gemini grids and the frames cut from them, by the lane's folder name (mkmaps_skeleton.py).",
           "tags": {k: sorted(v) for k, v in sorted(groups.items())}}, open("tools/art/tags-maps/figure-moves-skeleton.json", "w"), indent=0)
print({k: len(v) for k, v in groups.items()})
