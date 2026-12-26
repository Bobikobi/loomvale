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
  gaitStepMs,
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


const DENS: [string, Tile, boolean][] = [['OLD', [26, 23], true], ['OLD-DEN-NEW-MAP', [26, 23], false], ['15,20', [15, 20], false], ['24,28', [24, 28], false]];
const NIGHT = (): number => nightFalls(b, 0) + 60_000;
/** One walk, a tile a step of the gait, by the kernel's own rule. */
function play(path: Tile[], gait: 'walk' | 'run', from: number, view: { restored: string[]; camp: string[] }): string {
  const wolf = hazardsOf(b).find((h) => h.id === 'core/ruins-wolf')!;
  let s = standing(path[0]!, view.camp);
  s = { ...s, tick: from, player: { ...s.player, movedAt: from, restored: [...view.restored] } } as State;
  if ('restored' in s) (s as unknown as { restored: string[] }).restored = [...view.restored];
  const ms = gaitStepMs(b, s, gait);
  const full = s.player.hp;
  let tick = from, inSight = 0, tiles = 0, chaseMs = 0, refused = '';
  const told: string[] = [];
  const go = (at: Tile, wait: number): void => {
    tick += wait;
    const r = step(b, s, { t: 'move', at, gait }, tick);
    if (!r.ok) { refused ||= `${key(at)} ${r.error}`; return; }
    s = r.state;
    for (const e of r.events) if (['seen', 'hurt', 'fall'].includes(e.e)) told.push(`${e.e}:${(e as { id?: string; by?: string }).id ?? ''}@${key(at)}+${tick - from}`);
    if (sighted(wolf, at)) { inSight += wait; tiles += 1; }
    if (s.player.chase?.hazard === wolf.id) chaseMs += wait;
  };
  for (const at of path.slice(1)) go(at, ms);
  const end = `chase at the end ${s.player.chase?.hazard ?? 'none'}`;
  for (let i = 0; i < 15; i++) go(path[path.length - 1]!, 1000);
  return `${gait} ${path.length - 1}st sight ${tiles}t/${inSight}ms chase ${chaseMs}ms hp ${s.player.hp}/${full} [${told.join(' ')}] ${end}, after 15 s ${s.player.chase?.hazard ?? 'none'}${refused ? ` REFUSED ${refused}` : ''}`;
}
/** Of all the shortest walks, the one with the most (or fewest) tiles in its sight. */
function pick(start: Tile[], goal: Goal, view: { restored: string[]; camp: string[] }, sign: 1 | -1): Tile[] {
  const wolf = hazardsOf(b).find((h) => h.id === 'core/ruins-wolf')!;
  const l = leg(start, goal, view);
  const steps = reachFrom(start, view);
  const on = new Set(l.tiles.map(key));
  const best = new Map<string, { n: number; from?: Tile }>();
  for (const at of [...l.tiles].sort((p, q) => steps.get(key(p))! - steps.get(key(q))!)) {
    const own = sighted(wolf, at) ? sign : 0;
    if (steps.get(key(at)) === 0) { best.set(key(at), { n: own }); continue; }
    for (const p of around(at)) {
      if (!on.has(key(p)) || steps.get(key(p)) !== steps.get(key(at))! - 1 || !stepOpen(p[0], p[1], at[0], at[1])) continue;
      const v = best.get(key(p));
      if (v && (best.get(key(at))?.n ?? -99) < v.n + own) best.set(key(at), { n: v.n + own, from: p });
    }
  }
  const end = l.ends.filter((t) => best.has(key(t))).sort((p, q) => best.get(key(q))!.n - best.get(key(p))!.n)[0]!;
  const path: Tile[] = [];
  for (let at: Tile | undefined = end; at; at = best.get(key(at))!.from) path.unshift(at);
  return path;
}
test('rig: play past the den', () => {
  const said: string[] = [];
  const shipped = structuredClone(b);
  const before = JSON.parse(readFileSync(join(REPO_ROOT, 'tools', 'test', 'rig-map-before.json'), 'utf8')).map.ground;
  for (const [name, den, old] of DENS) {
    b = structuredClone(shipped);
    if (old) b.map.ground = before;
    const p = b.map.props.find((q) => q.id === 'core/ruins-wolf')!;
    p.x = den[0]; p.y = den[1];
    walkable = makeWalkable(b); stepOpen = makeStepRule(b);
    const wolf = hazardsOf(b).find((h) => h.id === 'core/ruins-wolf')!;
    const view = { restored: ['core/old-bridge', 'core/arch-way'], camp: [Object.keys(b.camps)[0]!] };
    const w = b.pockets['core/north-meadow']!.wake;
    const ground = [...reachFrom([[w.x, w.y]], view).keys()].map((k) => k.split(',').map(Number) as Tile);
    const [cx, cy] = campTile(b, 'fire')!;
    const fire = beside('fire', { x: cx, y: cy, w: 1, h: 1 });
    const spot = (x: number, y: number): Goal => ({ name: `${x},${y}`, done: (at) => at[0] === x && at[1] === y });
    const roads: [string, Goal, Goal][] = [
      ['threshold to lower ruins', into('core/night-threshold'), into('core/descent-gate')],
      ['camp to lower ruins', fire, into('core/descent-gate')],
      ['camp to shore', fire, into('core/shore-gate')],
      ['camp to the doorway', fire, spot(23, 15)],
      ['threshold to the doorway', into('core/night-threshold'), spot(23, 15)],
      ['lower ruins home to camp', into('core/descent-gate'), fire],
    ];
    for (const [road2, from, to] of roads) {
      for (const [kind, sign] of [['most', 1], ['least', -1]] as const) {
        const path = pick(ground.filter(from.done), to, view, sign);
        const seen = path.filter((t) => sighted(wolf, t)).map(key).join(' ');
        for (const gait of ['walk', 'run'] as const) for (const [hour, at] of [['day', 1000], ['night', NIGHT()]] as const) {
          said.push(`PLAY ${name} | ${road2} | ${kind} [${seen}] | ${hour} ${play(path, gait, at, view)}`);
        }
      }
    }
    // the two tiles themselves, crossed and stood on: how long until it bites
    said.push(`PLAY ${name} | catch ${JSON.stringify(b.params.hazard.predator)}`);
  }
  console.log(said.join('\n'));
  expect(said.length).toBeGreaterThan(20);
}, 600_000);
