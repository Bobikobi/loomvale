# Performance: keeping the frame inside 16.7 ms

60 frames a second is the minimum on every device, with no 30 fps fallback (DECISIONS 2026-12-16).
On 17.12.2026 the valley ran at about 30 fps on the build laptop: 36.5 ms of script a frame walking at
night in the camp, and about 20% of frames missed by day. Two studies of the code and the profiles found two
causes. Work was done in the wrong place: pixels were lit in JavaScript, each object had its own off-screen
pass, and every system walked the whole scene every frame. And no guard ran by itself: the frame gate was
run by hand, by day only, with its absolute bar off, and the budget table in VALLEY_CHARTER section 3
said NOT YET in every row. This page holds the rules that keep it from coming back. Every builder follows
it, and it applies in both doors (the pixel game and `/play3d/`). (The 3D door is locked, 2026-12-24: nothing there is owed.)

## 1. Where work belongs

Before adding a system, a layer or a pass, answer these four questions in the pull request:

| Question | The rule |
|---|---|
| CPU or GPU? | Anything per pixel (light, shade, masks, blends, tints) runs on the GPU. No per-pixel loop in JavaScript inside the frame. |
| Every frame or on change? | A value that depends only on the land, the hour's step or a placed piece is computed when that changes, or at build time. It is never recomputed every frame. |
| Its own pass or inside the object's draw? | An effect on one object is drawn in that object's own shader. It never gets a filter or a framebuffer of its own per sprite or per ground unit. |
| Main thread or off it? | Work that cannot be done on change goes to a worker (decode, shade bake). Slicing it across frames by a time budget is the last resort. |

Also:

- **Find actors through a registry.** One registry fed by add and remove events. A system never walks all the scene's children to find a few.
- **A steady frame allocates nothing.** Bytes allocated per frame are counted, with a bar.
- **Anything fixed is baked.** Build time is preferred over run time.

## 2. Budgets

- **The frame budget is VALLEY_CHARTER section 3, rows B6.1 to B6.8.** They sum to 16.7 ms.
- **A visual layer names its row.** A pull request that adds or changes a visual layer, or a per-frame system, names its B6 row and shows that row's cost before and after.
- **Background budgets are slices of 16.7 ms.** A background-work budget (a `*_BUDGET_MS` constant) is a slice of a 16.7 ms frame, never of a 33 ms one.
- **The speed lane owns the sum.** Each new pass, filter or canvas texture is listed in its pull request, and the speed lane reviews the total.
- **A new system declares its budget row before it lands.** Clothes, hunting, skills, moves and animations are all still to come, and each adds work to a frame that already carries the valley. The pull request names the row it spends (B6.1 to B6.8, or a new one it asks for), the ms it expects there, and the counters it will move (draws, binds, uploads, bytes allocated a frame). The counter gate (`pnpm counter:gate`, nightly on the laptop's GPU) then checks the counters against the baseline, and `pnpm speed:lines` checks the sum against two bars: the 60 line (main and GPU p90 under 16.7 ms, red when missed) and the 120 line (both under 8.3 ms, a warning until met), on every scene including `future-load`, the measuring scene that already carries a crowd of dressed people, wild creatures, the skill and fire effects and rain. A system whose row is missing is not read as free: the scene is where it is priced. Standing plants (bushes, heather, tufts, flower clusters) are counted per ground unit and never per plant, and no plant is its own game object (DECISIONS 2026-12-22, the speed desk): `pnpm feel:split --plan future --variants layered,plants-300` shows what 300 ordinary sprites cost there (the stand-ins only, it reads no real plant). A change that adds real plants is held to draws within +5 of develop's build at the same place, where about 300 of its plants stand in view, and its pull request gives both numbers.

## 3. Proof

- **Counters come first.** They are independent of the machine:
  - framebuffers created after warm-up (bar 0)
  - canvas uploads and their bytes
  - draw calls and texture binds
  - filters run
  - children walked
  - bytes allocated per frame
- **A millisecond number counts only on a quiet machine:**
  - load under 3
  - 3 runs
  - mains or battery written into the record

  Anything else is an indication, not proof.
- **A held layer must draw what play draws.** A `hold=` lever that only stops a layer (the wind) keeps the layer's cull, and whoever quotes a count names the layers its levers hide (the counter gate: the crowns' sun flecks under `wind`). Until 22.12 a held wind drew every bush mesh of the valley, 6 to 14 draws a frame that no player had (#1767).
- **A rise in a count is a cause to find, not a price to note.** The bush meshes' 93 draws were first written down as the meshes' own cost, then as the gate's fault. One frame's draw list, with and without them, showed 324 strips of the walls that the meshes had asked for (#1767).
- **`frame:gate` includes the night camp scene,** the slowest one, beside the noon town.
- **Pixel-equal at night needs the deterministic render mode.** A claim that a change draws the same picture at night counts only once `pixel:compare --control` reads 0 there.

## 4. Structure before slices

- **Structural items go first.** A mend worth under 0.3 ms waits while a structural item worth 1 ms or more is open.
- **A lit batch holds one texture pair.** Under the light each change of colour or relief sheet is a draw and two binds of its own, so pieces that stand in numbers share a sheet; a sheet for each kind of piece is paid at every change between them.
- **Name the function before the cause.** A cause is named from a profile's function-level split, never from a label: on 17.12 "pool key 19.8 ms" turned out to be 1 to 3 ms of keying and 13.4 ms of lighting.
- **The ceiling before the build.** What a frame saves when the part is removed whole is read first (`pnpm feel:split`, a profile, an entry of `DECISIONS.md`) and stands in the pull request as `Ceiling: <ms> <scene> from <where>`. No mend can save more than that.
- **The measured cost decides.** Before a speed mend is chosen, its row in the budget table and the largest open structural item are compared. The larger measured cost goes first.

## 5. Hot files

`game/src/scenes/world.ts` and `game/src/painted.ts` carry most collisions between streams. They are shared files in [PARALLEL.md](PARALLEL.md). Split them by system, with no change in behaviour, when a rewrite touches a block.

## 6. The speed and film tools

Each line is taken from the tool's own header. The other tools and their stages are in [AGENTS.md](../../AGENTS.md).

| Tool | Stage: when it runs |
|---|---|
| `pnpm clip:gate <clip.mp4> --meta <render meta> [--sheet <cells.png> --steps <log.json>]` | Before any clip or still of motion goes to the owner or a hub card: camera, scale and pace against the game's code, foot slip, facing, a comparison with today's game, size and length (the meta's fields are in the tool's header). Every meta says `sky` (what the page was asked for) or `studio` (no game page in it). A clip whose meta says `body: "none"` owes `figure_seen` (how much of her is seen, at moments through the clip) or `no_figure` with the reason, and a jump of the whole picture is named in `cuts`. A clip in which the figure walks but which is about something else (a mist, a light) names that, the clip of today's game beside it and both builds in `compare`; the gate then proves the walk sheets are develop's, and with the other clip's step log in `compare.steps` a shipped walk that is itself over the bar of `step-slip` is held to today's game. A figure's clip also names its cells (`--sheet`: a video's drop shadow left under the feet) and, seen from the side, the log of a 60 frames a second take (`--steps`: the drawing slides a planted foot at most 1 art px a stance; what a held picture adds is printed). From the front or back a walk's or run's sole may not keep its row while the ground passes (`foot-hold`, read from the cells); without them those lines fail. |
| `pnpm feel:record [--out FILE] [--dist DIR] [--runs N] [--scene NAME \| --entry [--hold LEVER] [--profile] [--line MS,MBIT]]` | `--entry` records the first seconds of a game from the page's first frame, a new one and a continued one, and names what each picture over 50 ms held (`tools/src/feel-entry.ts`); `--hold` records it with the game's own `?hold=` levers, `--profile` writes a `.cpuprofile` beside each log (from the title's first press), `--line 150,20` records the new game alone, as over a network (`tools/src/slow-line.ts`); without `--entry`: Records the real-time game-feel log (frames, her place, the keys) of the built game on a fixed 20 s valley route (`--scene`: another place and hour, `tools/src/feel-scenes.ts`: `town-noon` the default, `town-night`, `town-dusk` (17:00 falls in its leg, when the lamps first light the ground), `woods-torch-night`, `camp-night` (the camp ground at night, no fire yet), `meadow-wind`, `town-rain` (the town square at noon in the rain), the 60 s `cross-valley`; the log names its scene; `--clouds`, off by default, walks it under drifting clouds), the log `pnpm clip:gate --feel` reads. Stage: when a feel log is needed for a clip; the gate below runs it for you. One browser at a time, `E2E_GPU=1`; it records at any load, prints its counters (draw calls, texture binds, framebuffers made, uploads, bytes allocated a frame) and withholds its milliseconds above a 1-minute load of 3 (section 3); the night queue asks for a quiet run and is refused above 3 (exit 3). |
| `pnpm frame:gate --base <develop dist> --head <change dist> [--runs 3] [--scenes a,b] [--only-scenes]` | Records the route (each selected scene, judged one by one with a hitch line, the exit code the worst) alternately on both builds and fails when the change's median p90 or p99 frame is slower than develop's by more than the base's own spread (floors 1 and 2 ms). It adds scenes required by files changed against `origin/develop` and names the files for each addition. With `--only-scenes`, the first report line names any required scenes skipped. Stage: for a change that adds a drawn layer or a full-view pass, on one quiet night before it lands (after two nights with no verdict the owner decides); no other change waits for it ("Speed" under "How work moves" in [AGENTS.md](../../AGENTS.md)). Runs at any load: above a 1-minute load of 3 a run prints its counters and the gate withholds its milliseconds (exit 3, no verdict); refuses two builds that walked different ground. |
| `pnpm feel:split --plan split\|auto\|layers1\|layers2\|checks\|kept [--dist DIR] [--out DIR] [--runs 3] [--scenes a,b] [--variants x,y]`, `pnpm feel:split --report DIR` | Where a frame's time goes on this laptop's GPU: the recorder over a plan of variants of one scene, run round by round, one json a run (a run that exists is skipped, so a refused run is retaken by running again). `--plan split`: each layer held off by a `hold=` lever that removes it (`LEVERS` in `tools/src/feel-split.ts`), the canvas at half size, and a base; `--plan auto`: Auto's quality and cap against high with no cap, with vsync and without; `--plan layers1` and `layers2`: each layer or band that covers the view taken off alone (part 1: walls, foot row, night pools, ground at the camp, the meadow and the town; part 2: `fogflat`, the pool passes, the water and the fog), `--plan checks`: two levers that read zero on the painted land, once (needs a build with `game/src/hold-levers.ts`); `--plan kept`: the ceilings of a ground lit once and kept (`groundflat`) and of a bake of the still water's shader (`waterstale`) beside `nowater`, at the camp and the meadow; `--clock MHZ` voids a run whose GPU clock samples leave a clock the owner holds by more than 2%. `--report` ranks the layers by Mcycles saved (GPU ms x the sampled GPU clock: an estimate, about +-15%), beside the ms and the main-thread ms the lever also frees, and prints what no lever covers. Each run's json keeps the GPU clock's samples with their times (`clock`). `FEEL_GPU=draw` puts the GPU timer around the frame's drawing alone, without the main-thread time the timer around the whole step picks up after an upload; `FEEL_GPU=render` times the engine's render calls alone, which leaves out the still water's cells and the off-screen light. The whole step stays the default, and the bars rest on it. Stage: when a speed change must be put in order or its saving proved on the GPU; the browser is the measuring slot's, one at a time, `E2E_GPU=1`, a start gate of load under 3. |
| `Ceiling:` line in the pull request's body | Speed work (code under `game/src` on a `perf/` or `speed/` branch or under a title that says speed): before the mend is built, read what a frame saves when the part is removed whole (`pnpm feel:split`, a profile or a `DECISIONS.md` entry) and write `Ceiling: <ms> <scene> from <where>`. Under 0.3 ms it waits, unless it opens a structural item (section 4). CI gives a notice, not a red check. |
| `pnpm pixel:compare --a <dist> --b <dist> [--frames 30] [--scenes a,b,c] [--control \| --controls N] [--freeze] [--hold lever,...] [--max-load N]` | Before a speed change that "draws the same picture" lands: two builds on three scenes (town noon, town night, camp night with a fire) at a stepped frame clock, so the load of the machine does not matter; the report is the differing pixels per frame. Scenes a, b, w and n read 0 under `--freeze` (a and b: now and then up to 43 px against themselves, so use `--control`); scene c differs from itself on one or two frames of 6, by 9 to 171 px, so it needs `--control`. By name only: w, n (the lake) and mx, my (a walk, `--frames 75`, the grass's blades held off, so blades in a moving view are not covered; take `--controls 6`), and we (a walk to the lake after the hour has moved, `--frames 75`, `--freeze`, `--controls 6`: the lake comes into view on the way, and a run that shows no water is refused; it does NOT catch a shadow picture left behind on the card, `game/test/waterstill.test.ts` does). And mn (a walk past the town's lamps and back at night, `--frames 75`, `--freeze`, `--controls 6`: lights come into view and leave it, and a run in which none does is refused). The wild animals stand idle in a frozen run: a change to how they move is not covered. `--control` records A against itself three times and judges B per pixel against the pixels where A differs from itself. `--bisect` names the layer that still moves (exit 1 while one does). One browser at a time, `E2E_GPU=1`. |
| `pnpm counter:gate [--dist DIR] [--scenes a,b] [--frames 90] [--runs N] [--update]` | Counts what the game does a frame (draw calls, texture binds, framebuffers made) over a fixed number of frames a scene on a painted-on build under a stepped clock, and fails a counter that rose more than 10% (12% for the p90s) over `tools/counter-baseline.json`. Stage: nightly on this laptop's GPU, through the night queue (counters hold within 1% there; in CI's software GL they spread 4-9%, so it never blocks a pull request: DECISIONS 2026-12-19). A baseline is taken only on the GPU (`--update`). |
| `pnpm speed:lines [--dist DIR] [--scenes a,b\|all] [--runs 3] [--out DIR] [--any-load] [--pending]` | The two absolute speed bars, on every scene (`future-load` included: a crowd of dressed people, wild creatures, the skill and fire effects and rain, a measuring scene only), on this laptop's GPU: the 60 line (main-thread and GPU p90 under 16.7 ms, RED and exit 1 when missed) and the 120 line (both under 8.3 ms, a warning with the headroom until met), the hitch check and the counters beside. Stage: nightly, load 3 or under (above it the milliseconds are withheld and the run has no verdict, exit 3). |
| `pnpm night:history add --night DIR`, `pnpm night:history show SCENE` | `add` is the last step of `tools/nightly-speed.sh`: one row a scene a run (p90 of main thread and card, the counters, load, the build's commit) in one file in no public tree, and `history-report.md`: a rise over the last night with a verdict (more than 1 ms at p90, or a counter over the gate's tolerance), the commit range and its pull requests. A load over 3 is a gap; a changed scene definition or baseline starts a new series. Stage: nightly. |
