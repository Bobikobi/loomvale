/**
 * A character clip is played by name (#742): the kit lists its sheets by verb, race, view and optional look.
 * Nothing here draws. The kernel decides when a strike lands and how long an action takes, and a clip's length never
 * changes an outcome, a duration or a reward. The lookup and frame rules can be tested without a scene (game/test/clips.test.ts).
 *
 * One rule for every verb: a clip starts at its first frame, shows each frame for its own `frame_ms`, and
 *  - while an action that has a length (felling, quarrying, digging: the kernel's `busy` ms) is under way it loops, and the
 *    action's end cuts it, so a clip longer than its action is cut and a shorter one repeats, as a swing repeats;
 *  - an action with no length of its own (a fight outcome) plays the clip once.
 * With no clip for a verb, race and view the figure keeps today's walk sheet or code-drawn motion.
 */
import type { Gait, SpriteInfo, WorkKind } from '@game/kernel';
import type { ClipInfo, CreatureClipInfo } from '@game/schema';
import type { Dir } from './input';
import { agrees, type Facing8 } from './walking';

export type ClipVerb = ClipInfo['verb'];
export type ClipView = ClipInfo['view'];
export type FigureClipView = ClipView | 'down_left' | 'up_left';

/** Remove a verb when its first playback path is wired. The full kit is still assembled and checked. */
export const DEFERRED_CLIPS: ReadonlyMap<ClipVerb, string> = new Map([
  ['hit_heavy', 'Start on a heavy blow that lands on the player.'],
  ['hit_behind', 'Start on a blow that lands from behind the player.'],
  ['down', 'Start on a knockdown when the player falls and can get back up.'],
]);

const warnedDeferredClips = new Set<ClipVerb>();

/** The kernel's sprite entry with the clip the assembler lets ride on it (tools/src/assemble.ts); the kernel's own type does not name it. */
/** `whole`: the sheet carries its own head travel (no code bob) and one swing of a work clip fills the kernel's swing (small-figure.ts). `stance`: see `Stance`. */
export type ClipSprite = SpriteInfo & { clip?: Omit<ClipInfo, 'view'> & { view: FigureClipView }; whole?: true; stance?: Stance };
export type ClipSprites = Readonly<Record<string, ClipSprite>>;

/**
 * A creature's drawn sheets (#847): the kit names a sheet per creature, verb and view in `creature_clip`, and the creature's fallback
 * still names the creature in `still_of`. The assembler lets both ride on the sprite entry; the kernel's own type does not name them.
 */
export type CreatureSprite = SpriteInfo & { creature_clip?: CreatureClipInfo; still_of?: string };
export type CreatureSprites = Readonly<Record<string, CreatureSprite>>;

type ViewFlip<View> = Readonly<{ view: View; flip: boolean }>;
const VIEWS = {
  down: { view: 'front', flip: false },
  up: { view: 'back', flip: false },
  left: { view: 'left', flip: false },
  right: { view: 'left', flip: true },
  down_left: { view: 'down_left', flip: false },
  down_right: { view: 'down_left', flip: true },
  up_left: { view: 'up_left', flip: false },
  up_right: { view: 'up_left', flip: true },
} as const satisfies Record<Facing8, ViewFlip<FigureClipView>>;

/** The drawn view and its flip. The right side and both right diagonals mirror the left sheets. */
export function viewOf(dir: Dir): ViewFlip<ClipView>;
export function viewOf(dir: Facing8): ViewFlip<FigureClipView>;
export function viewOf(dir: Facing8): ViewFlip<FigureClipView> {
  return VIEWS[dir];
}

/** What the screen shows of a clip: the sheet, whether it is flipped, and the clip's own numbers. */
export interface Found {
  key: string;
  flip: boolean;
  frames: number;
  frame_ms: number;
  /** First frames played only on entry to painted rest. */
  lead?: number;
  anchor: readonly [number, number];
  /** The clip's fit as a share (its `fit_permille` over 1000, 1 when it has none). */
  fit: number;
  /** Art pixels walked per pose at the clip's display fit. */
  poseTravel?: number;
  /** The shortest a pose of this sheet stays on screen, ms; a sheet that names none keeps `MIN_POSE_HOLD_MS`. */
  holdMs?: number;
  /** Where the drawn hand is at the start of each frame, from the first (sheet pixels), when the clip says: what the figure holds is laid there. */
  hand?: readonly (readonly [number, number])[];
  /** The frames in which the body hides the hand, and what it holds with it. */
  handHidden?: readonly number[];
  /** The lean and layer that go with each `hand` point in a work clip. */
  handTool?: ReadonlyArray<readonly [number, 'front' | 'behind']>;
}

/** The drawings of a walk sheet in which a foot stands on the ground: the first of each step, and how many follow on with it. */
export interface Stance { lands: readonly number[]; poses: number }

const lookup = (verb: string, race: string, view: string, lookSprite = ''): string => `${verb}|${race}|${view}|${lookSprite}`;

const figureLookup = (verb: ClipVerb, race: string, lookSprite = ''): string => `${verb}|${race}|${lookSprite}`;
type ViewKeys = Partial<Record<FigureClipView, readonly string[]>>;
const indexes = new WeakMap<object, ReadonlyMap<string, ViewKeys>>();

/** Group views under the same verb, race and look so a missing diagonal uses the same index lookup. */
function indexOf(sprites: ClipSprites): ReadonlyMap<string, ViewKeys> {
  let index = indexes.get(sprites);
  if (!index) {
    // one key per take: two sheets of the same take (a kit listing a clip twice, a test adding its own) keep the later one, as the lookup always did
    const found = new Map<string, Map<FigureClipView, Map<number, string>>>();
    for (const [key, info] of Object.entries(sprites)) {
      const c = info.clip;
      if (!c) continue;
      const at = figureLookup(c.verb, c.race, c.look_sprite);
      const views = found.get(at) ?? new Map<FigureClipView, Map<number, string>>();
      const takes = views.get(c.view) ?? new Map<number, string>();
      takes.set(c.take ?? 1, key);
      views.set(c.view, takes);
      found.set(at, views);
    }
    const built = new Map<string, ViewKeys>();
    for (const [at, views] of found) {
      const keys: ViewKeys = {};
      for (const [view, takes] of views) keys[view] = [...takes].sort((a, b) => a[0] - b[0]).map(([, key]) => key);
      built.set(at, keys);
    }
    indexes.set(sprites, (index = built));
  }
  return index;
}

/**
 * The sprites the game loads before it starts: every sheet but the clips'. The world loads the playable clips of the player's race
 * once it knows the race (`raceClips`).
 */
export function bootSprites(sprites: ClipSprites): [string, ClipSprite][] {
  return Object.entries(sprites).filter(([, info]) => info.clip === undefined);
}

/** The playable clip sheets of one race, by key: what the world fetches when a character of that race wakes. */
export function raceClips(sprites: ClipSprites, race: string): [string, ClipSprite][] {
  return Object.entries(sprites).filter(([, { clip }]) => clip?.race === race && !DEFERRED_CLIPS.has(clip.verb));
}

/** Resolve a clip for playback. A deferred verb has no texture, even if the kit describes its sheet. */
export function clipFor(sprites: ClipSprites, verb: ClipVerb, race: string, dir: Dir, roll = 0, lookSprite?: string, drawn?: Facing8): Found | undefined {
  const when = DEFERRED_CLIPS.get(verb);
  if (when === undefined) return kitClipFor(sprites, verb, race, dir, roll, lookSprite, drawn);
  const message = `Cannot play deferred figure clip "${verb}". ${when} Remove it from DEFERRED_CLIPS when wiring its caller.`;
  if (import.meta.env.MODE === 'test') throw new Error(message);
  if (!warnedDeferredClips.has(verb)) {
    warnedDeferredClips.add(verb);
    console.warn(message);
  }
  return undefined;
}

/**
 * Look up kit metadata, including deferred clips, for tests that check the art. A clip may have
 * several takes (near-identical drawings kept for variety, `take` on the kit's clip); `roll`, a number from 0 up to 1 (not 1), picks
 * among them, so a caller that plays a clip once asks with `Math.random()` and a caller that draws a clip's frames every frame keeps the
 * default 0, the first take, and never flickers between takes. The look matches exactly, including when left out.
 */
export function kitClipFor(sprites: ClipSprites, verb: ClipVerb, race: string, dir: Dir, roll = 0, lookSprite?: string, drawn?: Facing8): Found | undefined {
  const views = indexOf(sprites).get(figureLookup(verb, race, lookSprite));
  if (!views) return undefined;
  let facing = drawn !== undefined && agrees(drawn, dir) ? viewOf(drawn) : viewOf(dir);
  let keys = views[facing.view];
  if (!keys && (facing.view === 'down_left' || facing.view === 'up_left')) {
    facing = viewOf(dir);
    keys = views[facing.view];
  }
  if (!keys) return undefined;
  const { flip } = facing;
  const key = keys[Math.min(keys.length - 1, Math.max(0, Math.floor(roll * keys.length)))]!;
  const info = sprites[key];
  if (!info?.clip) return undefined;
  const fit = (info.clip.fit_permille ?? 1000) / 1000;
  const { travel_mpx, hold_ms, hand, hand_hidden, hand_tool, frame_ms, anchor, lead } = info.clip;
  return { key, flip, frames: info.frames, frame_ms, anchor, fit, ...(lead === undefined ? {} : { lead }),
    ...(travel_mpx === undefined ? {} : { poseTravel: travel_mpx * fit / 1000 }), ...(hold_ms === undefined ? {} : { holdMs: hold_ms }), ...(hand ? { hand } : {}), ...(hand_hidden ? { handHidden: hand_hidden } : {}), ...(hand_tool ? { handTool: hand_tool } : {}) };
}

/**
 * Where the drawn hand is `elapsed` ms into the clip, in sheet pixels: the point of the frame that shows. The drawing stands still for the whole of a frame, so what the hand
 * holds stands with it: gliding toward the next point took a torch off a hand still hanging down. Past the last point it stays on it. Nothing when the clip names no hand (or
 * it is not begun).
 */
export function handAt(found: Pick<Found, 'hand' | 'frame_ms'>, elapsed: number): readonly [number, number] | undefined {
  const pts = found.hand;
  if (!pts || pts.length === 0 || !(found.frame_ms > 0) || !(elapsed >= 0)) return undefined;
  return pts[Math.min(pts.length - 1, Math.floor(elapsed / found.frame_ms))]!;
}

/** Whether the body hides the hand in the frame that shows `elapsed` ms into the clip. */
export function handHiddenAt(found: Pick<Found, 'handHidden' | 'frame_ms'>, elapsed: number): boolean {
  return found.handHidden?.includes(Math.floor(elapsed / found.frame_ms)) ?? false;
}

export interface ToolHand {
  point: [number, number];
  angle: number;
  layer: 'front' | 'behind';
}

/**
 * The hand that holds a work tool: the point, the lean and the layer of the frame that shows, held until the next frame. A thrown or carried stone glides
 * between the points (`handAt`); a tool in a drawn fist may not, or it leaves the fist while the drawing stands still (67 screen px on a 100 ms frame).
 */
export function toolHandAt(found: Found, elapsed: number, loop: boolean, into?: ToolHand): ToolHand | undefined {
  const track = found.handTool;
  const points = found.hand;
  if (!track || track.length !== found.frames || points?.length !== found.frames || !(elapsed >= 0) || !(found.frame_ms > 0)) return undefined;
  const age = elapsed / found.frame_ms;
  const frame = Math.floor(loop ? age % found.frames : Math.min(age, found.frames - 1));
  const [angle, layer] = track[frame]!;
  const hand: ToolHand = into ?? { point: [0, 0], angle: 0, layer };
  hand.point[0] = points[frame]![0];
  hand.point[1] = points[frame]![1];
  hand.angle = angle;
  hand.layer = layer;
  return hand;
}

/** A figure's image as the world draws it: its place, origin and scale, the frame's size, and whether the sheet is drawn flipped. */
export interface DrawnFigure {
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  /** the frame's size in sheet pixels */
  w: number;
  h: number;
  flip: boolean;
}

/**
 * Where a point of the drawn frame (sheet pixels) is in the world: Phaser puts a flipped frame's pixel `px` at the origin less its
 * distance from the origin, so a figure facing right has its hand the left sheet's mirrored about the body.
 */
export function handWorld(fig: DrawnFigure, point: readonly [number, number]): { x: number; y: number } {
  const dx = point[0] - fig.originX * fig.w;
  return { x: fig.x + (fig.flip ? -dx : dx) * Math.abs(fig.scaleX), y: fig.y + (point[1] - fig.originY * fig.h) * Math.abs(fig.scaleY) };
}

/** Phaser flips a regular frame about its centre. A negative tool X scale then mirrors the picture about its own grip. */
export function toolPlacement(
  body: Omit<DrawnFigure, 'w' | 'h' | 'flip'> & { frame: { realWidth: number; realHeight: number }; flipX: boolean; depth: number },
  hand: ToolHand, restAngle: number, at = { x: 0, y: 0, angle: 0, depth: 0, mirror: 1 },
) {
  const { realWidth: w, realHeight: h } = body.frame;
  const px = body.flipX ? w - hand.point[0] : hand.point[0];
  at.x = body.x + (px - body.originX * w) * Math.abs(body.scaleX);
  at.y = body.y + (hand.point[1] - body.originY * h) * Math.abs(body.scaleY);
  at.mirror = body.flipX ? -1 : 1;
  at.angle = (hand.angle - restAngle) * at.mirror;
  // in front it is over the grass that covers the feet too (painted-threads.ts overFeet, 0.001)
  at.depth = body.depth + (hand.layer === 'front' ? 0.0015 : -0.001);
  return at;
}

/**
 * The frame shown `elapsed` ms after the clip started, or nothing once it is over. With `lasts` (the action's own length in
 * ms) the clip loops until the action ends and is cut there; without it the clip plays once. With `stretch` too, the clip plays once
 * across `lasts`.
 */
export function clipFrame(elapsed: number, frames: number, frameMs: number, lasts?: number, stretch = false): number | undefined {
  if (!(frames > 0) || !(frameMs > 0) || elapsed < 0) return undefined;
  // a clip that is the whole of the action (the lift) is spread over `lasts`, its last frame ending with it, however long the kernel says
  if (stretch && lasts !== undefined && lasts > 0) return elapsed < lasts ? Math.min(frames - 1, Math.floor((elapsed * frames) / lasts)) : undefined;
  const n = Math.floor(elapsed / frameMs);
  if (lasts === undefined) return n < frames ? n : undefined;
  return elapsed < lasts ? n % frames : undefined;
}

/**
 * The run clip is a loop of poses drawn for the distance of one cycle, not for a time: the frame shown is the nearest below the distance
 * the feet have gone (`walked`, art pixels), so the legs never skate and a figure that slows or stops holds its pose. How far a run cycle
 * reaches is a number read off the picture by eye (the stride is not measurable on a drawn run: no planted foot): the walk sheet's own cycle
 * times `RUN_CYCLE_OVER_WALK`, or `RUN_CYCLE_FALLBACK_PX` for a walk with no stride; the owner judges it on the live site.
 */
export const RUN_CYCLE_OVER_WALK = 1.7;
export const RUN_CYCLE_FALLBACK_PX = 320;
/** The sneak clip is the same kind of loop (6 poses of a low creep): a cycle shorter than the walk's, read off the picture by eye. */
export const SNEAK_CYCLE_OVER_WALK = 0.7;

/** The run is twice the walk's pace (`gait.run_div` 2): a run with no sheet of its own lays the jog's poses by half the distance walked, so they come at the jog's rate. */
const JOG_RATE_IN_RUN = 0.5;

/**
 * The sheet each gait is drawn from. The slow walk is on the jog's for now (2026-12-26): the human's own slow walk sheet takes 9.6 short steps a second at that pace. A figure with a new
 * slow walk of its own: set this row's `slow_walk` back to 'slow_walk', and nothing else.
 */
const gaitVerb: Record<Gait, ClipVerb> = { walk: 'jog', slow_walk: 'jog', run: 'run', sneak: 'sneak' };
export const GAIT_VERB: Readonly<Record<Gait, ClipVerb>> = gaitVerb;
const SHOWN_GAITS: Set<string> = new Set(Object.values(GAIT_VERB));
const GAIT_VERBS: ReadonlySet<string> = new Set([...SHOWN_GAITS, 'slow_walk']);

/** The slow walk is drawn from its own sheet from here on: a figure that brings one (small-figure.ts). */
export function showOwnSlowWalk(): void {
  gaitVerb.slow_walk = 'slow_walk';
  SHOWN_GAITS.add('slow_walk');
}

/** Whether a sprite's sheet is one she walks by (jog, slow walk, run, sneak), of any race and view, the torch's copy too, also while no gait shows it (`GAIT_VERB`). */
export function isGaitSheet(info: ClipSprite | undefined): boolean {
  return info?.clip !== undefined && GAIT_VERBS.has(info.clip.verb);
}

/** Whether a gait is drawn from this sheet now: the ones worth reading and fetching ahead. */
export function isShownGait(info: ClipSprite | undefined): boolean {
  return info?.clip !== undefined && SHOWN_GAITS.has(info.clip.verb);
}

/** What must answer in her first moments, in this order: the run, the jump, and a blow she takes, which nobody presses and so nothing would bring forward. */
const FIRST: readonly ClipVerb[] = ['run', 'jump', 'hit'];

/** A race's clip sheets in the order they are fetched while she plays: `FIRST`, the other gaits, the `rest`, its last the gait sheets nothing is drawn from (`GAIT_VERB`). */
export function clipsInTurn(clips: readonly [string, ClipSprite][]): Record<'first' | 'gaits' | 'rest', [string, ClipSprite][]> {
  const first = FIRST.flatMap((verb) => clips.filter(([, info]) => info.clip?.verb === verb));
  const later = clips.filter(([, info]) => !info.clip || !FIRST.includes(info.clip.verb));
  const work = later.filter(([, info]) => !isGaitSheet(info));
  return { first, gaits: later.filter(([, info]) => isShownGait(info)), rest: [...work, ...later.filter(([, info]) => isGaitSheet(info) && !isShownGait(info))] };
}

/**
 * How much further apart the walk's poses are laid than the clip's measured stride (walk-feel-mends, track #1418, DECISIONS 2026-12-16). The pose is the nearest to the distance
 * walked, so the legs never skate. At 50 art px the side jog lays a pose for 10.3 art px and the planted foot sweeps 10.4 between its stance poses (read from the sole pixels of
 * human_jog_left, cells 0 to 1 and 2 to 3), at 175.8 art px a second (3.5 body heights): 6.5 steps a second, busier than any reference. Laid 1.08 further apart a pose covers 11.1 art
 * px, the cadence is 6.0 steps a second and the planted foot is 6% slow against the ground, inside the 10% slip bar of `pnpm clip:gate` (the study's 4.0-4.3 steps a second needs a
 * stride the sheets do not draw: it would slide the foot 32%, and waits for the art). `?walk=old` lays them at 1.
 */
export const WALK_POSE_STRETCH = 1.08;

/** The shortest a walk pose stays on screen, ms (walk-feel-mends: "no pose held under 33 ms"; two 60 Hz frames, tools/anim/anim.json `poses_per_s_max` 30), for every sheet that names no `hold_ms` of its own. */
export const MIN_POSE_HOLD_MS = 33;

/** The pose last shown on a walking figure: its sheet, its frame, and the scene time it appeared. */
export interface PoseSeen {
  key: string;
  frame: number;
  at: number;
}

/**
 * The pose to show now, and what to remember. The pose is the one for the distance walked; a frame that comes late carries the body several poses on, and the next frame's pose
 * then follows it a frame later, so a pose was on screen for one frame (16 ms). A pose that has not been on screen the sheet's hold (`holdMs`, else `MIN_POSE_HOLD_MS`) yet stays, and the pose for the distance
 * shows from the next frame on: at the pace's own rate a pose lasts about 63 ms, so this only acts after a hitch.
 */
export function holdPose(seen: PoseSeen | undefined, found: { key: string; frame: number; holdMs?: number }, now: number, minMs = found.holdMs ?? MIN_POSE_HOLD_MS): { frame: number; seen: PoseSeen } {
  if (seen && seen.key === found.key && seen.frame !== found.frame && now - seen.at < minMs) return { frame: seen.frame, seen };
  if (seen && seen.key === found.key && seen.frame === found.frame) return { frame: found.frame, seen };
  return { frame: found.frame, seen: { key: found.key, frame: found.frame, at: now } };
}

/** The walk drawing last shown, counted on from cycle to cycle (`pose`), the way walked then (art px), and the drawing and place its foot landed at. */
export interface StepSeen { key: string; pose: number; walked: number; land?: { pose: number; walked: number; end: number } }

/** Where in the way between two drawings the next one of a standing foot comes up: a little before the middle, so at 60 frames a second the fourth is followed by the lift and not held. */
const STANCE_EARLY = 0.6;

/**
 * The drawing of a walk whose sheet names its standing ones (`Stance`). By the distance alone a screen that shows nearly one drawing a frame holds every seventh for a second frame, and
 * where that falls on a standing foot the body carries it along. Here the drawings of a standing foot are counted from where it landed and the drawing that is held is one with the foot in the air. On a screen
 * with two frames or more a drawing the distance alone already holds the foot best, and it stays. Never a drawing back.
 */
export function stepPose(seen: StepSeen | undefined, key: string, stance: Stance, travel: number, frames: number, walked: number): { frame: number; seen: StepSeen } {
  const floor = Math.floor(Math.max(0, walked) / travel);
  const by = seen && seen.key === key ? walked - seen.walked : -1;
  // another sheet, a new walk, or so long a frame that a whole step went by
  if (!seen || by < 0 || by > (travel * frames) / 2) return landed(key, stance, frames, floor, walked);
  let pose = Math.max(floor, seen.pose);
  const { land } = seen;
  if (land && seen.pose < land.end && by > travel / 2) pose = Math.max(seen.pose, Math.min(land.end, land.pose + Math.floor((walked - land.walked) / travel + STANCE_EARLY)));
  if (pose === seen.pose) return { frame: pose % frames, seen: { ...seen, walked } };
  if (land && pose < land.end) return { frame: pose % frames, seen: { key, pose, walked, land } };
  return landed(key, stance, frames, pose, walked);
}

function landed(key: string, { lands, poses }: Stance, frames: number, pose: number, walked: number): { frame: number; seen: StepSeen } {
  const frame = pose % frames;
  const at = lands.find((first) => frame >= first && frame < first + poses);
  return { frame, seen: { key, pose, walked, ...(at === undefined ? {} : { land: { pose, walked, end: pose - frame + at + poses } }) } };
}

/**
 * The gait's sheet and pose at the distance actually walked. Old run and sneak sheets use their estimated stride. A gait with no sheet of its
 * own for this race and view (the elf's and skeleton's slow walk, sneak, and a run from a view not drawn) takes the normal pace's poses by the
 * distance walked, so the body stays the race's base body B and does not swap to the retired walk sheet while it moves (DECISIONS 2026-12-07).
 * `cycle`: the art px walked while the sheet goes round once, two steps of the drawn legs, the first foot down at its start.
 */
export function gaitPose(sprites: ClipSprites, gait: Gait, race: string, dir: Dir, walked: number, walkCycle?: number, stretch = WALK_POSE_STRETCH, drawn?: Facing8): (Found & { frame: number; cycle: number }) | undefined {
  const own = clipFor(sprites, GAIT_VERB[gait], race, dir, 0, undefined, drawn);
  const base = own ?? (gait === 'walk' ? undefined : clipFor(sprites, GAIT_VERB.walk, race, dir, 0, undefined, drawn));
  if (!base) return undefined;
  // the jog sheet's poses are laid a little further apart than the foot's measured sweep (`WALK_POSE_STRETCH`), at the normal pace and the slow walk alike: one cycle, so Shift never jumps the legs. A run and a sneak on it are not touched
  const walks = gait === 'walk' || (gait === 'slow_walk' && sprites[base.key]?.clip?.verb === GAIT_VERB.walk);
  const found = walks && base.poseTravel !== undefined && stretch !== 1 ? { ...base, poseTravel: base.poseTravel * stretch } : base;
  // a run on the jog's poses plays them at the jog's own rate (half the distance), not at twice the poses a second the gate measured for the jog
  if (found.poseTravel !== undefined) {
    const cycle = (found.poseTravel * found.frames) / (own || gait !== 'run' ? 1 : JOG_RATE_IN_RUN);
    return { ...found, cycle, frame: runFrame(walked, cycle, found.frames) };
  }
  if (gait !== 'run' && gait !== 'sneak') return undefined;
  const overWalk = gait === 'run' ? RUN_CYCLE_OVER_WALK : SNEAK_CYCLE_OVER_WALK;
  const cycle = (walkCycle ?? RUN_CYCLE_FALLBACK_PX / RUN_CYCLE_OVER_WALK) * overWalk;
  return { ...found, cycle, frame: runFrame(walked, cycle, found.frames) };
}

/** Whether a race goes the calm way: it has a slow walk drawn from every side, also while that sheet is not the one shown (`GAIT_VERB`). */
export function hasCalmWalk(sprites: ClipSprites, race: string): boolean {
  return (['left', 'down', 'up'] as const).every((dir) => clipFor(sprites, 'slow_walk', race, dir) !== undefined);
}

/** The race's sheets whose pose is laid by the distance walked, with their frame counts: those a stop reads the contact cells of (walk-contacts.ts). */
export function gaitSheets(sprites: ClipSprites, race: string): [key: string, frames: number][] {
  return raceClips(sprites, race).filter(([, info]) => isShownGait(info) && info.clip!.travel_mpx !== undefined).map(([key, { frames }]) => [key, frames]);
}

export function runFrame(walked: number, cycle: number, frames: number): number {
  if (!(cycle > 0) || !(frames > 0)) return 0;
  return Math.floor(Math.max(0, walked) / (cycle / frames)) % frames;
}

/** The verb a work kind plays (kernel/src/work.ts `WorkKind`): a tree is felled, a stone quarried, a spot dug, a river fished, the rest picked up. */
export const VERB_OF_AUTO: Readonly<Record<WorkKind, ClipVerb>> = { fell: 'fell', mine: 'quarry', dig: 'dig', fish: 'fish', pick: 'pickup' };

/** The part of a fight outcome (kernel/src/events.ts) the figure reads. */
export interface OutcomeLike {
  kind: 'attack' | 'critical' | 'miss' | 'guard' | 'dodge';
  striker: { side: 'player' | 'foe' };
  struck: { side: 'player' | 'foe' };
}

/**
 * The verb the player's own figure plays for one outcome of the fight (#726), or nothing. The player strikes whatever the
 * outcome of his blow was; struck, he is hit by an attack or a critical, guards a guarded blow and dodges a dodged one, and a
 * blow that missed him (`miss`) asks nothing of him.
 */
export function verbOfOutcome(o: OutcomeLike): ClipVerb | undefined {
  if (o.striker.side === 'player') return 'strike';
  if (o.struck.side !== 'player') return undefined;
  if (o.kind === 'attack' || o.kind === 'critical') return 'hit';
  if (o.kind === 'guard') return 'guard';
  if (o.kind === 'dodge') return 'dodge';
  return undefined;
}

/** What a clip's own record holds (a test reads it, e2e/stones.ts): a clip began, a frame was set, a clip ended, a stone left the hand. `at` is the scene clock, ms. */
export type ClipTrace =
  | { e: 'start'; key: string; at: number; frames: number; frameMs: number; lasts?: number; stretch?: boolean }
  | { e: 'frame'; frame: number; at: number }
  | { e: 'end'; at: number }
  | { e: 'release'; key: string | undefined; frame: number | undefined; due: number; at: number };

/** A clip that was started, and what its start asked for. */
interface ClipRun {
  found: Found;
  start: number;
  lasts?: number;
  stretch?: boolean;
  hold?: { at: number; ms: number };
  tool?: { item: string; hand: ToolHand };
}

/** One clip under way on the figure: which sheet, when it began, and how long the action lasts when it has a length. */
export class ClipPlayer {
  private run: ClipRun | null = null;
  /** The work clip that `run` was laid over (`cover`): it keeps its own start, so it comes back at the frame it would have reached. */
  private below: ClipRun | null = null;
  /** `run` was laid over the work (`cover`), with or without a work clip under it. */
  private laid = false;
  /** Test-only: while set, every start, frame change and end is pushed here, so a test reads what the game set rather than sampling the screen. Off (undefined) in play. */
  trace: ClipTrace[] | undefined;
  private shown = -1;

  /** Whether a clip is under way (it may be over by now: `frameAt` says). */
  get active(): boolean {
    return this.run !== null;
  }

  /** The clip under way (the take that was picked), or nothing: what a caller that needs the clip's own numbers, the hand's points, reads, so it never asks the kit again and gets another take. */
  get current(): Found | undefined {
    return this.run?.found;
  }

  /** Begins a clip at `now`; one already playing is replaced, so a new blow restarts the swing. */
  start(found: Found, now: number, lasts?: number, stretch = false, tool?: string): void {
    this.below = null;
    this.laid = false;
    this.run = { found, start: now, ...(lasts === undefined ? {} : { lasts }), ...(stretch ? { stretch } : {}),
      ...(tool === undefined ? {} : { tool: { item: tool, hand: { point: [0, 0], angle: 0, layer: 'behind' } } }) };
    this.shown = -1;
    this.trace?.push({ e: 'start', key: found.key, at: now, frames: found.frames, frameMs: found.frame_ms, ...(lasts === undefined ? {} : { lasts }), ...(stretch ? { stretch } : {}) });
  }

  /** Begins a clip on its `frame` and holds it there `holdMs`: a blow the kernel has already landed is seen at its contact (fight-feel.ts). */
  land(found: Found, now: number, frame: number, holdMs: number): void {
    const at = frame * found.frame_ms;
    this.start(found, now - at);
    if (this.run) this.run.hold = { at, ms: holdMs };
  }

  /** Plays a clip once over the work under way, whose own clip (when it has one) goes on under it and shows again when this one ends. */
  cover(found: Found, now: number): void {
    const below = this.run;
    this.start(found, now);
    this.below = below;
    this.laid = true;
  }

  /** Whether a clip is laid over the work's. */
  get covering(): boolean {
    return this.laid;
  }

  /** The work's next unit begins under the clip laid over it, which plays on; the new unit's shows after it. */
  startBelow(found: Found, now: number, lasts?: number, stretch = false, tool?: string): void {
    const over = this.run;
    this.start(found, now, lasts, stretch, tool);
    this.below = this.run;
    this.run = over;
    this.laid = true;
  }

  /** Ends the clip laid over the work's, or the only one. */
  uncover(): void {
    this.run = this.below;
    this.below = null;
    this.laid = false;
    this.shown = -1;
  }

  /** The work is over: its clip ends, and one laid over it plays on. */
  endWork(): void {
    if (this.laid) this.below = null;
    else this.run = null;
  }

  /** Ends the clip without a word: the caller puts the figure back. */
  stop(): void {
    this.run = null;
    this.below = null;
    this.laid = false;
  }

  /**
   * The current sheet and frame. A held tool's pose is reused and follows the work tick. `waiting`: the work's next piece is asked for and not begun,
   * so a clip with a tool stays on its last picture, tool in hand, until that piece starts it again or the work ends (`stop`).
   */
  frameAt(now: number, workTick = now, waiting = false): { found: Found; frame: number; tool?: { item: string; hand: ToolHand } } | undefined {
    const r = this.run;
    if (!r) return undefined;
    const sceneNow = now;
    if (r.tool) now = workTick;
    let age = now - r.start;
    if (r.hold && age > r.hold.at) age = Math.max(r.hold.at, age - r.hold.ms);
    if (waiting && r.tool) age = Math.min(age, (r.lasts ?? r.found.frames * r.found.frame_ms) - 1);
    const frame = clipFrame(age, r.found.frames, r.found.frame_ms, r.lasts, r.stretch);
    if (frame === undefined) {
      this.uncover();
      this.trace?.push({ e: 'end', at: now });
      return this.run ? this.frameAt(sceneNow, workTick, waiting) : undefined;
    }
    if (this.trace && frame !== this.shown) this.trace.push({ e: 'frame', frame, at: now });
    this.shown = frame;
    if (r.tool) {
      const stretch = r.stretch && r.lasts !== undefined && r.lasts > 0;
      const elapsed = stretch ? (age * r.found.frames * r.found.frame_ms) / r.lasts! : age;
      if (toolHandAt(r.found, elapsed, r.lasts !== undefined && !stretch, r.tool.hand)) return { found: r.found, frame, tool: r.tool };
    }
    return { found: r.found, frame };
  }
}

const creatureIndexes = new WeakMap<object, ReadonlyMap<string, string>>();

/** The kit's creature sheets by creature + verb + view, built once for a sprites table. */
function creatureIndexOf(sprites: CreatureSprites): ReadonlyMap<string, string> {
  let index = creatureIndexes.get(sprites);
  if (!index) {
    const built = new Map<string, string>();
    for (const [key, info] of Object.entries(sprites)) {
      const c = info.creature_clip;
      if (c) built.set(lookup(c.verb, c.creature, c.view), key);
    }
    creatureIndexes.set(sprites, (index = built));
  }
  return index;
}

/** The keys of every sheet a creature has in the kit. */
export function creatureSheets(sprites: CreatureSprites, creature: string): string[] {
  return Object.entries(sprites).filter(([, info]) => info.creature_clip?.creature === creature).map(([key]) => key);
}

/** The creature a fallback still stands for (kit `still_of`), or nothing for a picture that stands for none. */
export function creatureOf(sprites: CreatureSprites, still: string): string | undefined {
  return sprites[still]?.still_of;
}

/** What the screen shows of a creature's sheet: the sheet, whether it is flipped, and its own numbers. */
export interface FoundCreature {
  key: string;
  view: ClipView;
  flip: boolean;
  frames: number;
  frame_ms: number;
  /** how many first frames play once, as the creature enters the verb, before the loop (kit `creature_clip.lead`); 0 without one */
  lead: number;
  /** the sheet pixel the feet stand on, and the frame's size */
  anchor: readonly [number, number];
  w: number;
  h: number;
  /** the clip's fit as a share (`fit_permille` over 1000, 1 when it has none) */
  fit: number;
  /** root motion of a one-shot clip (kit `creature_clip.root_dx`), in sheet pixels along x, negative toward the sheet's left; 0 without one */
  root_dx: number;
  /** a bite's time by phase (kit `creature_clip.phase_ms`); none on every other clip */
  phase_ms?: { tell: readonly [number, number]; strike: number; recover: number };
  /** the sheet pixel the eye (or the middle of the eyes) is at, where the view shows one; the middle top of the figure from behind */
  head?: readonly [number, number];
}

/** The view a creature shows facing a way, and whether the sheet is drawn flipped: right is the left sheet flipped (`viewOf`). */
export function viewOfHeading(heading: readonly [number, number], last?: Dir): { dir: Dir; view: ClipView; flip: boolean } | undefined {
  const [hx, hy] = heading;
  const dir: Dir | undefined = hx < 0 ? 'left' : hx > 0 ? 'right' : hy < 0 ? 'up' : hy > 0 ? 'down' : last;
  return dir === undefined ? undefined : { dir, ...viewOf(dir) };
}

/** The creature's sheet for a verb and a facing, or nothing: then the world keeps the fallback still. */
export function creatureClipFor(sprites: CreatureSprites, creature: string, verb: CreatureClipInfo['verb'], dir: Dir): FoundCreature | undefined {
  const { view, flip } = viewOf(dir);
  const key = creatureIndexOf(sprites).get(lookup(verb, creature, view));
  const info = key === undefined ? undefined : sprites[key];
  const c = info?.creature_clip;
  if (key === undefined || !info || !c) return undefined;
  return { key, view, flip, frames: info.frames, frame_ms: c.frame_ms, lead: c.lead ?? 0, anchor: c.anchor, w: info.w, h: info.h, fit: (c.fit_permille ?? 1000) / 1000, root_dx: c.root_dx ?? 0, ...(c.phase_ms ? { phase_ms: c.phase_ms } : {}), ...(c.head ? { head: c.head } : {}) };
}

/** The frame `elapsed` ms after entry: the lead's frames once, then a loop of the frames after them. */
export function loopFrame(elapsed: number, c: Pick<Found, 'frames' | 'frame_ms' | 'lead'>): number {
  const n = Math.max(0, Math.floor(elapsed / c.frame_ms));
  const lead = c.lead ?? 0;
  return n < c.frames ? n : lead + ((n - lead) % (c.frames - lead));
}

export { loopFrame as creatureFrame };

/**
 * The side a wolf leaps to when the player is `dx`, `dy` away (world units, y down): left or right when the player is at least as far beside
 * it as above or below it, so on an exact diagonal it bites in the side view, the one its heading shows there (predator.ts `fourWay` gives a
 * tie to the side too). Nothing when the player is more above or below, or the wolf stands on them: only the side view of the bite is
 * drawn, so the code lunge plays then.
 */
export function leapSide(dx: number, dy: number): 'left' | 'right' | undefined {
  return dx !== 0 && Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : undefined;
}

/**
 * Whether a hunting wolf bites from beside the player: `dy` is its feet minus theirs in world px. It comes to their side from up to a
 * tile off their row, a diagonal's whole tile included when the side sheet plays there (`sheet`), and once beside (`was`) it stays while it is
 * less than a tile off, and through a leap it has begun there (`leaps`) up to a tile and a half: a step of theirs on the diagonal's edge does not take it off their row with
 * the jaws already on their way.
 */
export function besideNow(dy: number, tile: number, sheet: boolean, was: boolean, leaps = false): boolean {
  if (was && leaps) return Math.abs(dy) <= tile * 1.5;
  return sheet ? Math.abs(dy) <= tile : was && Math.abs(dy) < tile;
}

/**
 * The push that brings a wolf beside the player to its contact place (`dx`, `dy`: its feet minus theirs), world px: on the side it is on, `rest` from their middle and on the
 * row of their drawn soles (`soles` px under their point), so from all four diagonals it ends where it ends from that side. It is drawn in over the last 8 px of a tile and a half, never nearer than `rest`.
 */
export function besideStand(dx: number, dy: number, rest: number, tile: number, heading: readonly [number, number], soles: number): [number, number] {
  const sign = dx !== 0 ? Math.sign(dx) : heading[0] !== 0 ? -Math.sign(heading[0]) : 1;
  const near = Math.min(1, Math.max(0, (tile * 1.5 - Math.abs(dx)) / 8));
  const f = Math.max(rest, Math.abs(dx) - Math.max(0, tile - rest) * near);
  return [sign * f - dx, (soles - dy) * near];
}

/** How long a creature's drawn root motion takes to ease out, in ms, once the creature backs off from where the leap landed. */
export const ROOT_EASE_MS = 300;

/**
 * Where a one-shot clip leaves the creature, in world units along x: its `root_dx` in sheet pixels at the sheet's scale, mirrored when
 * the sheet is drawn flipped (a right-facing wolf leaps toward the right). The world draws the stand there when the clip ends.
 */
export function rootShift(c: Pick<FoundCreature, 'root_dx' | 'flip'>, scale: number): number {
  return c.root_dx * scale * (c.flip ? -1 : 1);
}

/**
 * Where a wolf rests before a bite so the bite ends no nearer the player than the edge of the tile beside them (the manager's check on
 * the leap clip, 07.12): the kernel may put the wolf on the player's own tile, and its lunge or leap then draws it over the figure.
 * `dx` and `dy` are the wolf's feet minus the player's feet in world px; `clearX` is how far from the player's middle a wolf beside them
 * must rest (half a tile, the head's reach past its feet, and the travel the bite adds), `clearY` the same above or below (a tile, and
 * the lunge). Along the axis the wolf is further on it is pushed back, away from the player, to that distance; it is left where it
 * is when it already rests clear, and always when it is a tile or more off on the other axis. `heading` says which way it came when it
 * stands exactly on the player. Returns the push to add to the wolf's place, in world px.
 */
export function biteStand(dx: number, dy: number, clearX: number, clearY: number, tile: number, heading: readonly [number, number]): [number, number] {
  // exactly on the player's tile the wolf is pushed back along the way it came
  const side = dx === 0 && dy === 0 ? Math.abs(heading[0]) > Math.abs(heading[1]) : Math.abs(dx) >= Math.abs(dy);
  if (side) {
    if (Math.abs(dy) >= tile || Math.abs(dx) >= clearX) return [0, 0];
    const dir = dx !== 0 ? Math.sign(dx) : heading[0] !== 0 ? -Math.sign(heading[0]) : 1;
    return [dir * clearX - dx, 0];
  }
  if (Math.abs(dx) >= tile || Math.abs(dy) >= clearY) return [0, 0];
  const dir = dy !== 0 ? Math.sign(dy) : heading[1] !== 0 ? -Math.sign(heading[1]) : -1;
  return [0, dir * clearY - dy];
}

/**
 * The wolf's drawn hold-back moves to a new place at most this fast, in game px a second: where it rests changes as it comes round
 * the player, and it goes there rather than jumping.
 */
export const BACK_PX_S = 64;

/** The hold-back `ms` later, on its way from `from` to `to`. */
export function easeBack(from: readonly [number, number], to: readonly [number, number], ms: number): [number, number] {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const far = Math.hypot(dx, dy);
  const step = (BACK_PX_S * ms) / 1000;
  return far <= step ? [to[0], to[1]] : [from[0] + (dx * step) / far, from[1] + (dy * step) / far];
}

/** The share of a root shift still held `walked` ms after the creature set off: 1 while it stands, easing to 0 over `ROOT_EASE_MS`. */
export function rootHeld(walked: number): number {
  return walked <= 0 ? 1 : walked >= ROOT_EASE_MS ? 0 : 1 - walked / ROOT_EASE_MS;
}

/**
 * Whether a creature walks or stands, from where it is drawn: it walks while its drawn place moves and for `hold` ms after, so the
 * hold of a step between two kernel tiles, or a pause at the "!" , does not flicker between the sheets. Display only.
 */
export class WalkWatch {
  private last: readonly [number, number] | undefined;
  private movedAt = -Infinity;

  constructor(private readonly hold = 250) {}

  /** Feeds the drawn place (tiles) at `now` (ms) and says whether the creature is walking. */
  walking(now: number, at: readonly [number, number]): boolean {
    if (this.last && (Math.abs(at[0] - this.last[0]) > 1e-6 || Math.abs(at[1] - this.last[1]) > 1e-6)) this.movedAt = now;
    this.last = [at[0], at[1]];
    return now - this.movedAt < this.hold;
  }
}

/**
 * The roe's planted step: 16/3 = 5.333 art px a pose, so that 30 poses a second hold exactly 160 art px/s, the kernel's two-tile think (2 tiles / 800 ms). Source: the sole chains of
 * 6 holds or more on the valley takes of 15.12 (58 chains, five takes, `measure_wild.py`): median 5.43, mean 5.40; the sheet's own pixels read 5.0 on average but the paws
 * step unevenly (rear 5/5/5.5, front 5/5.5/4.5/5.5/4/4.5). On a logged stretch the long-chain slip peaks at 0.081 with this step against 0.142 with 5.0 (the manager's ruling, 15.12).
 */
const ROE_PLANTED_STEP = 16 / 3;

/** The sheet pixel a drinking animal's muzzle comes down on, seen from the side. The roe alone: the hare's mouth stays half a tile short of the bank's edge, and no other kind has the sheet. */
export const DRINK_MUZZLE: Readonly<Record<string, readonly [number, number]>> = { 'core/roe': [26, 99] };

/**
 * Art px a planted paw travels from one pose to the next, measured on the core walk sheets (08.12: each paw on the ground followed backward from pose to pose). A walk
 * named here is played by the distance its body is drawn moving, so the paws hold the ground at every pace; the rest keep their frame time.
 */
export const PLANTED_STEP: Readonly<Record<string, number>> = { 'core/wolf': 6.25, 'core/roe': ROE_PLANTED_STEP };

/** The most poses a second a walk shows: two screen frames a pose at 60 Hz. */
export const STRIDE_POSES_PER_S = 30;

/** A walking body's place in its stride: where and when it was last drawn, and the poses it has gone through. */
export interface Stride {
  at: readonly [number, number];
  now: number;
  poses: number;
}

/** The stride after the body is drawn at `at` (world units; `unit` is the world units of one sheet px). A jump of more than a tile is a placing, not a walk. */
export function strideOn(was: Stride | undefined, at: readonly [number, number], now: number, step: number, unit: number): Stride {
  if (!was) return { at, now, poses: 0 };
  const moved = Math.hypot(at[0] - was.at[0], at[1] - was.at[1]) / unit;
  const poses = moved > 64 ? was.poses : was.poses + Math.min(moved / step, ((now - was.now) * STRIDE_POSES_PER_S) / 1000);
  return { at, now, poses };
}

/**
 * Where a creature's image is placed so that its feet's column sits at `x`: the world puts the sprite's origin at the middle of its
 * frame (the shadow layer reads it so) and shifts the image by the anchor's distance from the middle, mirrored when the sheet is flipped.
 */
export function creatureX(x: number, found: Pick<FoundCreature, 'anchor' | 'w' | 'flip'>, scale: number): number {
  const d = (found.anchor[0] - found.w / 2) * scale;
  return found.flip ? x + d : x - d;
}

/** Where a sheet pixel (the head) is in the world for an image placed so: the same mirror about the feet's column (`handWorld`'s rule). */
export function creaturePoint(x: number, y: number, found: Pick<FoundCreature, 'anchor' | 'flip'>, point: readonly [number, number], scale: number): { x: number; y: number } {
  const dx = (point[0] - found.anchor[0]) * scale;
  return { x: x + (found.flip ? -dx : dx), y: y + (point[1] - found.anchor[1]) * scale };
}
