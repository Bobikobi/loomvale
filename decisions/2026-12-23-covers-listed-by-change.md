## 2026-12-23 ✅ What stands before a lit body is listed again only when something near it changed (track #1204)

- **Was:** each frame read every thing near every lit body again, moved or not: about 5,750 list entries and 2,254 scanned things a frame walking in the woods.
- **Now:** one table of the scene's things by place lives across frames (`cover-field.ts`). What stands near a body is compared once a gather, the rest a sixteenth at a time, and a list is made again only when its body moved or a change touches it. `hold=oldcovers` reads every near thing for every body: a judge of the picture, slower than the code before this, so time is measured against a build of develop.
- **Neither dropped try is this one:** 2026-12-18 kept strings and still read everything; 2026-12-20 shared a table within one frame only.
- **Judge:** `verifyCovers` scans the scene afresh in the same frame and compares each cover's key, picture, place and order. A still thing that jumps onto a body from far off in one frame would show up to 16 gathers late, and the judge counts it.
- **Owed:** the judge's 0 on both rig routes and the milliseconds in the game (0.5 walking, 0.3 standing, an estimate until timed).
- **Retry when:** `poolCasters` stays over 0.9 ms or the judge counts a difference: then this is taken out. Model: Claude Opus 5.6. Link: #1885.
