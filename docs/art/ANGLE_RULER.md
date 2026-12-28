# The angle ruler

Tells the camera pitch a drawing was made at, from a flat round feature in it. Pitch is from the horizon: 0 level, 90 straight down.

## What it measures

A flat circle on the ground (a ring of stones, a pit, a disc) seen at pitch p is an ellipse whose short axis over long axis is sin(p). The ruler fits the ellipse to the opaque pixels and reads p. Checked on renders of known pitch (a stone ring at 15, 35, 50, 70) it read 20, 38, 51, 68: within 5 degrees, so the band is 6.

`pnpm valley:angles --measure <png> [--frames N]` reads one picture. `pnpm valley:angles` writes [the valley's index](../design/VALLEY_ANGLES.md): every sprite the valley shows, its class, and a reading only where the ruler can give one.

## What it does not measure

Anything with height or no round part: a tree, a rock, a box, a body. Their outline has no ground circle, and a tall rim reads up to about 14 degrees high. Those rows say `not measured`; the class (`tools/src/angles/classes.json`) is set by hand, never guessed from a fit.

Tried and dropped (evidence kept in the private research repo): a zero-shot orientation model, a silhouette-arc baseline, a vision-model judge, and a probe learned on pixelised renders. None held on this game's art.

## A video: `--video`

`pnpm valley:angles --video <clip> [--ring | --invert] [--init cx,cy,a,b] [--every N] [--json]` reads a clip. The alpha ruler cannot: every pixel of a video frame is opaque, so `--measure` answers the canvas's own ellipse (34.2 on every 640 x 360 frame, whatever it shows) and now says so. `--video` takes every 8th frame and fits an ellipse to the edge points in a band 0.9 to 1.1 of a start ellipse (Canny at 40 and 110 on the colour frame, two rounds of dropping points more than 1.6 px off the fit), keeps the frames with 40 or more points, a tilt under 6 degrees and a long axis within 30 percent of the clip's median, and prints the median pitch: `raw` (the number to compare with earlier readings) and `calibrated` (minus the method's own 1.2 degrees on a clean blurred ellipse). Code: `tools/src/angles/annulus.ts`, pure TypeScript on the frames ffmpeg decodes.

- The start ellipse is what the fit follows, and the output names it. `--ring`: the saturated bright ring (a glowing ring on a platform); default: the edge of the lit platform (`--invert`: a dark one); `--init`: by hand, in pixels of the frame. A platform with a side wall needs `--init` on its top face, or the start ellipse takes the wall's outline too.
- Checked on two real clips: a skeleton on a ring (31.1 raw, the OpenCV original 31.1) and a wolf (21.0 against 20.9).
- Known weak spot: a ring that is pale against its floor (the elf's) gives no clean edge. The tool then prints a warning ("the frames disagree" when the middle half spans more than 5 degrees, or fewer than half the frames kept) or, when the start ellipse is something else that is round and bright, a steady number that is not the ring's. On an elf clip it read 38.9 with a 27 to 45 spread, against a hand fit of about 31 (good to 2 degrees). Such a clip needs a hand fit: put the start ellipse on the ring with `--init`, and look at the frame.

## Test card for a generator

To learn what a generator drew when asked for 35 or 50 degrees, ask for a flat stone ring on bare ground (a plain disc works too), one object, nothing else, then run `--measure` on the result. A reading far from the asked angle is the generator's, not the ruler's, when `fit` is 0.9 or more and no warning prints.

## How a drawer holds the angle: it paints over our own render

Words do not carry an angle (DECISIONS 2026-12-07, three entries). A render does: **our own render at 30 degrees made the drawer hold the angle in 9 of 9 draws, SDXL 6 of 6 and Codex 3 of 3**, on a pit and a fire ring, 29.5 to 31.7 by the ruler after the import, fit 0.96 or more (DECISIONS 2026-12-22). For a round thing that lies on the ground:

1. Model it plainly in `tools/kit-gen/angle-ref/solids.py` at its final size in art pixels, render it at 30 and cut it to hard pixels with `flatten.py`. Its picture must read 28 to 34 before any draw. A one-pixel tip on the shape comes back in the drawing, so look at the shape's edge first.
2. Name the picture as `ref` with `"solid": true` in a `kit:gen` spec. The prompt then says to paint over the model and names no view. `style_refs` give the look.
3. Codex takes the shape in plain grey and gave the richer drawing. The Kaggle route starts from the picture's own pixels, so it keeps the grey as well: give it the shape with `tint`, in the sprite's own ramps.
4. `"own_colours": true` and `"dither": false` import a small dark piece in its own ramps, without a checker.

## An animal: paint over a grey model, then read its feet

A body has no flat round part, so the ruler cannot read it. Its feet can be read. Seen from 30 degrees, the far feet stand higher in the picture than the near ones by half the distance between left and right feet; seen level, all four stand on one row. Six side views drawn from words ("a camera a little above") all came back level: 0 rows apart.

1. `python3 tools/kit-gen/angle-ref/animals.py <folder>` makes the plain grey wolf and roe at their final size, seen at 30 degrees, and reads the disc under them (28 to 34 before any draw). A new animal is a new function there: its feet's distance and its parts.
2. The drawer paints over `big-NAME.png`. Its order says that two feet stand lower and two higher, by how many blocks, and that the light band along the back is the back seen from above.
3. `python3 tools/kit-gen/angle-ref/standing.py <drawing> <wolf|roe> <folder>/model.json` passes a drawing whose far feet stand higher by that half, within 1 pixel, front pair and hind pair each, and whose back's top is a band of its own. It reads side views facing left. It passed the two drawings picked on 2026-12-28 and failed the six level ones.

**The trap: the drawer copies the pose of the picture given for the look.** With a whole level wolf as the look it returned that wolf, level feet and all, although the model lay first and the order said not to take the legs. With only the head and squares of the fur colours as the look, both next draws held the model's feet. The roe held with a whole look picture in two of two, so the trap is not certain, but the head and the colours are enough.

## What `pnpm check` says

`pnpm check` prints one `!` line for every kit picture that is new or changed against the base, is classed `flat-round` in `classes.json` (a ring, a pit, a disc, a campfire) and reads outside the range with its band. It is a warning, never an error, and it runs the ruler only when such a picture changed (`tools/src/angles/outside.ts`). A new ring not yet classed is not judged: it shows as unclassified in the index until someone classes it. None of the valley's flat round pictures reads outside since 2026-12-22 (the pit 30.9 and inside; campfire_lit 23.4 and campfire_unlit 20.9, near); `tools/test/angles-outside.test.ts` pins them.

## The range

The game's camera is 30 degrees, one number for the ground and for what stands on it: the owner's decision of 2026-12-07 (DECISIONS). `tools/src/angles/range.json` holds the accepted range, 24 to 36: 30 with the ruler's own band of 6. The figures' Blender camera (35, `tools/anim/anim.json`) is inside it. A reading is `inside` when it is in the range, `near` when only its band reaches it and `outside` when not even the band does; `outside` is the blatant case.

Only the ground is compressed by the camera: a circle lying on it reads short over long = sin 30 = 0.50. What stands (walls, trunks, posts, props, figures, animals) is drawn at full height, never shortened by the cosine of the camera (0.866 at 30), on the square tile grid the engine uses for both axes: the owner's decision of 2026-12-12 (DECISIONS). The figures' Blender camera (35) shortens uprights to 0.82 in a render; a figure's height is set by its sheet (67 art px, DECISIONS 2026-12-07), not by that camera.

## The head as a second cue (a clue, not a measure)

A figure has no flat round part, but its head shows the camera: low, the face is whole and the top of the head is a thin band of hair; higher, the crown and the parting show and the face is shortened. The owner reports that a figure session rejected many drafts because the face and the hair did not fit the camera angle; that session's notes were not found when this was written, so its rules are not copied here. The audit of DECISIONS 2026-11-04 (`docs/design/FOUNDATIONS_ALIGNMENT.md`) used the same cue, head share and crown visibility against a body rendered at 20, 35, 50 and 65 degrees, and read 20 to 25 degrees in three reference games and about 45 in a fourth. The ruler read floor discs of that fourth game at 53, so the two methods disagree by 8 degrees there; the head method has no ground truth, and neither number is final.

PixelLab ring test (DECISIONS 2026-12-06): all three figures were drawn from behind although the wording said "facing the viewer", with crown and parting in view. A drawn figure's head must be checked against the camera by eye as well as the ring by the ruler.

How the figure routes hold the camera today (read from the figure-B walk's Gemini prompts and the player-eye prompts, 06.12): the free route attaches the standing key figure and asks for "the same slightly raised front angle", never a number of degrees; PixelLab's animate route takes the key frame plus the word `low top-down`; the player-eye judge is told not to count a difference of angle as a fault. So no gate on the figure routes checks the camera: the key frame sets it, and a face or hair that does not fit it is caught only by a person looking.

## The ground numbers the game draws today

Read on 06.12 from the code and the kit; the ratio is height over width of a flat circle on the ground, the pitch is its asin.

| what | where | ratio | pitch |
|---|---|---|---|
| the sink ring on water | `SQUASH` in `game/src/ring.ts` | 0.50 | 30 |
| the shade under a crown | `shadeBox` in `game/src/painted-woods.ts` (0.62 over 1.25) | 0.50 | 30 |
| the light pool of a lamp and a fire | `POOL_RADIUS` in `game/src/light.ts` | 1.00 | 90 |
| the unlit campfire's stone ring | `core/props/campfire_unlit` | 0.36 | 20.9 (52 until 20.12) |
| the hazard pit | `core/props/hazard_pit` | 0.51 | 30.9 (67 until 22.12) |
| a drawer asked for `low top-down` | the ring test | 0.34 to 0.54 | 20 to 33 |
| two reference games, a floor disc set and a campfire ring | private research | 0.80 | 53 |

On 06.12 the ground had four numbers at once in one frame: a fire's round pool lay round a ring at 52 degrees, beside a tree's shade at 30. Bodies are a separate matter: in this kind of picture the ground is often seen from higher than the things that stand on it. The owner settled the game's number on 2026-12-07 (DECISIONS, "The game's camera is 30 degrees", #1169): one number, 30, for the ground and for what stands on it, with 24 to 36 as the range. The figures' Blender camera stays 35 (`tools/anim/anim.json`), inside that range. `tools/src/angles/range.json` holds the range and is no longer provisional.

## How each kind of thing is held to the camera

Counts are the valley's, from `docs/design/VALLEY_ANGLES.md` (57 sprites, 275 placements).

| family | classes | sprites (placements) | what holds it |
|---|---|---|---|
| lies flat on the ground | flat-round, flat-ground | 5 (31) | the ground number; the ruler reads the round ones |
| stands, with a round or boxy part | upright-solid, boxy | 10 (18) | the top's ellipse or the top face against the front, marked by hand; not built |
| bodies | figure-or-animal | 8 (48) | the approved key frame of its view; no number |
| organic shapes | upright-organic, lump | 29 (172) | nothing in the outline; only a known flat disc drawn under it when it is made |
| outside the world's camera | item-icon, effect | 5 (6) | exempt |

Six placements in ten are organic shapes that can never be measured after the fact. A pattern is therefore kept when a picture is made: the object is asked for standing on a flat round disc, the disc is read with `--measure`, and the disc is cut away. Tried on three figures only (the ring test); not yet tried on the free drawers.
