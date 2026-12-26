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

let shipped: Bundle;
function lookAt(den: Tile, name: string): string {
  // the kernel keeps what it read of a bundle, so each den gets a bundle of its own
  b = structuredClone(shipped);
  const p = b.map.props.find((q) => q.id === 'core/ruins-wolf')!;
  p.x = den[0]; p.y = den[1];
  walkable = makeWalkable(b); stepOpen = makeStepRule(b);
  const wolf = hazardsOf(b).find((h) => h.id === 'core/ruins-wolf')!;
  const view = { restored: ['core/old-bridge', 'core/arch-way'], camp: [Object.keys(b.camps)[0]!] };
  const ground = [...reachFrom([b.pockets['core/north-meadow']!.wake].map((w): Tile => [w.x, w.y]), view).keys()].map((k) => k.split(',').map(Number) as Tile);
  const [cx, cy] = campTile(b, 'fire')!;
  const out: string[] = [];
  let total = 0, roads = 0, close = 99, sureRoads = 0;
  for (const [from, to] of [[into('core/night-threshold'), into('core/descent-gate')], [beside('fire', { x: cx, y: cy, w: 1, h: 1 }), into('core/descent-gate')], [beside('fire', { x: cx, y: cy, w: 1, h: 1 }), into('core/shore-gate')]] as const) {
    const start = ground.filter(from.done);
    const l = leg(start, to, view);
    const steps = reachFrom(start, view);
    const seen = l.tiles.filter((t) => !isSafeGround(b, t, true) && sighted(wolf, t));
    const sure = Array.from({ length: l.steps + 1 }, (_, i) => l.tiles.filter((t) => steps.get(key(t)) === i)).filter((at) => at.length > 0 && at.every((t) => !isSafeGround(b, t, true) && sighted(wolf, t))).length;
    total += seen.length; if (seen.length) roads += 1; if (sure) sureRoads += 1;
    const nearest = Math.min(...l.tiles.map((t) => Math.max(Math.abs(t[0] - den[0]), Math.abs(t[1] - den[1]))));
    close = Math.min(close, nearest);
    // the way round: the same goal with every tile in its sight shut
    const whole = walkable;
    walkable = ((x: number, y: number, v: Parameters<typeof whole>[2]) => whole(x, y, v) && !sighted(wolf, [x, y])) as typeof whole;
    const round = reachFrom(start.filter((t) => !sighted(wolf, t)), view);
    walkable = whole;
    const ends = [...round].filter(([k]) => to.done(k.split(',').map(Number) as Tile)).map(([, n]) => n);
    out.push(`${l.steps}st ${l.tiles.length}road seen[${seen.map(key).join(' ')}] sure${sure} near${nearest} round${ends.length ? Math.min(...ends) : 'NONE'}`);
  }
  const opening = new Set<string>();
  for (const pocket of Object.keys(b.pockets)) for (const first of ['elder', 'trader'] as const) for (const l of road(pocket, first)) for (const at of [...l.tiles, ...l.sides]) for (const who of hunted(at)) opening.add(who);
  const { pieces } = JSON.parse(readFileSync(join(REPO_ROOT, 'game', 'painted', `${SCENE}.crowns.json`), 'utf8')) as CrownsFile;
  const [fx, foot] = footOf(den[0], den[1]);
  const body: Standing = { id: 'den', tile: den, foot, x: fx - CELL / 4, y: foot - CELL / 2, w: CELL / 2, h: CELL / 2, opaque: () => true };
  const hid = hiddenShare(body, [...pieces.map(pieceCover), ...setCovers(b)]);
  const herbs = Object.entries(b.instances).filter(([, i]) => i.source === 'core/wild-herbs').filter(([, i]) => around([i.x, i.y]).filter(([x, y]) => walkable(x, y, SHUT)).every((t) => hunted(t).length > 0)).map(([id]) => id);
  const stones = b.map.stones!.spots.filter((s) => Math.max(Math.abs(s.x - den[0]), Math.abs(s.y - den[1])) < 2).map((s) => `${s.x},${s.y}`);
  const onIt = [...Object.entries(b.instances).filter(([, i]) => i.x === den[0] && i.y === den[1]).map(([id]) => id), ...b.map.props.filter((q) => q !== p && q.x === den[0] && q.y === den[1]).map((q) => q.id ?? q.sprite)];
  return `RIG ${name} den ${key(den)} total${total} roads${roads} sureRoads${sureRoads} close${close} | ${out.join(' | ')} | opening ${opening.size ? [...opening].join(';') : 'clean'} | hidden ${hid.pct}% ${hid.by ?? ''} | herbs ${herbs.join(' ') || 'ok'} | stones ${stones.join(' ') || 'ok'} | on it ${onIt.join(' ') || 'nothing'}`;
}
test('rig: dens', () => {
  const said: string[] = [];
  shipped = structuredClone(b);
  const now = shipped.map.ground;
  shipped.map.ground = JSON.parse(readFileSync(join(REPO_ROOT, 'tools', 'test', 'rig-map-before.json'), 'utf8')).map.ground as typeof now;
  said.push(lookAt([26, 23], 'TODAY'));
  shipped.map.ground = now;
  for (let y = 17; y <= 28; y++) {
    for (let x = 19; x <= 28; x++) {
      if (!makeWalkable(shipped)(x, y, OPENED) && !(x === 26 && y === 23)) continue;
      try { said.push(lookAt([x, y], 'FOUR')); } catch (e) { said.push(`RIG FOUR den ${x},${y} threw ${String(e)}`); }
    }
  }
  console.log(said.join('\n'));
  expect(said.length).toBeGreaterThan(2);
}, 240_000);
