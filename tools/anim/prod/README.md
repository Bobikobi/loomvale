# Animation production route (lane #716, PixelLab main, GPT second)

Python 3 with numpy and Pillow only. Every tool takes its paths as arguments; nothing here knows a home folder, a token or a browser.
Pictures never enter git. The kept figures (`<kept>/<race>/<motion>-<view>/f0..f3.png`, 128 px frames) are read only: they are the keys of every
job and the measure of identity, size and ground row. Run `python3 tools/anim/prod/selftest.py` to see each gate read synthetic frames.

## The route, end to end

1. **Keys.** Copy kept frames into the job's folder. A motion that returns to its stance uses the kept stance (`idle-<view>/f0`) as first and last
   picture; a motion the kept set already holds (chop, fish-cast, punch, kick, jump) is chained from its own consecutive kept frames
   f0 > f1 > f2 > f3 > f0, one job per pair. The back view has only `idle-back`: those jobs start from the first frame alone.
2. **Spec.** `plspec.py` writes a PixelLab spec (recipe `keyframes`, animate-with-text-v3) from a jobs list: `first`, `last`, `frames`, `seed`, `action`.
   **Cost rule** (read from the ledger's before and after balance of 29 jobs, 14.11): a 128 px job costs `ceil(128*128*frames/65536)`
   generations: 4 frames 1, 6 and 8 frames 2, 12 frames 3, 16 frames 4. The art runner's own estimate (1 a job) undercounts, and its printed
   total is wrong whenever jobs run side by side; the server's balance is the truth. So: chains of four-frame jobs, one spec at a time, balance read
   before and after. A job gives frames+1 pictures; the last equals the last key, so a chain keeps pictures 0 to frames-1 of each job.
3. **Wording.** Pose only. Any tool or effect noun in the text, even in a "no ..." clause, brings the thing back: the trial and the first chains drew axes, rods,
   fishing lines, swooshes and a hit flash. The wording that stayed clean: the figure, the pose, "plain empty fists clasped", "sharp pixel edges, no motion blur,
   no trails, nothing else in the picture".
4. **Process.** `process.py` snaps every opaque pixel to the race's kept palette, re-snaps each frame by whole pixels to the kept ground row, and writes
   the frames, `preview.gif` and `clip.json` (the gate numbers). Declare by eye what is the motion: `--bend` (a crouch, a recoil, a reach, a bend),
   `--air` (airborne: exempt from the feet gate), `--effect` (a drawn flash: left out of gate c, written to the manifest), `--loop`, `--loop-from`,
   `--pingpong N` (a hold that loops: frames N.. then back). The first and last frame are always held to the stance height.
   `--gait walk|slow_walk|run|sneak` (side view) adds gate (g), `footspeed.py`: the planted foot must travel at least pace / 30 art px a pose (normal 5.9, slow walk 4.1, run 11.7, sneak 2.9: 64000 / the light step 364 ms = 175.8 art px/s, read from `content/core/params.json`, `test_footspeed.py` fails when they disagree), counted at the figure's size on the painted lands (50/67 of the sheet's), on the median step, on every step, with the longest step at most 2x the shortest, and with at most a third of the steps a held plant (`stall`). A drawn in-place cycle (PixelLab, 28.11) steps 4.5-4.7 and fails it. `python3 tools/anim/prod/test_footspeed.py` tests the gate.
5. **Eye.** `sheet.py` makes a numbered contact sheet beside the kept stance. Three yes or no per clip: the planted foot stays on its spot until it lifts;
   the weight moves with the planted foot; identity holds. `verdict.py` writes them and refuses "PASS (eye)" unless all are yes and no gate failed.
   Snapping to the palette hides a swoosh (white turns bone-coloured), so `clip.json` flags detached components and area spikes: look at those frames.
6. **Manifest and page.** `manifest.py SET OUT --parked parked.json --ledger ledger.jsonl` collects every clip (and the motions parked without a clip) into `manifest.json`, with the spend (the fall of the server balance from the first run's `before` to the last run's `after`; a clip's own `generations` is an estimate by the cost rule, so the clips' sum can differ from the spend); `buildpage.py` builds the one-screen
   moving page. The halo is the page's own layer behind the figure, with a switch: black for the skeleton from the owner GIFs' measured rule, white for the elf with
   the same numbers (borrowed, not judged), none for the human.

## Gates (numbers per clip go into the manifest)

(a) lowest-row spread <= 2 px after the whole-pixel re-snap, bob added <= 3 px, airborne frames exempt. (b) worst frame's mean Lab distance to the race's kept palette
<= 18. (c) height within 3 px of the kept stance on every upright frame, first and last at least; declared bend frames are the motion, lowest and highest height written.
(d) the eye, above. (e) a loop (guard, fell, quarry, fish, pickup): mean absolute difference last > first no larger than the largest step between neighbours.
(f) nothing drawn that the figure does not own: in a work motion such a frame is dropped or made again; in a fight motion a flash is written in the manifest's effects.
(h) holes: the keyed cell may not be see-through where the source cell has paint. `process.py --src-cells DIR` takes the source cells (the picture's own pixels, aligned to the
frames, `f*.png`, plus `plate.json` = `{"plate": [r, g, b]}`); per frame it counts the transparent pixels the body encloses whose source pixel is not the plate's own ground or its flat cast
shadow (chroma <= 9, lightness from 100 under to 28 over the plate). More than 0 in any frame is a FAIL (a near-white beard, bone or the white of an eye lost to a light-ground key).
Without `--src-cells` the gate reads n/a. The cutter that makes the cells keys by FLOOD (`groundcut.py`): ground is only what is joined to the picture's border through plate-like pixels
(lightness within the key's tolerance AND little chroma); an enclosed gap opens only when it is plate-flat and over 12 px. A lane's cutter (nb3measure.masks) calls
`groundcut.body_mask(rgb, blobs)` when `NB3_GROUND=flood`, and writes the source cell beside each keyed cell (the same box, reduced and stood by the same offsets).
`--head-check` (for idle, walking, standing figures, where the head is the top of the figure and nothing is lifted or carried) adds the head's enclosed dots: grey or white hair is the plate's own colour, so the flood cut leaves 1-3 px dots and bands of ground in the middle of it, and gate (h) called them explained because their source is plate-like (Maru from behind). `gates.head_pockets` counts the transparent pixels the body encloses (not 4-connected to the border) inside the head window (the hair and upper head, 16% of the height from the first opaque row of the body's central strip, between the hair's own edges). Ground open to the outside is never counted or filled, however thin the gap: a round crown, the notch at the ear and the gap to a staff stay as drawn. `groundcut.fill_head(cell, src, plate, paint)` fills them (a lane's cutter calls it beside `fill_enclosed`, after the reduction; the repo holds no cutter of its own, so a lane that does not call it fails gate (h) with the flag on): a pixel whose source is paint (an eye white the key took) takes the source's colour (`paint=False` from behind, where a dot is hair), plate-like hair takes its neighbours' median; and in the head window an opaque pixel more than 30 lighter than its source (the key's matte) goes back to the source's colour. `edgering.py DIR...` replaces the old pale-speck pass: an outermost pixel lighter than its inner neighbours by 40 or more takes their colour. Test: `python3 -I tools/anim/prod/test_holes.py`.
(j) stand: a figure standing still, read on the finished sprite: `sheet.py OUT.png DIR --stand front|left|back --face cool-eyes|sockets|none`. No loose piece, no light ground in the outermost two
pixels (`--light-edge` for white hair), no hole in the head; black pixels alone inside the body as a number, not a fail; two eyes and a mouth (`cool-eyes`: blue, grey or glowing; a brown eye is not read, use `none`), or two eye sockets with bone between them and ribs told apart (light bone and dark gap change places at least 3 times a column); the count of colours is a number, not a fail. A FAIL gives exit code 1 and the sheet is still written. It says the
parts are there, not that they are good: the eye still reads the sheet. Run it on the last picture, after the colours and the outline: on 19.12 a stand passed at the cut and lost its face later.
A clip gets three tries; then it is parked with its reason.

## Side jog: the finishing steps (`sidejog.py`)

A side move drawn as 12 cells on a rig (pose track: the near foot planted on poses 0-3, the far foot on 6-9, flight on 4, 5, 10, 11) goes through `process.py` and the
cutter first. Then `sidejog.py finish CELLS OUT --kit KITDIR --palette tools/src/kit/palette.ts --scale S` does what the first woman's jog needed by hand, so the next figure does not:
1. **Head fit.** S = the idle's head outline rows over the cell's, read at 12x with a ruler (idle 13, jog 15.3 gave 0.85; the smallest S whose placement still holds the gate bar was
   0.915, which is within one art px). The whole body goes with the head; a running body is lower by the crouch.
2. **Place.** One whole-pixel shift per cell, searched: every planted step at least gate (g)'s bar, one direction, spread at most 1.8, then least head and hip travel in body heights.
   Placing by the hip alone, or by the sole alone, each lost one of these.
3. **Colour by part, not by nearest colour.** The raw drawing has the top and the shorts in one grey-olive, so the kit step (`packclips.kit_frame`) alone sends both to the same brown. The
   top is the upper of the cell's two cloth blobs (the command stops if there are not two); the kit step runs without the top's colour in the palette, then the top's lighter 65 % take it
   (`--top-rgb`, the kit blue) and its darker 35 % keep the kit shade. The hair's shade colour is held to `--hair-share` of the hair pixels (the idle's), most-surrounded pixels first, so it
   stays strands and does not become a cap. `--no-kit` places and scales only (a race whose kit colours are not decided: the elf, the skeleton), `--top-rgb none --ramps A,B,C` names the race's own ramps.
**Part masks, recolour, placing bound** (19.12, the owner: the top's colour is free and a player may choose it later, so every finished sheet keeps its mask). `finish` writes `OUT/masks/fNN.png` and
`OUT/mask-sheet.png` (mode L, one index a pixel: 0 clear, 1 top, 2 shorts, 3 hair, 4 skin, 5 ink, 6 other). Told by colour when `--top-refs --shorts-refs --hair-refs --skin-refs` (r,g,b;r,g,b read off the
race's approved drawing) are given (the elf: olive top, brown shorts, blond hair), cleaned so each garment is one piece with no cloth in the head rows; without top and shorts references (the woman, whose raw top and shorts
are one grey-olive) by the two cloth blobs. `sidejog.py recolor CELLS OUT --masks DIR --map top=moss,shorts=wood,hair=linen,skin=skin --palette palette.ts` gives every part a core ramp (its pixels ranked by luminance and
spread over steps 1-5) or one colour (`top=93,97,119`: how a player's choice of top lands). `--cell-scale 2=0.957` gives a cell redrawn in another picture its own head fit (read crown to eye in both source pictures).
`--minimax --reach N` places by the larger of the head and hip travel and reports it against `--travel-max` (0.045, the manager's bound); the planted-foot steps sit within about 1 art px of gate (g)'s bar, so
placing alone cannot close a drift the drawn poses carry: the poses are redrawn.
`sidejog.py gate-g DIR [OUT.json]` reads gate (g) on the planted poses only and leaves out each run's wrap step (the last pose back to the first, about three strides; footspeed follows the
cycle round) by code, so the number in the clip's meta is the real steps. `sidejog.py audit CHARS_DIR [GLOB] --idle NAME` prints, for every sheet, the top colour's pixels a frame, the shorts'
main ramp and the hair's shade share beside the idle's, with FLAGs, among them NOT-HERS (hair-colour pixels over `--hair-max`, or no top colour: another body; the second yes of "valley-ready") (a proxy to read, not to obey). Judge colour from now on per part, not by a whole-figure number: the whole-figure
identity gate reads the raw "kept" drawing, which is not the colour the valley shows after the kit step. Test: `python3 -I tools/anim/prod/test_sidejog.py`.

## What the first full run showed (14.11, 284 of the 600 generations)

Front and back views: a motion that stays in the figure's own column (pick-up, fell, quarry, fish, hit, dodge) reads in one 8 frame stance-to-stance job.
A punch toward or away from the viewer does not (the arm goes overhead or a fist is drawn the size of the torso), and a guard from the front or back
often draws the hands overhead or the figure taller. Those cells are parked with their frames kept as FAIL rows. Any single job costs 2 generations (8 frames);
the dearer lines in the ledger are runs of many jobs side by side.

## Known trap

Pillow 12.1.1 on the lane's machine returns NULL from `Image.resize` with NEAREST. `gates.scale` enlarges by `np.repeat`; use it.

## Video take to grid (`video_cycle_grid.py`)

`video_cycle_grid.py TAKE.mp4 OUT.png --frames N --rows R --cols C (--start S --end E | --find [--minspan SEC])` samples N frames at even steps over one cycle of a motion-reference video, removes the lit disc and gold ring under the feet (below the ankle line only skin joined to the legs stays, with its ink rim), turns the dark video ground into the plain light plate (`--plate`, default 182,181,176) and lays the figures out as a grid for the grid cutter (`nb3cells.py`) and then `process.py`. `--find` picks the span whose last pose looks most like its first among spans that move. A front or back view can show one step as a whole cycle when both legs look alike: read the sheet and give `--start/--end` when it does. Test: `python3 -I tools/anim/prod/test_video_cycle_grid.py` (needs ffmpeg).
