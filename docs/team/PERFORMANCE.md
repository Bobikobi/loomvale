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
