#!/usr/bin/env python3
"""Rebuild INVENTORY.md and inventory.json from each account's listing.json + items.json. inventory.py [--root DIR]"""
import argparse
import datetime
import json
from pathlib import Path

def load(path, default):
    return json.loads(path.read_text()) if path.exists() else default


def build(root):
    rows, table = [], []
    for acc in [a["name"] for a in load(root / "daily/accounts.json", [])]:
        listing = load(root / acc / "listing.json", {"items": [], "projects": [], "listed": "never"})
        state = load(root / acc / "items.json", {})
        listed = {r["media_id"]: r for r in listing["items"]}
        previews = load(root / acc / "previews.json", {})  # smaller copies held from the 08.12 trial
        mine = []
        for mid in {*listed, *state}:
            r = {**listed.get(mid, {}), **state.get(mid, {}), "account": acc}
            r.setdefault("status", "not downloaded")
            if mid not in listed:
                r["note"] = "no longer listed in Flow"
            if r.get("status") == "already here" and r.get("path") and Path(r["path"]).exists():
                r["bytes"] = Path(r["path"]).stat().st_size
                if r["bytes"] != r.get("bytes_listed"):
                    r["note"] = f"the copy held is smaller than Flow's original ({r['bytes']} of {r['bytes_listed']} bytes)"
            if mid in previews:
                r["preview"] = previews[mid]
                r["preview_note"] = "smaller 08.12 copy, a preview only"
            mine.append(r)
        rows += sorted(mine, key=lambda r: r["created"])
        n = lambda s: sum(r["status"] == s for r in mine)
        size = sum(r.get("bytes", 0) for r in mine if r["status"] == "downloaded")
        table.append(f"| {acc} | {len(listing['projects'])} | {len(mine)} | {n('downloaded')} | {n('already here')} | "
                     f"{n('not downloadable')} | {n('failed')} | {size / 1e6:.1f} MB | listed {listing['listed'][:16]} |")
    now = datetime.datetime.now().astimezone()
    out = ["# Google Flow asset inventory", "",
           f"Written {now:%Y-%m-%d %H:%M} by `daily/inventory.py`. Dates and date folders are this laptop's local time "
           f"({now:%Z}). One row per Flow media record: an edited item's older versions have rows of their own.", "",
           "## Status per account", "",
           "| account | projects | items found | downloaded | already here | not downloadable | failed | downloaded size | listing |",
           "|---|---|---|---|---|---|---|---|---|", *table, "",
           "## Items", "",
           "| account | project | type | kind | created | prompt / title | status | path or reason |",
           "|---|---|---|---|---|---|---|---|"]
    for r in rows:
        text = " ".join((r.get("prompt_en") or r.get("prompt") or r.get("title") or "").split())[:60].replace("|", "/")
        where = r.get("path", "").replace(str(root) + "/", "") or r.get("reason", "")
        if r.get("preview"):
            where += f" - PREVIEW (smaller 08.12 copy): {r['preview']}"
        if r.get("note"):
            where += f" - {r['note']}"
        out.append(f"| {r['account']} | {r.get('project')} | {r['type']} | {r['kind']} | {r['created'][:16].replace('T', ' ')} "
                   f"| {text} | {r['status']} | {where} |")
    (root / "inventory.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1))
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="/mnt/data/flow-assets")
    root = Path(ap.parse_args().root)
    out = build(root)
    notes = root / "NOTES.md"  # hand-written notes, carried into every rebuild
    if notes.exists():
        out += ["", notes.read_text().rstrip()]
    (root / "INVENTORY.md").write_text("\n".join(out) + "\n")
    print("\n".join(out[4:12]))
