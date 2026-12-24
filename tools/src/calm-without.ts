/**
 * Before a film of an animal's answer to something, the same stand is played without the cause: there every animal the film is of stays calm to its end, or the film would show one that minded the
 * player anyway. On 24.12 a stand was chosen for one calm moment; its hare and its sparrows noticed her before the first blow (#2009). The kernel alone, no browser: a second for a stand.
 */
import { type Bundle, type State, type WildAnimal, type WildWorld, wildShown, wildStep, wildWorld } from '@game/kernel';

type Tile = readonly [number, number];

export interface Stand {
  /** where she stands and the way she faces, a unit step */
  stand: Tile;
  face: Tile;
  /** the game ms she is put there at, how long she has stood there when the cause begins, and how long the film goes on after that */
  tick: number;
  waitMs: number;
  longMs: number;
  /** the animals the film is of, by their spot on the map */
  who: readonly number[];
  /** what counts as its answer; left out, that it minds something. With another answer (a way to its tree) it may mind nothing at all while the cause lasts */
  answer?: (a: WildAnimal) => boolean;
}

/** What sets it off, called before every pulse with the ms since it begins (below 0 before that) and the game ms. The rain of that moment, in thousandths, when the cause is the sky. */
export type Cause = (world: WildWorld, ms: number, tick: number) => number | void;

export interface Answer { spot: number; kind: string; /** ms since the cause begins: when it is first seen to mind something without the cause, and with it */ without?: number; with?: number; /** when it minds something else while the cause lasts */ scared?: number }

/** How long the opening of a film is held before the cause: calm is asked of that too. */
export const OPENING_MS = 1500;
const MINDS = new Set(['ALERT', 'FLEE', 'SLEEP']);
const minds = (a: WildAnimal): boolean => MINDS.has(a.c.state) || (!wildShown(a) && !a.c.cover);

interface Played { kind: string; minds?: number; answers?: number }
function play(b: Bundle, land: Land, start: State, p: Stand, cause?: Cause): Map<number, Played> {
  const s = structuredClone(start);
  s.player.at = [p.stand[0], p.stand[1]];
  const world = wildWorld(b, land.shut, undefined, land.crowns);
  const out = new Map<number, Played>();
  for (let ms = -p.waitMs; ms <= p.longMs; ms += b.params.wild.tick_ms) {
    const tick = p.tick + p.waitMs + ms;
    const rain = cause?.(world, ms, tick) || 0;
    wildStep(b, world, s, { face: [p.face[0], p.face[1]], gait: 'still', asleep: false, rain }, tick);
    if (ms < -Math.min(OPENING_MS, p.waitMs)) continue;
    for (const spot of p.who) {
      const a = world.animals.find((q) => q.spot === spot);
      const seen = out.get(spot) ?? { kind: a?.kind ?? 'nobody' };
      if (!a || minds(a)) seen.minds ??= ms;
      if (!a || (p.answer ?? minds)(a)) seen.answers ??= ms;
      out.set(spot, seen);
    }
  }
  return out;
}

/** What the land draws finer than the map, as the game hands it to the kernel (painted-wild.ts). */
export interface Land { shut: readonly number[]; crowns?: readonly number[] }

export function answers(b: Bundle, land: Land, start: State, p: Stand, cause: Cause): Answer[] {
  const [without, withIt] = [play(b, land, start, p), play(b, land, start, p, cause)];
  return p.who.map((spot) => ({ spot, kind: without.get(spot)!.kind, without: without.get(spot)!.minds, with: withIt.get(spot)!.answers, ...(p.answer ? { scared: withIt.get(spot)!.minds } : {}) }));
}

/** What keeps a stand from being filmed, in words; empty when every animal of it stays calm without the cause and answers it. */
export function notToFilm(b: Bundle, land: Land, start: State, p: Stand, cause: Cause): string[] {
  if (p.who.length === 0) return ['no animal is named'];
  return answers(b, land, start, p, cause).flatMap((a): string[] => {
    const who = `${a.kind.replace('core/', '')}#${a.spot}`;
    if (a.without !== undefined) return [`${who} is not calm without the cause: ${(a.without / 1000).toFixed(1)} s from where it would begin`];
    if (a.with === undefined) return [`${who} does not answer the cause`];
    if (a.scared !== undefined) return [`${who} minds something else ${(a.scared / 1000).toFixed(1)} s from where the cause begins`];
    return a.with < 0 ? [`${who} is not calm before the cause`] : [];
  });
}
