"""Writes tools/art/tags-maps/figure-moves-contacts.json (public #968 part 3). Run once from a worktree that sees the figure-moves lane's
.scratch folder (FM = its path, required); the JSON is the committed result and this script is the provenance.

What it reads: every `<FM>/jobs/<job>/contact.png` (the contact sheet the lane's mv.py wrote beside a job's frames) and
`<FM>/jobs/eidle-all-contact*.png`, hashed to a draft id and joined to the index. The job name is the lane's own record of what the sheet
shows: `<prefix><verb>-<view>-<take>` with prefix b<race> = the bare B body, d = the dressed human, e = the elf, none = the human; hh = hit_heavy,
hb = hit_behind, landhard = land_hard, left = the side view. Only a sheet whose index tags are missing is written; where the index already
tags a field it must agree (a mismatch stops the run).
A frame that sits in the folders of several clips of different verbs (the stance frame p00 every clip starts from) is NOT tagged with a verb:
it is listed under `shared_frames` with the clips it belongs to, as a record only (the tagger does not read that key)."""
import glob, hashlib, json, os, re, sys, collections
FM = os.environ.get("FM")
if not FM or not os.path.isdir(FM + "/jobs"): sys.exit("set FM to the figure-moves lane's .scratch folder (it holds jobs/)")
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", ".."))  # the repo root
ids = {}
for l in open("tools/kit-gen/drafts.jsonl"):
    d = json.loads(l); r = ids.setdefault(d["id"], {"sources": []})
    for k, v in d.items():
        if k == "sources": r["sources"] += v
        else: r[k] = v
fm = {i: r for i, r in ids.items() if any(s.get("label") == "figure-moves-pixminimax" for s in r["sources"])}
VIEW = {"left": "side", "front": "front", "back": "back"}
VERB = {"hh": "hit_heavy", "hb": "hit_behind", "landhard": "land_hard"}
PRE = {"bhuman": "human", "belf": "elf", "d": "human", "e": "elf", "": "human"}
JOB = re.compile(r"^(bhuman-|belf-|bhuman|belf|d|e|)(die|dig|down|hb|hh|idle|jump|landhard|land|run|sneak|walk)-(left|front|back)(-[a-z0-9]+)*$")
def sha(f): return hashlib.sha256(open(f, "rb").read()).hexdigest()[:16]
groups = collections.defaultdict(list); stats = collections.Counter(); shared = {}
if not glob.glob(FM + "/jobs/*/contact.png"): sys.exit("no contact sheets under FM: refusing to overwrite the committed map")
for f in sorted(glob.glob(FM + "/jobs/*/contact.png")):
    job = f.split("/")[-2]; i = sha(f)
    if i not in fm: stats["not-in-fm-index"] += 1; continue
    m = JOB.match(job)
    if not m: stats["unparsed"] += 1; print("unparsed", job); continue
    t = {"subject": PRE[m[1].rstrip("-")], "verb": VERB.get(m[2], m[2]), "view": VIEW[m[3]]}
    r = fm[i]
    for k in t:
        if r.get(k) and r[k] != t[k]: sys.exit(f"disagree {job} {k}: index {r[k]} map {t[k]}")
    if all(r.get(k) == t[k] for k in t): stats["already"] += 1; continue
    groups["|".join(t[k] for k in ("subject", "verb", "view"))].append(i); stats["mapped"] += 1
for f in sorted(glob.glob(FM + "/jobs/eidle-all-contact*.png")):
    i = sha(f)
    if i in fm and not fm[i].get("subject"): groups["elf|idle|"].append(i); stats["mapped"] += 1
# stance frames shared by clips of different verbs
p00 = collections.defaultdict(set)
for f in glob.glob(FM + "/jobs/*/out/p00.png"):
    p00[sha(f)].add(f.split("/")[-3])
for i, jobs in p00.items():
    r = fm.get(i)
    if r and r.get("subject") and not r.get("verb"): shared[i] = sorted(jobs)
print(dict(stats), "shared frames", len(shared))
json.dump({"rule": "figure-moves-contacts", "label": "figure-moves-pixminimax",
           "note": "The lane's job name over each contact sheet (.scratch/figure-moves/jobs/<job>/contact.png), found by the sheet's hash: subject, verb, view of the clip the sheet shows (mkmaps4.py). `shared_frames`: the 12 stance frames (p00) that sit in the folders of clips of different verbs; their verb stays unknown, the clips are a record only.",
           "tags": {k: sorted(v) for k, v in sorted(groups.items())}, "shared_frames": dict(sorted(shared.items()))},
          open("tools/art/tags-maps/figure-moves-contacts.json", "w"), indent=0)
