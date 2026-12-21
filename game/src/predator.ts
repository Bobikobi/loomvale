/**
 * How a walking predator is drawn and heard, apart from the scene so it can be tested: where its
 * sprite stands on its round, the bank wolf's eyes, the moment it sees the player, the wolf drawn
 * running after the player while the kernel's hunt names it, and the music of a hunt. Display only:
 * every input is the kernel's state and clock, and nothing here decides a sight, a bite or a safe place.
 */
import { type Bundle, type Chase, type Hazard, type WorldView, headingOf, isSafe, lastDusk, predatorAt, stepRuleFor, windowOpen, type PublicState } from '@game/kernel';
import type { SongId } from './audio';
import { catchPace, nextBiteAt } from './telegraph';

export type Spot = readonly [number, number];

/**
 * Between two rule tiles the sprite is linearly placed by the kernel's pace, so it reaches each
 * kernel position exactly on the tick that position changes. A step that would land after dawn is
 * never taken: the kernel keeps the predator on its tile until the window shuts, so the sprite
 * holds there too.
 */
export function predatorSpriteAt(b: Bundle, rule: Hazard, tick: number): [number, number] {
  const [tx, ty] = predatorAt(b, rule, tick);
  if (!rule.round || !windowOpen(b, rule, tick)) return [tx, ty];
  const into = (tick - lastDusk(b, tick)) % rule.pace;
  // the tick of the next step; in the last pace before dawn it is already day
  const stepAt = tick - into + rule.pace;
  if (!windowOpen(b, rule, stepAt)) return [tx, ty];
  const phase = into / rule.pace;
  const [nx, ny] = predatorAt(b, rule, stepAt);
  return [tx + (nx - tx) * phase, ty + (ny - ty) * phase];
}

/**
 * The bank wolf's eyes at night, the owner's pick of 2026-10-16 (still 3 of
 * docs/design/frames/2026-10-16-wolf-eyes.md): two eyes 2x2 game px, 2 px apart, steady at full
 * strength, in a soft round glow. The red is off the core palette by the owner's
 * exception to the style compass (DECISIONS.md): no other light, eye pair or prop takes it, so it
 * is written here and nowhere else.
 */
export const WOLF_EYES = {
  red: 0xff1744,
  size: 2,
  gap: 2,
  /** the steady glow: the red added as light at these strengths, in rings 1, 2 and 3 px out */
  halo: [0.4, 0.2, 0.08],
  /** the flare as the wolf sees the player: two rings wider, and every ring brighter */
  flare: [0.9, 0.65, 0.45, 0.28, 0.12],
} as const;

/**
 * The eyes of the drawn wolf (the manager's checks on the leap clips, 07.12), in art px of the rich sheets (`unit` game px each, a
 * quarter): one red point on the side wolf's eye, one on each of the front wolf's two, with no glow around them (a glow ran over the
 * muzzle as one red patch). As it sees the player each point grows to `seen`, with `seenGap` between the front pair so they stay put.
 * The 16 px fallback still keeps `WOLF_EYES`, its glow and its game px.
 */
export const DRAWN_EYE = {
  size: 2,
  unit: 0.25,
  /** between the two eyes of the front view, as the front sheets draw them: their `head` point is the middle of the two */
  frontGap: 4,
  seen: 3,
  seenGap: 3,
} as const;

/**
 * Where the drawn eye is in each frame of the wolf's walk and idle sheets, in sheet px (the middle of the pair from the front): the
 * head bobs, so a point fixed on the sheet's one `head` stood beside the drawn eye and the two read as one red smear. Measured on the
 * pictures; `tools/test/wolf-eye-glow.test.ts` holds them. A sheet not listed is lit at its `head`.
 */
export const DRAWN_EYE_AT: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  wolf_idle_left: [[21.75, 60.25], [21.75, 59.25], [21.75, 58.25], [21.75, 58.25], [21.75, 57.25], [21.75, 58.25], [21.75, 59.25], [21.75, 60.25]],
  wolf_walk_left: [[21.75, 59.25], [21.75, 58.25], [21.75, 59.25], [21.75, 60.25], [21.75, 59.25], [21.75, 58.25], [21.75, 59.25], [21.75, 60.25]],
  wolf_idle_front: [[65, 80.5], [65, 79.5], [65, 79.5], [65, 78.5], [65, 77.5], [65, 78.5], [65, 79.5], [65, 81.5]],
  wolf_walk_front: [[64, 80.5], [63, 79.5], [63, 79.5], [64, 80.25], [66, 80.5], [67, 80.5], [67.25, 79.5], [66, 80.5]],
};

/** The frame of a sheet in which the head, by its eye, is carried lowest: the one a still wind-up holds; the first for a sheet with no eye. */
export function headLowAt(sheet: string): number {
  const eyes = DRAWN_EYE_AT[sheet] ?? [];
  return eyes.reduce((low, eye, i) => (eye[1] > eyes[low]![1] ? i : low), 0);
}

/** Texture pixels to the art px in a glow texture: the falloff is drawn finer than the game's grid so it has no stair-step edge. */
export const GLOW_SUB = 4;

/**
 * How strongly the glow lights a point `d` art px from the eye's box: the first ring's strength next to the eye, easing through the
 * ring strengths (each at its ring's middle) down to nothing at `rings.length` px, and 0 beyond. A round fall-off with no edge.
 */
export function glowAt(d: number, rings: readonly number[]): number {
  const r = rings.length;
  if (d >= r) return 0;
  if (d <= 0.5) return rings[0]!;
  const i = Math.floor(d - 0.5);
  const lo = rings[i]!;
  const hi = i + 1 < r ? rings[i + 1]! : 0;
  const hiAt = i + 1 < r ? i + 1.5 : r;
  const loAt = i + 0.5;
  return lo + ((hi - lo) * (d - loAt)) / (hiAt - loAt);
}

/**
 * A soft round glow around the eye (or the pair) as a texture, `GLOW_SUB` texture pixels to the art px: each pixel takes `glowAt` of
 * its distance (in art px, from the pixel's middle) to the nearer eye box, so the light is round, fades to nothing at the last ring
 * and never reaches past the last ring from an eye box of `size` art px. The eyes themselves are left clear (the sheet or the eye image draws them).
 * `w` and `h` are in art px; `px` are in texture pixels.
 */
export function glowPixels(rings: readonly number[], eyes: 1 | 2 = 2, size: number = WOLF_EYES.size, gap: number = WOLF_EYES.gap): { w: number; h: number; sub: number; px: { x: number; y: number; a: number }[] } {
  const r = rings.length;
  const sub = GLOW_SUB;
  // the drawn wolf (#847) shows one eye from the side, and its two eyes sit closer than the old pair: one glow point, `eyes` 1
  const starts = eyes === 2 ? [r, r + size + gap] : [r];
  const w = (eyes === 2 ? 2 * size + gap : size) + 2 * r;
  const h = size + 2 * r;
  const out = (v: number, lo: number) => Math.max(lo - v, 0, v - (lo + size));
  const px: { x: number; y: number; a: number }[] = [];
  for (let y = 0; y < h * sub; y++) {
    for (let x = 0; x < w * sub; x++) {
      const d = Math.min(...starts.map((ex) => Math.hypot(out((x + 0.5) / sub, ex), out((y + 0.5) / sub, r))));
      const a = d > 0 ? glowAt(d, rings) : 0;
      if (a > 0) px.push({ x, y, a });
    }
  }
  return { w, h, sub, px };
}

/**
 * The moment a predator sees the player, in game ms from the tick the hunt began (`chase.since`):
 * the eyes flare at full strength for `flareHold` and are back to their steady glow at `flare`, a
 * "!" stands over the predator until `bang`, and the wolf holds still for `hold` before it runs.
 */
export const SEEN = { flareHold: 300, flare: 900, bang: 1200, hold: 400 } as const;

/** How strong the flare is `ms` after the hunt began, 0 to 1: none before it, none once it has faded. */
export function flareAt(ms: number): number {
  if (ms < 0 || ms >= SEEN.flare) return 0;
  if (ms < SEEN.flareHold) return 1;
  return (SEEN.flare - ms) / (SEEN.flare - SEEN.flareHold);
}

/**
 * Whether a wolf's eye glow (the point and its rings) is on: while it is awake, and never while its bite sheet plays. In the leap the
 * head is not where the stand's eye is, and the sheet draws its own red eye; the glow comes back with the stand, the frame the clip is
 * over. Both places that switch the glow (`showHazards` and `placePredators`) ask this, so neither can turn it on in the leap.
 */
export function wolfGlowShown(awake: boolean, leaping: boolean): boolean {
  return awake && !leaping;
}

/** Whether the "!" stands over the predator `ms` after the hunt began. */
export function bangAt(ms: number): boolean {
  return ms >= 0 && ms < SEEN.bang;
}

/**
 * A wolf drawn off its round: running after the player while the kernel's hunt names it, then
 * back to its round. The kernel keeps the predator on its round all the while and bites by its own
 * clock; a run only draws the hunt.
 */
export interface Run {
  /** where it is drawn, in tiles */
  at: [number, number];
  /** the whole tile it walks to now, if it walks */
  to?: [number, number];
  /** the game tick it is drawn for */
  tick: number;
  /** on its way back to the round */
  home: boolean;
}

/** A wolf goes back to its round twice as fast as it walks it, so it catches up with the round it rejoins. */
export const HOME_SPEED = 2;

const STEPS: readonly Spot[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** The ground a drawn wolf runs on: where the player may walk, and never a safe place. */
export function huntGround(b: Bundle, s: PublicState, walkable: (x: number, y: number, view: WorldView) => boolean): (x: number, y: number) => boolean {
  const { width, height } = b.map;
  const open = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) open[y * width + x] = walkable(x, y, s.player) && !isSafe(b, s, [x, y]) ? 1 : 0;
  }
  return (x, y) => x >= 0 && y >= 0 && x < width && y < height && open[y * width + x] === 1;
}

/**
 * The first step of a shortest four-way walk from `from` to a tile within `near` steps of `goal`,
 * over the tiles `walk` allows and the goal's own; undefined once there, or when no walk gets there.
 * `stepOpen` says whether one step between two four-adjacent tiles is open (the kernel's height rule,
 * G68: a rock face stops a run as it stops a player); with none given every step is.
 */
export function firstStep(
  from: Spot,
  goal: Spot,
  near: number,
  walk: (x: number, y: number) => boolean,
  stepOpen: (x1: number, y1: number, x2: number, y2: number) => boolean = () => true,
): [number, number] | undefined {
  return shortestWalk(from, goal, near, walk, stepOpen)?.first;
}

/** How many whole steps that same walk takes: 0 once there, undefined when no walk gets there. */
export function walkSteps(
  from: Spot,
  goal: Spot,
  near: number,
  walk: (x: number, y: number) => boolean,
  stepOpen: (x1: number, y1: number, x2: number, y2: number) => boolean = () => true,
): number | undefined {
  const within = Math.abs(from[0] - goal[0]) + Math.abs(from[1] - goal[1]) <= near;
  return within ? 0 : shortestWalk(from, goal, near, walk, stepOpen)?.steps;
}

function shortestWalk(
  from: Spot,
  goal: Spot,
  near: number,
  walk: (x: number, y: number) => boolean,
  stepOpen: (x1: number, y1: number, x2: number, y2: number) => boolean,
): { first: [number, number]; steps: number } | undefined {
  const within = (x: number, y: number) => Math.abs(x - goal[0]) + Math.abs(y - goal[1]) <= near;
  if (within(from[0], from[1])) return undefined;
  const seen = new Set<string>([`${from[0]},${from[1]}`]);
  // each tile in the queue carries the first step of the walk that reached it, and how many steps that walk took
  const queue: { x: number; y: number; first: [number, number]; steps: number }[] = [];
  const visit = (x: number, y: number, first: [number, number] | undefined, steps: number, fromX: number, fromY: number) => {
    const k = `${x},${y}`;
    if (seen.has(k) || !(walk(x, y) || (x === goal[0] && y === goal[1])) || !stepOpen(fromX, fromY, x, y)) return undefined;
    seen.add(k);
    const step = first ?? [x, y];
    if (within(x, y)) return { first: step, steps };
    queue.push({ x, y, first: step, steps });
    return undefined;
  };
  for (const [dx, dy] of STEPS) {
    const found = visit(from[0] + dx, from[1] + dy, undefined, 1, from[0], from[1]);
    if (found) return found;
  }
  for (let head = 0; head < queue.length; head++) {
    const t = queue[head]!;
    for (const [dx, dy] of STEPS) {
      const found = visit(t.x + dx, t.y + dy, t.first, t.steps + 1, t.x, t.y);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * The two tiles a walking predator's sprite is between on its round at `tick`: the one it left
 * and the one it walks to. Undefined while it stands on a whole tile.
 */
export function roundStep(b: Bundle, rule: Hazard, tick: number): { from: [number, number]; to: [number, number] } | undefined {
  const [x, y] = predatorSpriteAt(b, rule, tick);
  if (Number.isInteger(x) && Number.isInteger(y)) return undefined;
  const into = (tick - lastDusk(b, tick)) % rule.pace;
  return { from: predatorAt(b, rule, tick), to: predatorAt(b, rule, tick - into + rule.pace) };
}

/**
 * A run begun where the round draws the wolf. Caught between two tiles, it walks on to the one
 * nearer the player, the one ahead on a tie, so it never steps back only to come on again.
 */
function startRun(b: Bundle, rule: Hazard, tick: number, round: Spot, goal: Spot): Run {
  const step = roundStep(b, rule, tick);
  const far = (t: Spot) => Math.abs(t[0] - goal[0]) + Math.abs(t[1] - goal[1]);
  const to = step && (far(step.to) <= far(step.from) ? step.to : step.from);
  return { at: [round[0], round[1]], ...(to ? { to } : {}), tick, home: false };
}

/**
 * Moves a run on to `tick` at `msPerTile`: straight to the tile it walks to, then one tile at a
 * time where `next` leads, until the time is spent or `next` has nowhere to go; then it waits. A
 * run drawn between two tiles with no tile to walk to first settles on the nearer one.
 */
export function runOn(run: Run, tick: number, msPerTile: number, next: (at: Spot) => [number, number] | undefined): Run {
  let budget = Math.max(0, tick - run.tick) / msPerTile;
  let at: [number, number] = [run.at[0], run.at[1]];
  const whole = Number.isInteger(at[0]) && Number.isInteger(at[1]);
  let to: [number, number] | undefined = run.to ?? (whole ? undefined : [Math.round(at[0]), Math.round(at[1])]);
  for (let guard = 0; guard < 64 && budget > 0; guard++) {
    if (!to) {
      to = next(at);
      if (!to || (to[0] === at[0] && to[1] === at[1])) {
        to = undefined;
        break;
      }
    }
    const d = Math.abs(to[0] - at[0]) + Math.abs(to[1] - at[1]);
    if (d <= budget) {
      at = [to[0], to[1]];
      budget -= d;
      to = undefined;
    } else {
      at = [at[0] + ((to[0] - at[0]) * budget) / d, at[1] + ((to[1] - at[1]) * budget) / d];
      budget = 0;
    }
  }
  return { at, ...(to ? { to } : {}), tick, home: run.home };
}

/**
 * Moves a run home: it walks where `next` leads while the round is drawn more than a tile away,
 * and goes straight to where the round is drawn (`round`) once it is near, or when no walk leads
 * back. Undefined once it is there: the round draws the wolf again.
 */
export function homeOn(run: Run, tick: number, msPerTile: number, round: Spot, next: (at: Spot) => [number, number] | undefined): Run | undefined {
  if (Math.max(Math.abs(run.at[0] - round[0]), Math.abs(run.at[1] - round[1])) > 1) {
    const walked = runOn(run, tick, msPerTile, next);
    if (walked.to || walked.at[0] !== run.at[0] || walked.at[1] !== run.at[1]) return walked;
  }
  const budget = Math.max(0, tick - run.tick) / msPerTile;
  const dx = round[0] - run.at[0];
  const dy = round[1] - run.at[1];
  const d = Math.hypot(dx, dy);
  if (d <= budget) return undefined;
  return { at: [run.at[0] + (dx * budget) / d, run.at[1] + (dy * budget) / d], tick, home: true };
}

/**
 * Where a walking wolf is drawn at `tick`, and which way it faces, from the kernel's state and the
 * run drawn the frame before: on its round; while the kernel's hunt names it, running after the
 * player once the moment it saw them is over, at its pace over `walk` until it stands beside them;
 * and once the hunt is over, however it ended, back to its round. `run` is what to pass next frame.
 */
export function wolfDrawn(
  b: Bundle,
  rule: Hazard,
  s: PublicState,
  tick: number,
  last: Run | undefined,
  walk: (x: number, y: number) => boolean,
): { at: Spot; heading: Spot; run?: Run } {
  const round = predatorSpriteAt(b, rule, tick);
  const chase = s.player.chase;
  // the run goes where a foot can, rock faces included (G68)
  const stepOpen = stepRuleFor(b);
  if (chase !== null && chase.hazard === rule.id) {
    const goal = s.player.at;
    const run: Run = last ? { ...last, home: false } : startRun(b, rule, tick, round, goal);
    const from = Math.max(run.tick, chase.since + SEEN.hold);
    const next = tick > from ? runOn({ ...run, tick: from }, tick, chasePace(b, rule, chase, run, from, goal, walk, stepOpen), (t) => firstStep(t, goal, 1, walk, stepOpen)) : { ...run, tick };
    return { at: next.at, heading: runHeading(next, goal), run: next };
  }
  if (last) {
    const tile = predatorAt(b, rule, tick);
    const next = homeOn({ ...last, home: true }, tick, rule.pace / HOME_SPEED, round, (t) => firstStep(t, tile, 0, walk, stepOpen));
    if (next) return { at: next.at, heading: runHeading(next, round), run: next };
  }
  return { at: round, heading: headingOf(b, rule, tick) };
}

/**
 * How fast a hunting wolf is drawn running, in game ms a tile (the threat telegraph's act, NEXT.md 12 c): at its
 * pace, or faster when it must, so it stands beside the player by the kernel's next bite (`catchPace`). The
 * steps are counted from the tile it is on or walks to; with no telegraph in the params it keeps its pace.
 */
function chasePace(
  b: Bundle,
  rule: Hazard,
  chase: Chase,
  run: Run,
  from: number,
  goal: Spot,
  walk: (x: number, y: number) => boolean,
  stepOpen: (x1: number, y1: number, x2: number, y2: number) => boolean,
): number {
  const t = b.params.hazard.predator.telegraph;
  if (!t) return rule.pace;
  const on: Spot = run.to ?? [Math.round(run.at[0]), Math.round(run.at[1])];
  const left = run.to ? Math.abs(run.to[0] - run.at[0]) + Math.abs(run.to[1] - run.at[1]) : 0;
  const steps = (walkSteps(on, goal, 1, walk, stepOpen) ?? 0) + left;
  return catchPace(steps, nextBiteAt(b, chase) - from, rule.pace, t.dash_ms);
}

/** Which way a run faces, four-way: where it walks, else toward what it waits by. */
export function runHeading(run: Run, toward: Spot): [number, number] {
  const [tx, ty] = run.to ?? toward;
  const dx = tx - run.at[0];
  const dy = ty - run.at[1];
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return [0, 1];
  return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
}

/** The music for the hunt and the hour: the hunt's own from the moment one begins, then the night's or the day's. */
export function huntSong(chased: boolean, night: boolean): SongId {
  return chased ? 'chase' : night ? 'night' : 'valley';
}

/** How long a song takes to give way to the next, in ms: a hunt cuts in at once, its end eases back, dusk and dawn take their time. */
export function songFade(from: SongId | undefined, to: SongId): number {
  if (to === 'chase') return 250;
  if (from === 'chase') return 2500;
  return 4000;
}

/**
 * Whether a predator is drawn at all: by day it is away (DECISIONS.md, 2026-10-18 "By day the wolf is
 * away and its den stays"), no sprite and no eyes. `awake` is the kernel's window (20:00 to 05:00);
 * a wolf still hunting, or still running home after dawn, is drawn until it is back on its round.
 * Display only: the kernel keeps the wolf on its den tile by day.
 */
export function wolfDrawnAt(awake: boolean, hunting: boolean, running: boolean): boolean {
  return awake || hunting || running;
}

/** One paw print along a round: where it lies (tiles, centre of the tile) and which way the wolf was going. */
export interface Paw {
  at: Spot;
  heading: Spot;
  /** which foot, to set it a little to one side of the path */
  side: 1 | -1;
}

/**
 * What stays of a predator by day: its den (the tile it sleeps on, the first of its round) and the
 * tracks along the round, one print for every second tile, the left and the right foot in turn. A
 * predator with no round has a den and no tracks.
 */
export function denMarks(rule: Hazard): { den: Spot; paws: Paw[] } {
  const round = rule.round;
  if (!round) return { den: [rule.rect.x, rule.rect.y], paws: [] };
  const paws: Paw[] = [];
  for (let i = 1; i < round.length; i += 2) {
    const here = round[i]!;
    const next = round[(i + 1) % round.length]!;
    const heading: Spot = [Math.sign(next[0] - here[0]), Math.sign(next[1] - here[1])];
    paws.push({ at: [here[0], here[1]], heading, side: paws.length % 2 === 0 ? 1 : -1 });
  }
  return { den: [round[0]![0], round[0]![1]], paws };
}

/** One print of the track on a painted land: where the foot came down, in tiles, and the way the wolf was going. */
export interface Print {
  x: number;
  y: number;
  heading: Spot;
}

/** Prints to a tile of the round, and how far to either side of its line a foot falls, in tiles. */
export const TRACK = { perTile: 2, aside: 0.11 } as const;

/**
 * The track as a painted land draws it: the whole round trodden, `TRACK.perTile` prints to a tile, the left and the right foot in turn. Its print is
 * drawn at a paw's size, so `denMarks`'s one print for every second tile would read there as a stray blot and not as a way something walks.
 */
export function trackOf(rule: Hazard): Print[] {
  const round = rule.round;
  if (!round) return [];
  const out: Print[] = [];
  for (let i = 0; i < round.length; i++) {
    const [x, y] = round[i]!;
    const next = round[(i + 1) % round.length]!;
    const heading: Spot = [Math.sign(next[0] - x), Math.sign(next[1] - y)];
    for (let k = 0; k < TRACK.perTile; k++) {
      const on = (k + 0.5) / TRACK.perTile;
      const side = out.length % 2 === 0 ? 1 : -1;
      out.push({ x: x + 0.5 + heading[0] * on - heading[1] * TRACK.aside * side, y: y + 0.5 + heading[1] * on + heading[0] * TRACK.aside * side, heading });
    }
  }
  return out;
}
