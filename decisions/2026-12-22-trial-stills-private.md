## 2026-12-22 ✅ Trial stills, refused draws and the drafts' sorting sheets are kept in the private record repo

**The rule:** `docs/art/wrong-draws`, `race-stills`, `triage-2026-10-30`, `wave3`, `frames`, `loose-stones` and the handoff template left the public tree. A new trial's stills go to the private record repo; a drawing that enters the game keeps its public source and licence line.
**A wrong draw** is a draft with a `looks_like` note: `pnpm art:drafts view wrong-draws` lists them. `annotate-wrong-draws` is gone: its library was already in the index.
**Checked:** `pnpm check` refuses a file brought back under those paths. Older entries that name one of these files keep the name; the file is in the private repo under the same path.
**Retry when:** a contributor needs one of these pages to draw.
**Model:** Claude Opus 5.6.
