/**
 * The town's people alive where they stand (public #1523): Maru (the elder) in the valley and Pell (the trader) behind the counter of the shop (scenes/room.ts) play their own sheets - a quiet idle loop, a turn toward the player
 * who comes near, and a small action of their own when spoken to and now and then when alone - instead of one still with a breath and a blink laid over it.
 *
 * Pure: no Phaser, no clock of its own, no randomness beyond `feel.ts seed`. The scene (`scenes/world.ts`, `scenes/room.ts`) hands `step` the time, where the player stands and what sheets the kit holds; `step`
 * answers by writing what to show into the person's `Mind`. A person whose idle sheet is not in the kit is not alive at all (`aliveWith`): the scene keeps the still, the breath and the blink
 * it has today, so this code can land before the pictures. Where a sheet has its own breath and blink the scene lays neither over it, never both.
 *
 * The sheets are named by their person, move and view: `chars/maru_idle_front`, `chars/maru_idle_left`, `chars/maru_idle_back`, `chars/maru_shift_front` ... `chars/pell_show_front`.
 * A view that faces right is the left sheet flipped (`Mind.flip`); the actions are drawn from the front only, so a person turns to the front for one.
 *
 * Where it sits in the skill tree: nowhere a player grows in; it changes only how two people are drawn.
 */
import type { Bundle } from '@game/kernel';

import { seed } from './feel';

export type Person = 'maru' | 'pell';
export type View = 'front' | 'left' | 'back';

/** What a person is: who they are by the sprite their NPC file names, and the small actions of their own (each one front sheet, `<person>_<action>_front`). */
export interface PersonSpec {
  person: Person;
  actions: readonly string[];
}

/** By the kit path of the NPC's still (`core/base-kit:chars/elder` is `chars/elder`): the elder is Maru. */
export const PEOPLE: Readonly<Record<string, PersonSpec>> = {
  'chars/elder': { person: 'maru', actions: ['shift', 'beard', 'sky'] },
  // the actions wait for their sheets: one the kit does not hold is skipped, so today Pell stands, breathes and turns
  'chars/trader': { person: 'pell', actions: ['show', 'count', 'sash'] },
};

/** The kit path of a person's sheet. */
export const sheetPath = (person: Person, move: string, view: View): string => `chars/${person}_${move}_${view}`;

/** The person an NPC's sprite ref names, or undefined for anyone not alive in this way. */
export function personOf(spriteRef: string): PersonSpec | undefined {
  return PEOPLE[spriteRef.slice(spriteRef.indexOf(':') + 1)];
}

/** How far beside the middle of their tile a character is drawn, art px (64 a tile): what their slot names with the tile (`dx`), for a place with something drawn close on one side. */
export function besideOf(b: Bundle, id: string): number {
  const slot = b.map.slots.find((s) => s.id === b.npcs[id]?.place.slot);
  return slot?.tiles_for === undefined ? slot?.tiles?.[0]?.dx ?? 0 : 0;
}

/** ms a frame of any of their sheets shows: the cut of every one of them is made at 120 ms a frame (`wm.sh`, townsfolk lane). */
export const FRAME_MS = 120;

/** What the kit holds of a person's sheets: whether one exists and how many frames it has. */
export interface Sheets {
  has(move: string, view: View): boolean;
  frames(move: string, view: View): number;
}

/** Alive only with the idle sheet from the front: the rest of the sheets are used where they are and fall back to it where they are not. */
export const aliveWith = (sheets: Sheets): boolean => sheets.has('idle', 'front') && sheets.frames('idle', 'front') > 0;

export const TURN = {
  /** tiles: a player nearer than this makes the person turn to them */
  near: 4,
  /** tiles: and a person already turned looks on until the player is further than this (the hysteresis) */
  leave: 5.5,
  /** tiles: the other axis must win by this much before the facing changes between the side and the front or back */
  bias: 0.45,
  /** tiles: and the player must be this far north or south of a person turned to the front or back before it flips to the other */
  level: 0.3,
  /** ms the player must stand still near a person before the person turns to them (the measured reaction of one game was 270 ms; the target is 150-300): a player who walks past without stopping turns nobody */
  delay: 250,
  /** tiles the player may move between two ticks and still count as standing still (a step of the walk is 0.04+ a tick; the game's own sway of the feet is far below) */
  still: 0.02,
} as const;

export const THUNDER = {
  /** ms from the thunder to the look up at the sky: a person's own reaction, as for the turn */
  delay: 250,
  /** ms after which a thunder is past: a person who was busy with an action or away until then does not look up any more */
  late: 2000,
  /** ms a person in a room looks to the window after a near one */
  glance: 2200,
} as const;

export const FALL = {
  /** tiles: the full-volume reach of DISTANCES.fall */
  earshot: 5,
  delay: THUNDER.delay,
  late: THUNDER.late,
  /** ms to hold the facing, enough to read it over one idle loop */
  hold: 1200,
  /** ms after a turn to let a run of nearby falls pass without swivelling again */
  cooldown: 4000,
} as const;

export const ALONE = {
  /** ms until the first action of a person alone, then between actions: a floor and a spread from the person's id and the number of actions so far */
  first: 5000,
  min: 14000,
  spread: 16000,
  /** ms a person whose player is near waits at least before an action alone (so one is not owed the moment the player walks off) */
  after: 4000,
} as const;

type Facing = { view: View; flip: boolean };
interface FallAttention {
  noise: { at: number; dx: number; dy: number } | undefined;
  glance?: { facing: Facing; resume: Facing; until: number } | undefined;
  quietUntil: number;
}

/** What one person is doing now. Written by `step`, read by the scene; one per person, nothing is allocated a frame. */
export interface Mind {
  id: string;
  /** the view shown and whether it is mirrored (the right-facing view is the left sheet flipped) */
  view: View;
  flip: boolean;
  /** the move shown: `idle` or the name of an action, and the frame of it */
  move: string;
  frame: number;
  /** a player is within turning distance (with the hysteresis) */
  near: boolean;
  /** the action running, or null, and when it began (ms) */
  action: string | null;
  since: number;
  /** when the next action alone is due (ms) and how many actions have been played (the seed of the wait) */
  nextAlone: number;
  acted: number;
  /** where in the person's list of actions the next one is looked for (a missing sheet is skipped, and the rotation goes on after the one played) */
  turn: number;
  /** the time of the last word spoken to the person that has been answered */
  spoken: number;
  /** the time of the last thunder that has been answered or let pass */
  heard: number;
  /** until when the person looks to the window (ms) */
  glancing: number;
  /** Pending noise and the pose it briefly holds. Present only around a fall. */
  fall?: FallAttention | undefined;
  /** the player's place relative to the person at the last tick (tiles), and since when it has not moved (ms): the turn waits for the player to stop */
  px: number;
  py: number;
  stillSince: number;
  /** the person has turned to the player who stopped near, and looks on until the player leaves (TURN.leave) */
  turned: boolean;
}

export function newMind(id: string, now: number): Mind {
  return { id, view: 'front', flip: false, move: 'idle', frame: 0, near: false, action: null, since: 0, nextAlone: now + ALONE.first + (seed(id, 99) % ALONE.spread), acted: 0, turn: 0, spoken: -1, heard: -1, glancing: -1, px: 0, py: 0, stillSince: now, turned: false };
}

/**
 * Where a person turns to when the player stands `dx` tiles east and `dy` tiles south of them. The longer axis wins, with a bias to keep the facing it has (no flicker on a
 * diagonal): south is the front, north the back, west the left sheet and east the same sheet flipped.
 */
export function viewToward(dx: number, dy: number, view: View, flip: boolean): { view: View; flip: boolean } {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const side = view === 'left';
  const toSide = side ? ax + TURN.bias > ay : ax > ay + TURN.bias;
  if (toSide) return { view: 'left', flip: side && Math.abs(dx) < 0.05 ? flip : dx > 0 };
  if (view !== 'left' && ay < TURN.level) return { view, flip: false };
  return { view: dy < 0 ? 'back' : 'front', flip: false };
}

export interface Look {
  /** ms on the scene's clock */
  now: number;
  /** tiles: where the player stands relative to the person (east and south are positive) */
  dx: number;
  dy: number;
  /** the time the player last spoke to this person, if ever (ms, the same clock) */
  spokenAt: number | undefined;
  /** the time of the last thunder (ms, the same clock), for a person who stands outside, or of the last near one for a person in a room */
  thunderAt?: number | undefined;
  /** in a room: where the window is from their head (tiles). A thunder turns them there, and not to the sky */
  window?: { dx: number; dy: number } | undefined;
  /** the player is in a talk with this person */
  talking?: boolean;
  /** the motion setting (config RICH.motion): off, a person turns but stands on the first frame and plays no action of their own */
  motion: boolean;
  sheets: Sheets;
}

/** The next action whose sheet the kit holds, in the person's order, or undefined. */
function pick(spec: PersonSpec, m: Mind, sheets: Sheets): string | undefined {
  const n = spec.actions.length;
  for (let i = 0; i < n; i++) {
    const at = (m.turn + i) % n;
    const a = spec.actions[at]!;
    if (sheets.has(a, 'front')) {
      m.turn = at + 1;
      return a;
    }
  }
  return undefined;
}

function begin(m: Mind, look: Look, a: string | undefined): void {
  if (a === undefined) return;
  m.action = a;
  m.since = look.now;
  m.acted += 1;
  m.nextAlone = look.now + ALONE.min + (seed(m.id, m.acted) % ALONE.spread);
}

/** A thunder: once it has reached them they look up at the sky, once, or in a room turn to the window. A talk lets it pass; an action that runs ends first, and one that ends too late lets it pass too. */
function hear(spec: PersonSpec, m: Mind, look: Look, at: number): void {
  const since = look.now - at;
  // a look up that already runs is the answer
  if (look.talking || !look.motion || m.action === 'sky' || since > THUNDER.late) m.heard = at;
  else if (since >= THUNDER.delay && m.action === null) {
    m.heard = at;
    if (look.window && spec.actions.includes('sky')) m.glancing = look.now + THUNDER.glance;
    else if (spec.actions.includes('sky') && look.sheets.has('sky', 'front')) begin(m, look, 'sky');
  }
}

/** A tree or rock comes down. The scene calls this only for people standing there. */
export function noticeFall(m: Mind, at: number, dx: number, dy: number): void {
  if ((dx === 0 && dy === 0) || dx * dx + dy * dy > FALL.earshot ** 2) return;
  const fall = (m.fall ??= { noise: undefined, quietUntil: -Infinity });
  if (at >= fall.quietUntil) fall.noise = { at, dx, dy };
}

/** A log going into the fire uses the fall turn, if the listener is free at the feed. */
export function noticeFireFeed(m: Mind, at: number, dx: number, dy: number, unavailable = false): void {
  if (unavailable || m.action !== null || at < m.glancing) return;
  noticeFall(m, at, dx, dy);
}

function turnToFall(m: Mind, look: Look, fall: FallAttention): Facing | undefined {
  const { now, sheets } = look;
  const unavailable = look.talking || !look.motion;
  const busy = m.action !== null || now < m.glancing;
  if (fall.glance) {
    if (now < fall.glance.until && !unavailable && !busy) return fall.glance.facing;
    // Resume the facing the ordinary player turn was using before the fall.
    m.view = fall.glance.resume.view;
    m.flip = fall.glance.resume.flip;
    fall.glance = undefined;
  }
  const noise = fall.noise;
  if (noise) {
    const age = now - noise.at;
    if (unavailable || age > FALL.late) fall.noise = undefined;
    else if (!busy && age >= FALL.delay) {
      fall.noise = undefined;
      const side = Math.abs(noise.dx) > Math.abs(noise.dy);
      const view = side ? 'left' : noise.dy < 0 ? 'back' : 'front';
      if (sheets.has('idle', view)) {
        const facing: Facing = { view, flip: side && noise.dx > 0 };
        fall.glance = { facing, resume: { view: m.view, flip: m.flip }, until: now + FALL.hold };
        fall.quietUntil = now + FALL.cooldown;
        return facing;
      }
    }
  }
  if (!fall.noise && now >= fall.quietUntil) m.fall = undefined;
  return undefined;
}

const frameOf = (elapsed: number, frames: number, ms: number): number => Math.floor(Math.max(0, elapsed) / Math.max(1, ms)) % Math.max(1, frames);

/**
 * One tick of one person: decide what they do and write what to show into the mind.
 * - Spoken to (a word newer than the last answered): an action, if none is running.
 * - A thunder, outside and not in a talk: the look up at the sky, once.
 * - In a room it is a turn to the window for a moment, by whoever looks up outside.
 * - A nearby fall holds an idle facing for a moment after any action already running.
 * - Alone (the player further than the turning distance): an action every 14 to 30 s, the first after 5 to 21 s.
 * - Near: turned to the player; an action turns the person to the front for its length and back again after.
 * - Otherwise: the idle loop, from the front.
 * The idle loop's frame follows the clock, so a turn does not restart it; an action plays once from its first frame.
 */
export function step(spec: PersonSpec, m: Mind, look: Look): void {
  const { now, sheets } = look;
  const dist = Math.hypot(look.dx, look.dy);
  m.near = m.near ? dist <= TURN.leave : dist <= TURN.near;
  // the player's own movement, not the person's: has the offset changed since the last tick?
  if (Math.hypot(look.dx - m.px, look.dy - m.py) > TURN.still) m.stillSince = now;
  m.px = look.dx;
  m.py = look.dy;
  if (!m.near) m.turned = false;
  else if (!m.turned && now - m.stillSince >= TURN.delay) m.turned = true;
  if (!look.motion) m.action = null;
  else if (m.action !== null && now - m.since >= sheets.frames(m.action, 'front') * FRAME_MS) m.action = null;
  if (look.spokenAt !== undefined && look.spokenAt > m.spoken) {
    m.spoken = look.spokenAt;
    if (m.action === null && look.motion) begin(m, look, pick(spec, m, sheets));
  }
  if (look.thunderAt !== undefined && look.thunderAt > m.heard) hear(spec, m, look, look.thunderAt);
  const fall = m.fall;
  const fallView = fall && turnToFall(m, look, fall);
  if (m.near) m.nextAlone = Math.max(m.nextAlone, now + ALONE.after);
  else if (look.motion && m.action === null && now >= m.nextAlone && now >= m.glancing && !fallView) begin(m, look, pick(spec, m, sheets));
  if (m.action !== null) {
    m.view = 'front';
    m.flip = false;
    m.move = m.action;
    m.frame = Math.min(sheets.frames(m.action, 'front') - 1, Math.floor(Math.max(0, now - m.since) / FRAME_MS));
    return;
  }
  const glance = now < m.glancing && look.motion && !look.talking ? look.window : undefined;
  const want = fallView ?? (glance ? viewToward(glance.dx, glance.dy, m.view, m.flip) : m.near && m.turned ? viewToward(look.dx, look.dy, m.view, m.flip) : { view: 'front' as View, flip: false });
  // a view whose idle sheet the kit does not hold is the front's
  const has = sheets.has('idle', want.view);
  m.view = has ? want.view : 'front';
  m.flip = has ? want.flip : false;
  m.move = 'idle';
  m.frame = look.motion ? frameOf(now, sheets.frames('idle', m.view), FRAME_MS) : 0;
}
