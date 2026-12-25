/**
 * No bite comes from a wolf that is not there: on the shipped valley, from every wild tile a wolf can notice her on, standing
 * or walking away, each bite the kernel tells lands while the wolf that bit is drawn beside her. A wolf that keeps its den is
 * drawn on its den and nowhere else; one with a round is drawn running after her (`wolfDrawn`), frame by frame as the scene
 * draws it. Reports come as the walk sends them: a tile at a time, and again the moment a bite falls due.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import {
  type Bundle,
  type Hazard,
  type State,
  distanceTo,
  gaitStepMs,
  hazardsOf,
  isSafe,
  newState,
  nightFalls,
  step,
  stepRuleFor,
  walkableFor,
  watchOf,
} from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { type Run, huntGround, wolfDrawn } from '../src/predator';
import { nextBiteAt } from '../src/telegraph';

type Tile = [number, number];
/** A den wolf stands in its den, so it bites only the tile beside it; a running one is drawn within two tiles. */
const DEN_TILES = 1;
const RUN_TILES = 2;
const FRAME_MS = 50;

let b: Bundle;
let wolves: readonly Hazard[];
/** the ground a drawn wolf runs on: read once, as nothing on these walks lights a fire or raises a camp */
let ground: (x: number, y: number) => boolean;
beforeAll(() => {
  b = loadBundle();
  wolves = hazardsOf(b).filter((h) => h.kind === 'predator');
});

function at(s: State, tile: Tile, tick: number): State {
  const out = structuredClone(s);
  Object.assign(out.player, { at: [...tile], movedAt: tick, busyUntil: tick });
  out.tick = tick;
  return out;
}

/** The tiles a walk away from `den` takes, a step at a time, each the open one farthest from it. */
function away(s: State, from: Tile, den: Hazard, steps: number): Tile[] {
  const open = walkableFor(b, true);
  const stepOpen = stepRuleFor(b);
  const seen = new Set([from.join()]);
  const path: Tile[] = [];
  let [x, y] = from;
  for (let i = 0; i < steps; i++) {
    const next = ([[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as Tile[])
      .filter((t) => !seen.has(t.join()) && open(t[0], t[1], s.player) && stepOpen(x, y, t[0], t[1]))
      .sort((p, q) => distanceTo(q, den.rect) - distanceTo(p, den.rect))[0];
    if (!next) break;
    seen.add(next.join());
    path.push(next);
    [x, y] = next;
  }
  return path;
}

/** Every bite of one night's quarter minute from `tile`, with how far the biter was drawn from her. */
function bites(s0: State, tile: Tile, path: readonly Tile[], tick0: number): { id: string; tiles: number; from: Tile; her: Tile }[] {
  ground ??= huntGround(b, s0, walkableFor(b));
  const runs = new Map<string, Run | undefined>();
  const told: { id: string; tiles: number; from: Tile; her: Tile }[] = [];
  const stepMs = gaitStepMs(b, s0, 'walk');
  let s = at(s0, tile, tick0);
  let i = 0;
  let nextStep = tick0;
  let again = tick0;
  for (let tick = tick0; tick < tick0 + 15_000; tick += FRAME_MS) {
    const due = s.player.chase ? nextBiteAt(b, s.player.chase) : Infinity;
    let to: Tile | undefined;
    if (tick >= nextStep && i < path.length) to = path[i++]!;
    else if (tick >= due || tick >= again) to = s.player.at as Tile;
    let hurt: string[] = [];
    if (to) {
      if (to !== s.player.at) nextStep = tick + stepMs;
      again = tick + 500;
      const r = step(b, s, { t: 'move', at: to }, tick);
      if (!r.ok) throw new Error(`move refused at ${to}: ${r.error}`);
      s = r.state;
      hurt = r.events.flatMap((e) => (e.e === 'hurt' && e.by === 'predator' ? [e.id!] : []));
      if (r.events.some((e) => e.e === 'fall')) i = path.length;
    }
    for (const h of wolves) {
      if (!h.round) continue;
      const drawn = wolfDrawn(b, h, s, tick, runs.get(h.id), ground);
      runs.set(h.id, drawn.run);
    }
    for (const id of hurt) {
      const h = wolves.find((w) => w.id === id)!;
      const spot: readonly [number, number] = h.round ? (runs.get(id)?.at ?? [-99, -99]) : [h.rect.x, h.rect.y];
      const her = s.player.at as Tile;
      told.push({ id, tiles: Math.max(Math.abs(spot[0] - her[0]), Math.abs(spot[1] - her[1])), from: tile, her: [...her] });
    }
    if (s.player.falls > s0.player.falls) break;
  }
  return told;
}

describe('every bite has its wolf beside her', () => {
  test('from every wild tile a wolf can notice her on, standing and walking away', () => {
    const start = step(b, newState(b, 7), { t: 'start', race: 'core/human', name: '' }, 0);
    if (!start.ok) throw new Error(start.error);
    const s0 = start.state;
    const open = walkableFor(b, true);
    const tick0 = nightFalls(b, 0) + 1000;
    const all: ReturnType<typeof bites> = [];
    const bitten = new Set<string>();
    for (const h of wolves) {
      const near: Tile[] = h.round
        ? watchOf(b, h).map((t) => [t[0], t[1]] as Tile)
        : Array.from({ length: b.map.height * b.map.width }, (_, n): Tile => [n % b.map.width, Math.floor(n / b.map.width)]).filter((t) => distanceTo(t, h.rect) <= h.reach);
      for (const tile of near) {
        if (!open(tile[0], tile[1], s0.player) || isSafe(b, s0, tile, tick0)) continue;
        for (const path of [[], away(s0, tile, h, 25)]) {
          for (const bite of bites(s0, tile, path, tick0)) {
            bitten.add(bite.id);
            all.push(bite);
          }
        }
      }
    }
    // the check is not empty: each wolf of the valley did bite on some of these walks
    expect([...bitten].sort()).toEqual(wolves.map((h) => h.id).sort());
    const unseen = all.filter((x) => x.tiles > (wolves.find((h) => h.id === x.id)!.round ? RUN_TILES : DEN_TILES));
    expect(unseen.slice(0, 12), `${unseen.length} of ${all.length} bites had no wolf beside her`).toEqual([]);
  }, 120_000);
});
