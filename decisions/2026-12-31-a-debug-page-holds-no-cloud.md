## 2026-12-31 ✅ A debug page that names no cloud holds none

- **Found:** `?debug` read a missing `cloud` as 0, so every test page, film and still that did not name one ran under a held clear sky and never saw the valley's moving rain (#2303). Seen while watching Maru in the rain: the drawn rain stood at 0.43 while the day's front was near its height.
- **Rule:** a missing control holds nothing (`heldCloud`). A measure that needs the same sky each run names `&cloud=0` itself; those that leaned on the fault now do.
- **Not a player's fault:** the control is read only on the debug door.
- Model: Claude Opus 5.6.
