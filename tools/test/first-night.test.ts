/**
 * The first night on the SHIPPED map (GAME_RULES section 2, the 8-10 minute rung: never something that hunts; the
 * owner, 2026-10-10: the danger starts one step inside the arch). The opening ends with a walk after dark, so its road
 * stays out of every predator's sight, its last walk also out of the pit, and the camp's edge is where a wolf is met.
 * The wolves still hunt off that road, and none of them lies where it takes something else away: every herb bush keeps a
 * safe side at night, and no den stops a stone thrown from its spot.
 * The same promise was once held on the frozen pixel map alone, and the redrawn valley broke it unseen.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';

import {
  type Bundle,
  type Hazard,
  type Rect,
  type State,
  campTile,
  findSlot,
  hazardsOf,
  hpCap,
  inRect,
  isSafeGround,
  makeStepRule,
  makeWalkable,
  near,
  newState,
  nightFalls,
  npcTile,
  step,
  watchOf,
  windowOpen,
} from '@game/kernel';

import { REPO_ROOT } from '../src/load.js';
import { type CrownsFile, type Standing, HIDDEN_PCT, hiddenShare, pieceCover, setCovers } from '../src/node-crowns.js';
import { CELL, SCENE, footOf } from '../src/valley-overlap.js';
import { type Tile, loadBundle } from './helpers/world.js';

let b: Bundle;
let walkable: ReturnType<typeof makeWalkable>;
let stepOpen: ReturnType<typeof makeStepRule>;

beforeAll(() => {
  b = loadBundle();
  walkable = makeWalkable(b);
  stepOpen = makeStepRule(b);
});

/** The opening's ground, with no camp part standing: before the arch is cleared, and after. */
const SHUT = { restored: [] as string[], camp: [] as string[] };
const OPENED = { ...SHUT, restored: ['core/arch-way'] };
const key = ([x, y]: Tile): string => `${x},${y}`;
const around = ([x, y]: Tile): Tile[] => [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]];

/** Steps from the first tiles to every tile a foot reaches. */
function reachFrom(starts: Tile[], view = SHUT): Map<string, number> {
  const steps = new Map(starts.map((t) => [key(t), 0]));
  const queue = [...starts];
  for (const at of queue) {
    for (const next of around(at)) {
      if (steps.has(key(next)) || !walkable(next[0], next[1], view) || !stepOpen(at[0], at[1], next[0], next[1])) continue;
      steps.set(key(next), steps.get(key(at))! + 1);
      queue.push(next);
    }
  }
  return steps;
}

type Goal = { name: string; done: (at: Tile) => boolean };
type Leg = { name: string; from: Tile[]; ends: Tile[]; sides: Tile[]; steps: number; tiles: Tile[] };

/**
 * One leg: every tile that lies on a shortest walk, whichever of the equal ones a player takes, and `sides`: the stands
 * at its goal one step further, where a player who goes round to face it ends (a den beside the first oak hid there once).
 */
function leg(from: Tile[], goal: Goal, view = SHUT): Leg {
  const out = reachFrom(from, view);
  const at = [...out.keys()].map((k) => k.split(',').map(Number) as Tile);
  const ends = at.filter(goal.done);
  const steps = Math.min(...ends.map((t) => out.get(key(t))!));
  const nearest = ends.filter((t) => out.get(key(t)) === steps);
  const back = reachFrom(nearest, view);
  return { name: goal.name, from, ends: nearest, sides: ends.filter((t) => out.get(key(t))! <= steps + 1), steps, tiles: at.filter((t) => out.get(key(t))! + back.get(key(t))! === steps) };
}

const beside = (name: string, r: Rect): Goal => ({ name, done: (at) => near(at, r) });
const into = (id: string): Goal => ({ name: id, done: (at) => inRect(at[0], at[1], findSlot(b.map, id)!) });
const placed = (id: string): Goal => {
  const i = b.instances[`${id}#0`];
  if (!i) throw new Error(`${id} is missing from the map`);
  return beside(id, { x: i.x, y: i.y, w: 1, h: 1 });
};
const prop = (id: string): Goal => beside(id, b.map.props.find((p) => p.id === id)!);
const npc = (id: string): Goal => {
  const [x, y] = npcTile(b, id)!;
  return beside(id, { x, y, w: 1, h: 1 });
};

/** Each pocket's own first task (the opening's first rung). */
const FIRST: Record<string, string> = {
  'core/west-bank': 'core/bank-herbs',
  'core/slid-bank': 'core/slid-bank-dig',
  'core/north-meadow': 'core/bridge-glint',
};

/** The opening's whole road in either order of the town's two errands: from a wake to the arch, in to the threshold, and home. */
function road(pocket: string, first: 'elder' | 'trader'): Leg[] {
  const [x, y] = campTile(b, 'fire')!;
  const maru = [npc('core/elder'), placed('core/bell-bushes'), npc('core/elder')];
  const pell = [npc('core/trader'), placed('core/sun-herbs'), npc('core/trader')];
  const goals = [
    placed(FIRST[pocket]!), placed('core/oak-trees'), beside('the campfire', { x, y, w: 1, h: 1 }), into('core/town-square'),
    ...(first === 'elder' ? [...maru, ...pell] : [...pell, ...maru]),
    npc('core/elder'), prop('core/marked-stone'), prop('core/town-lantern'), prop('core/hill-lantern'), placed('core/lantern-foot'), npc('core/elder'),
    into('core/arch-mouth'),
  ];
  const after = [prop('core/arch-stone'), into('core/night-threshold'), into('core/town-square')];
  const { wake } = b.pockets[pocket]!;
  let from: Tile[] = [[wake.x, wake.y]];
  return [...goals, ...after].map((g, i) => {
    const l = leg(from, g, i < goals.length ? SHUT : OPENED);
    from = l.ends;
    return l;
  });
}

/** Whether a predator can take notice of a player on this tile: its den's reach, or any place of its round. */
const sighted = (h: Hazard, at: Tile): boolean => h.round
  ? watchOf(b, h).some((t) => key(t) === key(at))
  : Math.max(h.rect.x - at[0], 0, at[0] - (h.rect.x + h.rect.w - 1), h.rect.y - at[1], at[1] - (h.rect.y + h.rect.h - 1)) <= h.reach;
const hunted = (at: Tile, camped = false): string[] => isSafeGround(b, at, camped)
  ? []
  : hazardsOf(b).filter((h) => h.kind === 'predator' && sighted(h, at)).map((h) => `${h.id} at ${key(at)}`);

const dusk = (): number => nightFalls(b, 0) + 1000;
function standing(at: Tile, camp: string[] = []): State {
  const r = step(b, newState(b, 7), { t: 'start', race: 'core/human', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  return { ...r.state, tick: dusk(), player: { ...r.state.player, at: [...at], movedAt: dusk(), camp, hp: hpCap(b, r.state) } };
}

describe('the first night on the shipped map', () => {
  test('every wake of the world is walked here', () => {
    expect(Object.keys(b.pockets).sort()).toEqual(Object.keys(FIRST).sort());
    expect(hazardsOf(b).filter((h) => h.kind === 'predator').length).toBeGreaterThan(0);
  });

  test("no tile of the opening's road lies in a predator's sight, whichever wake, order and shortest walk", () => {
    const found = new Set<string>();
    for (const pocket of Object.keys(b.pockets)) {
      for (const first of ['elder', 'trader'] as const) {
        for (const l of road(pocket, first)) for (const at of [...l.tiles, ...l.sides]) for (const who of hunted(at)) found.add(who);
      }
    }
    expect([...found].sort()).toEqual([]);
  });

  test('the last walk, from Maru to the arch, is short, meets no pit and costs no health after dark', () => {
    const last = road('core/north-meadow', 'elder').find((l) => l.name === 'core/arch-mouth')!;
    const pits = hazardsOf(b).filter((h) => h.kind === 'pit');
    expect(pits.length).toBeGreaterThan(0);
    expect(last.tiles.filter(([x, y]) => pits.some((p) => inRect(x, y, p.rect)))).toEqual([]);
    // down the town's second stair, whose head stays free: 16 steps when this was written, 29 by the old road
    expect(last.steps).toBeLessThanOrEqual(20);

    const out = reachFrom(last.from);
    let at = last.ends[0]!;
    const path = [at];
    while (out.get(key(at))! > 0) {
      at = around(at).find((t) => out.get(key(t)) === out.get(key(at))! - 1 && stepOpen(t[0], t[1], at[0], at[1]))!;
      path.unshift(at);
    }
    let s = standing(path[0]!);
    const hp = s.player.hp;
    for (const [i, to] of path.slice(1).entries()) {
      const r = step(b, s, { t: 'move', at: to }, dusk() + (i + 1) * b.params.walk_step_ms);
      if (!r.ok) throw new Error(`${key(to)}: ${r.error}`);
      expect(r.events.filter((e) => e.e === 'seen' || e.e === 'hurt' || e.e === 'fall'), key(to)).toEqual([]);
      s = r.state;
    }
    expect(s.player.hp).toBe(hp);
  });

  test('a wolf is met at the camp: one step off its ground is seen, one step back is safe, with no bite (G103)', () => {
    const wolf = hazardsOf(b).find((h) => h.id === 'core/camp-wolf')!;
    const camp = b.map.slots.find((s) => s.kind === 'camp')!;
    const stands = [Object.keys(b.camps)[0]!];
    // it lies in its den and wakes at dark: no round to learn and nothing by day
    expect(wolf.round).toBeUndefined();
    expect(windowOpen(b, wolf, dusk())).toBe(true);
    expect(windowOpen(b, wolf, 0)).toBe(false);
    const exits: [Tile, Tile][] = [];
    for (let y = camp.y; y < camp.y + camp.h; y++) {
      for (let x = camp.x; x < camp.x + camp.w; x++) {
        if (!walkable(x, y, { restored: [], camp: stands })) continue;
        for (const off of around([x, y])) {
          if (isSafeGround(b, off, true) || !walkable(off[0], off[1], { restored: [], camp: stands }) || !stepOpen(x, y, off[0], off[1])) continue;
          if (sighted(wolf, off)) exits.push([[x, y], off]);
        }
      }
    }
    expect(exits.length).toBeGreaterThan(0);
    for (const [home, off] of exits) {
      const s = standing(home, stands);
      const out = step(b, s, { t: 'move', at: off }, dusk() + b.params.walk_step_ms);
      if (!out.ok) throw new Error(out.error);
      expect(out.events.some((e) => e.e === 'seen' && e.id === wolf.id)).toBe(true);
      const back = step(b, out.state, { t: 'move', at: home }, dusk() + 2 * b.params.walk_step_ms);
      if (!back.ok) throw new Error(back.error);
      expect(back.events.some((e) => e.e === 'safe' && e.id === wolf.id && e.bitten === false)).toBe(true);
      expect(back.state.player.hp).toBe(s.player.hp);
    }
  });

  test('off the opening, every wolf is still met by night on the roads out of the valley', () => {
    const view = { restored: ['core/old-bridge', 'core/arch-way'], camp: [Object.keys(b.camps)[0]!] };
    const ground = [...reachFrom([b.pockets['core/north-meadow']!.wake].map((w): Tile => [w.x, w.y]), view).keys()].map((k) => k.split(',').map(Number) as Tile);
    const [x, y] = campTile(b, 'fire')!;
    const met = new Set<string>();
    // The ruins wolf stands in its den and bites the tile beside it, so no road is sure to meet it: it is held to a road tile in its sight, so that it
    // cannot drop out of every road unseen. Until its attack brings it out to her (private track #124); then the exception goes.
    const DEN_BESIDE = 'core/ruins-wolf';
    let besideDen = 0;
    for (const [from, to] of [[into('core/night-threshold'), into('core/descent-gate')], [beside('the campfire', { x, y, w: 1, h: 1 }), into('core/descent-gate')], [beside('the campfire', { x, y, w: 1, h: 1 }), into('core/shore-gate')]] as const) {
      const start = ground.filter(from.done);
      const l = leg(start, to, view);
      const out = reachFrom(start, view);
      for (const h of hazardsOf(b).filter((z) => z.kind === 'predator')) {
        if (h.id === DEN_BESIDE) besideDen += l.tiles.filter((t) => !isSafeGround(b, t, true) && sighted(h, t)).length;
        // met for sure: at one step of the walk, every equal shortest walk stands in its sight
        const sure = Array.from({ length: l.steps + 1 }, (_, i) => l.tiles.filter((t) => out.get(key(t)) === i))
          .some((at) => at.length > 0 && at.every((t) => !isSafeGround(b, t, true) && sighted(h, t)));
        if (sure) met.add(h.id);
      }
    }
    expect([...met].sort()).toEqual(hazardsOf(b).filter((h) => h.kind === 'predator' && h.id !== DEN_BESIDE).map((h) => h.id).sort());
    expect(besideDen, 'road tiles in the sight of the ruins wolf').toBeGreaterThan(0);
  });

  test('a wolf in its den is seen: under half of it lies behind anything that stands', () => {
    const { pieces } = JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', `${SCENE}.crowns.json`), 'utf8')) as CrownsFile;
    const covers = [...pieces.map(pieceCover), ...setCovers(b)];
    const dens = b.map.props.filter((p) => p.hazard?.kind === 'predator' && !p.hazard.round);
    expect(dens.length).toBeGreaterThan(0);
    // the camp wolf lies by an oak's trunk: looking east the trunk covers none of its head, looking west it would cover most of it
    expect(b.map.props.find((p) => p.id === 'core/camp-wolf')!.hazard!.facing).toBe('right');
    for (const p of dens) {
      // the wolf's body, half a tile square on its tile's foot
      const [fx, foot] = footOf(p.x, p.y);
      const body: Standing = { id: p.id!, tile: [p.x, p.y], foot, x: fx - CELL / 4, y: foot - CELL / 2, w: CELL / 2, h: CELL / 2, opaque: () => true };
      const { pct, by } = hiddenShare(body, covers);
      expect(pct, `${p.id} behind ${by}`).toBeLessThan(HIDDEN_PCT);
    }
  });

  test('no den takes the herbs or a throw: a safe side at every herb bush, and two tiles between a den and a stone spot', () => {
    for (const [id, i] of Object.entries(b.instances).filter(([, i]) => i.source === 'core/wild-herbs')) {
      const sides = around([i.x, i.y]).filter(([x, y]) => walkable(x, y, SHUT));
      expect(sides.filter((t) => hunted(t).length === 0), id).not.toEqual([]);
    }
    const dens = hazardsOf(b).filter((h) => h.kind === 'predator' && !h.round);
    expect(dens.length).toBeGreaterThan(0);
    for (const h of dens) for (const s of b.map.stones!.spots) {
      expect(Math.max(Math.abs(s.x - h.rect.x), Math.abs(s.y - h.rect.y)), `${h.id} and the stone at ${s.x},${s.y}`).toBeGreaterThanOrEqual(2);
    }
  });
});
