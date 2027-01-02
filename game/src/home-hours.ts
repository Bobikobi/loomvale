/**
 * A character with a house is at home during their hours. Maru also goes in for a downpour.
 * Both reasons require the home's `when`. Without his key, Maru stays where the player can reach him.
 *
 * Pure: no Phaser and no clock of its own. The world scene asks once a game minute and moves him (`homeMove`, `wayAt`); his room asks as the player steps in. The kernel does not know of it:
 * taking and handing in work asks for a tile beside his place, and the doorstep, where the session keeps a player who is inside, is one.
 *
 * Where it sits in the skill tree: nowhere a player grows in.
 */
import { type Bundle, type PublicState, cardAt, dayOf, holds, hourOf, minuteOfDay, skyNumber, worldSky } from '@game/kernel';
import { airCard, frontRainAt, frontsOf, type AirCard, type Front } from './air';
import { HOUSE_NIGHT } from './light';
import { type Sheets, type View, personOf, sheetPath } from './townsfolk';
import { TILE_ART_PX, WALK_PACE, type WalkPace } from './townwalk';

/** The hours a home holds its owner when it names none: the night, as the kernel's `isNight` has it. */
export const HOME_HOURS: readonly [number, number] = [20, 5];

/** Whether an hour lies in a home's hours, from (inclusive) to (exclusive); a later from than to runs over midnight. */
export function atHomeHour([from, to]: readonly [number, number], hour: number): boolean {
  return from <= to ? hour >= from && hour < to : hour >= from || hour < to;
}

const MARU = 'core/elder';
const DOWNPOUR = 0.72;
const RAIN_EASED = 0.12;
const DRY_MINUTES = 30;

const homeFronts = new WeakMap<Bundle, { number: number; card: AirCard; fronts: readonly Front[] }>();

/** Each front rises once to its peak, then falls. Remember the peak and give the tail time to pass. */
function shelterFromRain(b: Bundle, state: PublicState, door: readonly [number, number], tick: number): boolean {
  const length = b.params.day_length_ms;
  const day = dayOf(b, tick);
  const number = skyNumber(state, day);
  let plan = homeFronts.get(b);
  if (plan?.number !== number) {
    const [x, y] = door;
    const base = b.map.cards?.find((c) => c.id === b.map.card);
    if (!base?.air) return false;
    const card = airCard(base, cardAt(b, x, y));
    // A pre-shared-sky save can see different rain from Maru until its next noon.
    const before = worldSky(b, state, x, y, day - 1);
    const fronts = [
      ...frontsOf(before, worldSky(b, state, x, y, day - 2), card, length)
        .map((front) => ({ ...front, first: front.first - length })),
      ...frontsOf(worldSky(b, state, x, y, day), before, card, length),
    ];
    plan = { number, card, fronts };
    homeFronts.set(b, plan);
  }
  const { card, fronts } = plan;
  const minute = length / 1440;
  const at = Math.floor((tick - day * length) * 1440 / length) * minute;
  return fronts.some((front) => {
    const peak = front.first + front.onset;
    if (at < front.first || at >= peak + front.body + DRY_MINUTES * minute) return false;
    const rain = (when: number) => frontRainAt([front], card, when, length);
    return rain(Math.min(at, peak)) >= DOWNPOUR &&
      rain(Math.max(peak, at - DRY_MINUTES * minute)) >= RAIN_EASED;
  });
}

/** Whether this character is at home at `tick`, for this player. False for everyone without a house. */
export function homeNow(b: Bundle, state: PublicState, npcId: string, tick: number): boolean {
  const home = b.npcs[npcId]?.home;
  if (!home || (home.when !== undefined && !holds(b, state, home.when, tick))) return false;
  return atHomeHour(home.hours ?? HOME_HOURS, hourOf(b, tick)) ||
    (npcId === MARU && shelterFromRain(b, state, home.door, tick));
}

/** ms of the valley's clock from their last step in to the first light in their window: the door swings shut (door-leaf.ts CLOSE_MS), then a breath in the dark while they light the lamp. */
export const LAMP_MS = 1000;

/**
 * How lit the windows of a character's house are, 0 to 1, for a player they go home for: from a moment after they came in (`cameIn`, the tick; -Infinity where the clock jumped over it) until their hours or shelter end, dark
 * by the minute they walk out. It comes and goes in the houses' own steps, one a game minute (light.ts houseLit). Undefined where they have no house or do not go home for this player (Maru without his
 * key): their windows then keep the hours every house has.
 */
export function homeLamp(b: Bundle, state: PublicState, npcId: string, tick: number, inside: boolean, cameIn: number): number | undefined {
  const home = b.npcs[npcId]?.home;
  if (!home || (home.when !== undefined && !holds(b, state, home.when, tick))) return undefined;
  const hours = home.hours ?? HOME_HOURS;
  if (!inside || !homeNow(b, state, npcId, tick)) return 0;
  const since = tick - cameIn - LAMP_MS;
  if (since < 0) return 0;
  const left = atHomeHour(hours, hourOf(b, tick)) ? (hours[1] * 60 - minuteOfDay(b, tick) + 1440) % 1440 : Infinity;
  const lit = Math.floor((since * 1440) / b.params.day_length_ms) + 1;
  return Math.min(1, lit / HOUSE_NIGHT.fade, left / HOUSE_NIGHT.fade);
}

/** What stands on their tile in the open while they are away from it: the tile stays closed to a body, so something has to be there. A pot of their herb, from the kit. */
export const LEFT_OUTSIDE = 'core/base-kit:props/potted_herb';

/** ms of the valley's clock between two looks over which nobody walks: a load, a night slept or a visit to a room puts a character straight in their place. */
export const JUMP_MS = 3000;

export function homeClockJumped(previous: number | undefined, tick: number): boolean {
  return previous === undefined || Math.abs(tick - previous) > JUMP_MS;
}

const WALK_VIEWS: readonly View[] = ['left', 'back', 'front'];

/** The pace a person walks between their place and their door at, or undefined while a walk sheet of theirs is missing: then they change place only where nobody sees it (`homeMove`). */
export function homePace(person: string | undefined, sheets: Sheets | undefined): WalkPace | undefined {
  const pace = person === undefined ? undefined : WALK_PACE[person];
  return pace && sheets && WALK_VIEWS.every((v) => sheets.has('walk', v)) ? pace : undefined;
}

/**
 * What a character's home still lacks before they may walk through its door: a walk sheet and a standing one (someone in the way stops them) from the side, from behind and from the front, and their own pace. Empty when nothing is missing.
 * The build refuses a home that lacks any (tools/src/assemble.ts), so nobody is seen to change place with no walk.
 */
export function walkMissing(spriteRef: string, has: (ref: string) => boolean): string[] {
  const spec = personOf(spriteRef);
  if (!spec) return ['sheets of their own (game/src/townsfolk.ts PEOPLE)'];
  const kit = spriteRef.slice(0, spriteRef.indexOf(':') + 1);
  const missing = (['walk', 'idle'] as const).flatMap((set) => WALK_VIEWS.map((v) => `${kit}${sheetPath(spec.person, set, v)}`)).filter((ref) => !has(ref));
  if (!WALK_PACE[spec.person]) missing.push(`a pace for "${spec.person}" (game/src/townwalk.ts WALK_PACE)`);
  return missing;
}

export interface MoveAsk {
  /** at home by `homeNow`, and where the character is drawn */
  want: boolean;
  inside: boolean;
  /** the valley's clock jumped since the last look (JUMP_MS), or this is the first look */
  jumped: boolean;
  /** their place or their door is in the view */
  seen: boolean;
  /** a walk is drawn for them and motion is on */
  walks: boolean;
  /** nobody stands on the way between their place and their door, and nobody else is on a way of their own */
  clear: boolean;
}

/**
 * What a character does about it now: nothing, change place at once, or walk. Nobody is seen to change place with no walk: while none is drawn for them they stay where they were until their place and
 * their door are out of view, or the player goes through a door. A walk waits while the player stands in the way.
 */
export function homeMove(a: MoveAsk): 'stay' | 'place' | 'walk' {
  if (a.want === a.inside) return 'stay';
  if (a.jumped || !a.seen) return 'place';
  return a.walks && a.clear ? 'walk' : 'stay';
}

export type Point = readonly [number, number];

/**
 * The way in, in world px: from the character's place along the step to the middle of the door, then up to its sill. The way out is the same points from the other end.
 * A place below the door, less than a quarter of the way to its side, is walked from in one leg that leans: two short turns for a few px read as a twitch.
 */
export function wayIn(place: Point, doorX: number, sill: number): Point[] {
  if (Math.abs(doorX - place[0]) * 4 < place[1] - sill) return [place, [doorX, sill]];
  return [place, [doorX, place[1]], [doorX, Math.min(place[1], sill)]];
}

export interface OnWay {
  x: number;
  y: number;
  view: View;
  /** the left sheet mirrored: walking east */
  flip: boolean;
  done: boolean;
}

/** Where a character stands `walked` px along a way of straight legs (one that leans is seen as its longer side), and the view they are seen from: east and west from the side, north from the back, south from the front. */
export function wayAt(way: readonly Point[], walked: number): OnWay {
  let left = Math.max(0, walked);
  let at: OnWay = { x: way[0]![0], y: way[0]![1], view: 'front', flip: false, done: false };
  for (let i = 1; i < way.length; i++) {
    const [ax, ay] = way[i - 1]!;
    const [bx, by] = way[i]!;
    const len = Math.abs(bx - ax) + Math.abs(by - ay);
    if (len === 0) continue;
    const t = Math.min(1, left / len);
    const side = Math.abs(bx - ax) > Math.abs(by - ay);
    at = { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, view: side ? 'left' : by < ay ? 'back' : 'front', flip: side && bx > ax, done: false };
    if (left < len) return at;
    left -= len;
  }
  return { ...at, done: true };
}

/** A cut has two planted feet. Visit each new plant at its own point on the route, before the walker disappears at the end. */
export function homeFootfalls(
  way: readonly Point[], pace: WalkPace, before: number, walked: number, tilePx: number, visit: (at: OnWay, foot: number) => void,
): void {
  const spacing = (pace.poses / 2) * pace.stepArtPx * tilePx / TILE_ART_PX;
  const last = Math.floor(walked / spacing);
  for (let foot = Math.floor(before / spacing) + 1; foot <= last; foot++) {
    const at = wayAt(way, foot * spacing);
    if (at.done) return;
    visit(at, foot);
  }
}

/** Whether a body at `p` stands on the way within `reach` px of any point of it from `walked` on. */
export function onWay(way: readonly Point[], p: Point, reach: number, walked = 0): boolean {
  let gone = 0;
  for (let i = 1; i < way.length; i++) {
    const [ax, ay] = way[i - 1]!;
    const [bx, by] = way[i]!;
    const len = Math.abs(bx - ax) + Math.abs(by - ay);
    const from = len === 0 ? 1 : Math.max(0, (walked - gone) / len);
    gone += len;
    if (from > 1) continue;
    const sx = ax + (bx - ax) * from;
    const sy = ay + (by - ay) * from;
    // the leg's nearest point to the body, for a leg along one axis, or one that leans by a few px
    const nx = Math.min(Math.max(p[0], Math.min(sx, bx)), Math.max(sx, bx));
    const ny = Math.min(Math.max(p[1], Math.min(sy, by)), Math.max(sy, by));
    if (Math.abs(p[0] - nx) < reach && Math.abs(p[1] - ny) < reach) return true;
  }
  return false;
}
