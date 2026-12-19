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
`--head-check` (for idle, walking, standing figures, where the head is the top of the figure and nothing is lifted or carried) adds the head's pockets: a flood cut can leave NO enclosed hole in grey or white hair that is the plate's own colour, because the hair is joined to the outside by a thin gap (Maru from behind: a band 6 px wide). `gates.head_pockets` counts the transparent pixels a closing by 3 px fills inside the head window (the hair and upper head, 16% of the height from the first opaque row of the body's central strip), in pockets of 6 px or more, and every transparent pixel the hair encloses (the head's own 2-3 px notches at the ear and jaw are not counted); `groundcut.fill_head(cell)` closes them (a lane's cutter calls it beside `fill_enclosed`, after the reduction; the repo holds no cutter of its own, so a lane that does not call it fails gate (h) with the flag on), each pixel taking the median colour of its opaque neighbours. `edgering.py DIR...` replaces the old pale-speck pass: an outermost pixel lighter than its inner neighbours by 40 or more takes their colour. Test: `python3 -I tools/anim/prod/test_holes.py`.
A clip gets three tries; then it is parked with its reason.

## What the first full run showed (14.11, 284 of the 600 generations)

Front and back views: a motion that stays in the figure's own column (pick-up, fell, quarry, fish, hit, dodge) reads in one 8 frame stance-to-stance job.
A punch toward or away from the viewer does not (the arm goes overhead or a fist is drawn the size of the torso), and a guard from the front or back
often draws the hands overhead or the figure taller. Those cells are parked with their frames kept as FAIL rows. Any single job costs 2 generations (8 frames);
the dearer lines in the ledger are runs of many jobs side by side.

## Known trap

Pillow 12.1.1 on the lane's machine returns NULL from `Image.resize` with NEAREST. `gates.scale` enlarges by `np.repeat`; use it.
