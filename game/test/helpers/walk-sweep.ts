/**
 * The walk sweep: a body set down on free spots of the painted valley, one of the eight ways held, and what goes wrong on the way told by four measures that know no place:
 *  - `tremble`: her moves turn back against the move before more than `TURNS` times under one held way;
 *  - `pose`: she moves and her walk's picture stays the same for more than `POSE` frames;
 *  - `unseen`: she is stopped and nothing is drawn within `SEEN` px of her lowest sole;
 *  - `stall`: she is stopped, and a step aside of `ASIDE` px opens the way on (`wayPast`).
 * The valley is walked in parallel lines, a line for each row of starts under each way: a start that lies on a line already walked is not walked again.
 */
import { type ClipSprites, WALK_POSE_STRETCH, clipFor } from '../../src/clips';
import { BODY_ART_PX } from '../../src/contact';
import type { Dir } from '../../src/input';
import { LIGHT_STEP_MS } from '../../src/route-run';
import { ART_PX, facingFor } from '../../src/walking';
import type { ValleyGround } from './valley-ground';

export type Way = readonly [-1 | 0 | 1, -1 | 0 | 1];
export const WAYS: readonly Way[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const wayName = ([dx, dy]: Way): string => `${['up', '', 'down'][dy + 1]}${dx && dy ? '-' : ''}${['left', '', 'right'][dx + 1]}`;

const DT = 1000 / 60;
const PACE = (ART_PX * DT) / LIGHT_STEP_MS;
/** One step aside and back is a way round: two turns. */
export const TURNS = 2;
/** The longest one pose may stay on the screen while she moves, frames (walk-creep). */
export const POSE = 12;
/** Under a tenth of the pace is a stop, and it is one when it lasts 0.3 s. */
const STOP_SHARE = 0.1;
const STOP_FRAMES = 18;
/**
 * How far aside the free way may lie, px. On the valley of 2.1.2027 nobody is held where 4 px open it; at 8 px 23 places hold her and at 12 px 45, nearly all at the foot row of a plant or a stone of the kit that she meets
 * square on near its end, which is what the walk's own rule gives today (walking.ts `slidePiece`, rule 4). The walks of old were held at 71 to 167 places with 4 px.
 */
export const ASIDE = 4;
/** Past a thing: this far on along the held way, and no further back than this, art px. */
const PAST = { on: 32, back: 8 };
const GRID = 4;
/** A held key is followed for so long, s: across the whole valley. */
const LONGEST = 20;
/** The path of each way is kept in cells this wide, art px: a start on one is not walked again, and a walk that joins one for so many frames ends. */
const CELL = 8;
const JOINED = 24;

export type Kind = 'tremble' | 'pose' | 'unseen' | 'stall';
/** `n`: how many turns, how many frames on one pose. */
export interface Fault { kind: Kind; from: readonly [number, number]; way: Way; at: readonly [number, number]; n: number }
export interface Swept { walks: number; frames: number; stops: number; faults: Fault[] }

/** Whether a body stopped at a place could go on the held way by a step of no more than `side` px aside: a flood over free places that reaches `PAST.on` px on. */
export function wayPast(free: (x: number, y: number) => boolean, x: number, y: number, [dx, dy]: Way, side = ASIDE): boolean {
  const len = Math.hypot(dx, dy);
  const [ux, uy] = [dx / len, dy / len];
  const queue: [number, number][] = [[0, 0]];
  const seen = new Set(['0,0']);
  for (const [i, j] of queue) for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const [p, q] = [i + a, j + c];
    const on = (p * ux + q * uy) * GRID;
    if (on < -PAST.back || Math.abs(q * ux - p * uy) * GRID > side || seen.has(`${p},${q}`)) continue;
    seen.add(`${p},${q}`);
    if (!free(x + p * GRID, y + q * GRID)) continue;
    if (on >= PAST.on) return true;
    queue.push([p, q]);
  }
  return false;
}

export interface SweepOptions {
  starts: readonly (readonly [number, number])[];
  /** something drawn by her sole, for a body at a place */
  seen: (x: number, y: number) => boolean;
  ways?: readonly Way[];
  /** walk one line in so many, others of them under each way: all of them when it is not given */
  share?: { seed: number; apart: number };
}

/** The line a start lies on under a held way, counted across it. */
const lineOf = ([x, y]: readonly [number, number], [dx, dy]: Way, apart: number): number => Math.floor((dx && dy ? x - dx * dy * y : dx ? y : x) / apart);
/** One line in so many; a slanting way has its lines closer together. */
const ONE_IN = { straight: 5, slanting: 6 };

export function sweep(ground: ValleyGround, { starts, seen, ways = WAYS, share }: SweepOptions): Swept {
  const sprites = ground.b.sprites as ClipSprites;
  const travel = new Map((['up', 'down', 'left', 'right'] as const).map((d): [Dir, number] => [d, clipFor(sprites, 'jog', 'core/human', d)!.poseTravel! * WALK_POSE_STRETCH * BODY_ART_PX]));
  const faults: Fault[] = [];
  const wide = Math.ceil((ground.b.map.width * ART_PX) / CELL);
  let [walks, frames, stops] = [0, 0, 0];
  for (const way of ways) {
    const trod = new Int32Array(wide * Math.ceil((ground.b.map.height * ART_PX) / CELL));
    const cell = (x: number, y: number): number => Math.floor(y / CELL) * wide + Math.floor(x / CELL);
    // a place is judged once for each way she is stopped there
    const judged = new Set<string>();
    const turn = travel.get(facingFor(way, 'down'))!;
    // from the far end on, so a long walk passes the starts that lie on its way
    const of = way[0] && way[1] ? ONE_IN.slanting : ONE_IN.straight;
    const mine = share ? starts.filter((p) => (((lineOf(p, way, share.apart) + share.seed + WAYS.indexOf(way)) % of) + of) % of === 0) : starts;
    for (const from of mine.toSorted((p, q) => (p[0] - q[0]) * way[0] + (p[1] - q[1]) * way[1] || p[0] - q[0] || p[1] - q[1])) {
      if (trod[cell(from[0], from[1])]) continue;
      walks++;
      const w = ground.walker(from[0], from[1]);
      let [turns, still, run, longest, pose, joined] = [0, 0, 0, 0, -1, 0];
      let last: readonly [number, number] = [0, 0];
      let held: readonly [number, number] = from;
      for (let f = 0; f < LONGEST * 60 && still < STOP_FRAMES && joined < JOINED; f++) {
        const [px, py] = [w.x, w.y];
        w.frame(way, DT, LIGHT_STEP_MS, ground.open, ground.discs);
        frames++;
        const [dx, dy] = [w.x - px, w.y - py];
        const step = Math.hypot(dx, dy);
        if (dx * last[0] + dy * last[1] < -0.25) turns++;
        if (step > 0.2) last = [dx, dy];
        still = step < STOP_SHARE * PACE ? still + 1 : 0;
        const now = Math.floor(w.walked / turn);
        run = step === 0 ? 0 : now === pose ? run + 1 : 1;
        pose = now;
        if (run > longest) [longest, held] = [run, [w.x, w.y]];
        const c = cell(w.x, w.y);
        joined = trod[c] && trod[c] !== walks ? joined + 1 : 0;
        trod[c] ||= walks;
      }
      const at = [w.x, w.y] as const;
      if (turns > TURNS) faults.push({ kind: 'tremble', from, way, at, n: turns });
      if (longest > POSE) faults.push({ kind: 'pose', from, way, at: held, n: longest });
      if (still < STOP_FRAMES) continue;
      stops++;
      const key = `${Math.round(at[0])},${Math.round(at[1])}`;
      if (judged.has(key)) continue;
      judged.add(key);
      if (!seen(at[0], at[1])) faults.push({ kind: 'unseen', from, way, at, n: 1 });
      if (wayPast(ground.free, at[0], at[1], way)) faults.push({ kind: 'stall', from, way, at, n: 1 });
    }
  }
  return { walks, frames, stops, faults };
}

/** The tile of a place, as the map names it. */
export const tileOf = ([x, y]: readonly [number, number]): string => `${Math.floor(x / ART_PX)},${Math.floor(y / ART_PX)}`;
