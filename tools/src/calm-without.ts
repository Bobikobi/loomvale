/**
 * Before a film of an animal's answer to something, the same stand is played without the cause: there every animal the film is of stays calm to its end, or the film would show one that minded the
 * player anyway. On 24.12 a stand was chosen for one calm moment; its hare and its sparrows noticed her before the first blow (#2009). The kernel alone, no browser: a second for a stand.
 */
import { type Bundle, type State, type WildWorld, wildShown, wildStep, wildWorld } from '@game/kernel';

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
}

/** What sets it off, called before every pulse with the ms since it begins (below 0 before that) and the game ms. */
export type Cause = (world: WildWorld, ms: number, tick: number) => void;

export interface Answer { spot: number; kind: string; /** ms since the cause begins: when it is first seen to mind something without the cause, and with it */ without?: number; with?: number }

/** How long the opening of a film is held before the cause: calm is asked of that too. */
export const OPENING_MS = 1500;
const MINDS = new Set(['ALERT', 'FLEE', 'SLEEP']);

function play(b: Bundle, shut: readonly number[], start: State, p: Stand, cause?: Cause): Map<number, { kind: string; at?: number }> {
  const s = structuredClone(start);
  s.player.at = [p.stand[0], p.stand[1]];
  const world = wildWorld(b, shut);
  const out = new Map<number, { kind: string; at?: number }>();
  for (let ms = -p.waitMs; ms <= p.longMs; ms += b.params.wild.tick_ms) {
    const tick = p.tick + p.waitMs + ms;
    cause?.(world, ms, tick);
    wildStep(b, world, s, { face: [p.face[0], p.face[1]], gait: 'still', asleep: false }, tick);
    if (ms < -Math.min(OPENING_MS, p.waitMs)) continue;
    for (const spot of p.who) {
      const a = world.animals.find((q) => q.spot === spot);
      const seen = out.get(spot) ?? { kind: a?.kind ?? 'nobody' };
      if (seen.at === undefined && (!a || !wildShown(a) || MINDS.has(a.c.state))) seen.at = ms;
      out.set(spot, seen);
    }
  }
  return out;
}

export function answers(b: Bundle, shut: readonly number[], start: State, p: Stand, cause: Cause): Answer[] {
  const [without, withIt] = [play(b, shut, start, p), play(b, shut, start, p, cause)];
  return p.who.map((spot) => ({ spot, kind: without.get(spot)!.kind, without: without.get(spot)!.at, with: withIt.get(spot)!.at }));
}

/** What keeps a stand from being filmed, in words; empty when every animal of it stays calm without the cause and answers it. */
export function notToFilm(b: Bundle, shut: readonly number[], start: State, p: Stand, cause: Cause): string[] {
  if (p.who.length === 0) return ['no animal is named'];
  return answers(b, shut, start, p, cause).flatMap((a): string[] => {
    const who = `${a.kind.replace('core/', '')}#${a.spot}`;
    if (a.without !== undefined) return [`${who} is not calm without the cause: ${(a.without / 1000).toFixed(1)} s from where it would begin`];
    if (a.with === undefined) return [`${who} does not answer the cause`];
    return a.with < 0 ? [`${who} is not calm before the cause`] : [];
  });
}
