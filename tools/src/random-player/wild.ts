/**
 * The valley's animals under a player who plays at random. The kernel steps them apart from the actions (`wildStep`), so
 * they have a walk of their own: the player comes near, throws a stone or a few somewhere, walks up to an animal, then lies
 * still. After every think `./rules` holds the animal to what it promises, and once the player has been still long enough
 * the whole valley is quiet again. Same seed, same valley.
 */
import {
  type Bundle,
  type State,
  type WildAnimal,
  awake,
  hourOf,
  newState,
  step,
  walkableFor,
  wildBlow,
  wildKindOf,
  wildNoise,
  wildStep,
  wildWorld,
} from '@game/kernel';

import { seeded } from './player';
import { type Before, type Fault, type Sound, checkThink } from './rules';

/** Thinks after the last sound within which every flight has ended: one scare runs through a group once. */
export const QUIET_THINKS = 60;
/** Thinks the valley is then watched, and must stay quiet. */
const WATCHED_THINKS = 20;

export interface WildPlayed {
  seed: number;
  /** what the walk really met: thinks checked, flights begun, loud sounds an animal was held to */
  thinks: number;
  flights: number;
  sounds: number;
  /** the latest think after the last sound at which an animal was still seen in flight */
  longest: number;
  faults: Fault[];
}

export function playWild(bundle: Bundle, seed: number, rounds: number): WildPlayed {
  const random = seeded(Math.imul(seed + 1, 0x85ebca6b));
  const int = (n: number): number => Math.floor(random() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)]!;
  const started = step(bundle, newState(bundle, seed), { t: 'start', race: pick(Object.keys(bundle.races).sort()), name: '' }, 0);
  if (!started.ok) throw new Error(started.error);
  const state: State = started.state;
  const world = wildWorld(bundle);
  const walk = walkableFor(bundle);
  const { tick_ms: pulse, think_ms: think } = bundle.params.wild;
  const perThink = Math.floor(think / pulse);
  const day = bundle.params.day_length_ms;
  const out: WildPlayed = { seed, thinks: 0, flights: 0, sounds: 0, longest: 0, faults: [] };
  const kinds = [...new Set(world.animals.map((a) => a.kind))].sort();
  /** tiles each animal has entered since its flight began */
  const ran = new Map<number, number>();
  let sounds: Sound[] = [];
  let ms = 0;
  let sense: Parameters<typeof wildStep>[3] = { face: [0, 1], gait: 'still', asleep: true };

  /** One pulse of the valley, every animal that thought in it held to the rules. */
  const tick = (): void => {
    ms += pulse;
    const before = world.animals.map((a): Before => ({ state: a.c.state, under: a.c.under === true, at: [a.c.at[0], a.c.at[1]], last: a.last }));
    const events = wildStep(bundle, world, state, sense, ms);
    const now = world.pulse * pulse;
    world.animals.forEach((a: WildAnimal, i) => {
      const was = before[i]!;
      // not thought now, or met again after a long absence: it settles rather than thinks
      if (a.last === was.last || was.last < 0 || a.last - was.last > think) return;
      const kind = wildKindOf(bundle, a.kind)!;
      if (events.some((e) => e.e === 'flee' && e.id === a.c.id)) {
        ran.set(a.spot, 0);
        out.flights += 1;
      }
      ran.set(a.spot, (ran.get(a.spot) ?? 0) + a.path.length);
      out.thinks += 1;
      const heard = sounds.filter((n) => now > n.ms && now <= n.ms + think);
      const boxed = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => !walk(was.at[0] + dx!, was.at[1] + dy!, state.player));
      for (const f of checkThink(kind, a, was, events, ran.get(a.spot)!, heard, awake(kind, hourOf(bundle, now)), boxed)) out.faults.push({ ...f, seed, step: out.thinks, tick: now });
    });
  };
  const wait = (thinks: number): void => {
    for (let i = thinks * perThink; i > 0; i--) tick();
  };
  /** A walkable tile some way from a point, else where the player already stands. */
  const stand = (at: readonly [number, number], from: number, to: number): void => {
    for (let i = 0; i < 40; i++) {
      const [x, y] = [at[0] + int(2 * to + 1) - to, at[1] + int(2 * to + 1) - to];
      if (Math.max(Math.abs(x - at[0]), Math.abs(y - at[1])) >= from && x >= 0 && y >= 0 && x < bundle.map.width && y < bundle.map.height && walk(x, y, state.player)) {
        state.player.at = [x, y];
        return;
      }
    }
  };

  for (let r = 0; r < rounds; r++) {
    // a day and an hour of daylight of its own: the valley has been long unwatched, so every animal settles anew
    ms = (r + 1) * day + Math.floor((((6 + int(13) + 12) % 24) * day) / 24);
    sounds = [];
    const kind = pick(kinds);
    const group = world.animals.filter((a) => a.kind === kind);
    const target = pick(group);
    stand(target.c.at, 3, 12);
    sense = { face: [0, 1], gait: 'still', asleep: true };
    wait(2 + int(6));
    for (let i = 1 + int(3); i > 0; i--) {
      const a = random() < 0.7 ? pick(group) : target;
      const roll = random();
      if (roll < 0.6) {
        // a stone, on the pulse or between two, near an animal or a few tiles off
        const at: [number, number] = [a.c.at[0] + int(13) - 6, a.c.at[1] + int(13) - 6];
        wildNoise(world, at, ms);
        sounds.push({ at, r: world.noises.at(-1)!.r, ms });
        out.sounds += 1;
      } else if (roll < 0.7) {
        wildBlow(bundle, world, [a.c.at[0] + int(5) - 2, a.c.at[1] + int(5) - 2], ms);
      } else {
        // the player walks up to it
        const gait = pick(['walk', 'run', 'sneak'] as const);
        for (let n = 2 + int(8); n > 0; n--) {
          const [x, y] = state.player.at;
          const to: [number, number] = [x + Math.sign(a.c.at[0] - x), y + (a.c.at[0] === x ? Math.sign(a.c.at[1] - y) : 0)];
          const face: [number, number] = [to[0] - x, to[1] - y];
          if (walk(to[0], to[1], state.player)) state.player.at = to;
          sense = { face, gait, asleep: false };
          wait(1);
        }
        sense = { face: [0, 1], gait: 'still', asleep: true };
      }
      for (let n = int(12 * perThink); n > 0; n--) tick();
    }
    // still and asleep from here on: nothing new to flee from
    for (let n = 1; n <= (QUIET_THINKS + WATCHED_THINKS) * perThink; n++) {
      tick();
      const flying = world.animals.filter((a) => a.stepped && a.c.state === 'FLEE');
      if (flying.length === 0) continue;
      const at = Math.ceil(n / perThink);
      out.longest = Math.max(out.longest, at);
      if (at <= QUIET_THINKS) continue;
      out.faults.push({ rule: 'unquiet', what: `${flying.length} of the ${flying[0]!.kind} still flee ${at} thinks after the last sound`, seed, step: out.thinks, tick: ms });
      break;
    }
    // a hunter in a chase or a guard at its place is left where it is: the next day settles it
  }
  return out;
}
