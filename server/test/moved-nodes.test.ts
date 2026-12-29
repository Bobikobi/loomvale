/**
 * A node the map moved (DECISIONS.md, 2026-12-22: nodes under the crowns). A log that gathered it on its old tile plays again as it
 * did, through `map.moved_nodes`; a live gather from there is refused, and so is a logged one from a tile it never stood by.
 * A find the map moved (picked up or dug) is held to the same.
 */
import { beforeAll, describe, expect, test } from 'vitest';

import { adaptState, newState, near, placedAt, serialize, step, walkableFor, widenSeed, type Action, type Bundle, type State } from '@game/kernel';

import { takeOpening } from '../src';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { LocalPhone, STARTS } from './support/phone.js';

const BUSH = 'core/berry-bushes#0';
const SEED = widenSeed(77);

let now: Bundle;
let old: Bundle;

beforeAll(() => {
  now = loadBundle();
  // the world before the move: the bush on its old tile, under another tag
  old = structuredClone(now);
  const was = now.map.moved_nodes!.find((m) => m.id === BUSH)!;
  old.instances[BUSH] = { ...old.instances[BUSH]!, x: was.x, y: was.y };
  delete old.map.moved_nodes;
  old.tag = `${now.tag}+old`;
});

async function pickedTheOldBush(): Promise<LocalPhone> {
  const phone = new LocalPhone(old, SEED);
  await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
  await phone.gather(BUSH);
  return phone;
}

describe('the list of moved nodes', () => {
  test('names nodes that stand in the world, each on a tile it has left', () => {
    expect(now.map.moved_nodes!.length).toBeGreaterThan(0);
    for (const m of now.map.moved_nodes!) {
      const at = placedAt(now, m.id);
      expect(at, m.id).toBeDefined();
      expect([at!.x, at!.y], m.id).not.toEqual([m.x, m.y]);
    }
  });
});

describe('a gather on the old tile', () => {
  test('a guest\'s opening that picked the bush where it stood is kept', async () => {
    const phone = await pickedTheOldBush();
    // the phone reloaded after the release: it keeps its log and carries its state over to the new world
    const upload = { ...phone.upload(), state: serialize(adaptState(now, phone.state)!) };
    const taken = takeOpening(now, upload, SEED, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
    expect(taken.record.state.player.bag).toEqual(phone.state.player.bag);
    // and without the list it is not
    const bare = structuredClone(now);
    delete bare.map.moved_nodes;
    expect(takeOpening(bare, upload, SEED, 0).kept).toBe(false);
  });

  test('is refused live, and replayed only beside a tile the bush stood on', () => {
    const started = step(now, newState(now, SEED), { t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    if (!started.ok) throw new Error(started.error);
    const was = now.map.moved_nodes!.find((m) => m.id === BUSH)!;
    const is = placedAt(now, BUSH)!;
    const gatherAt = (at: [number, number], replay: boolean) => step(now, started.state as State, { t: 'gather', node: BUSH, at }, 1000, { replay });
    const beside = ([[1, 0], [0, 1], [1, 1], [1, -1]] as const)
      .map(([dx, dy]): [number, number] => [was.x + dx, was.y + dy])
      .find((at) => !near(at, { x: is.x, y: is.y, w: 1, h: 1 }) && gatherAt(at, true).ok)!;
    expect(beside, 'a tile to stand on beside the old place, out of reach of the new one').toBeDefined();
    expect(gatherAt(beside, false)).toEqual({ ok: false, error: 'That is too far away.' });
    expect(gatherAt([now.map.spawn.x, now.map.spawn.y], true)).toEqual({ ok: false, error: 'That is too far away.' });
  });
});

describe('the mushrooms that stood behind the stone heap', () => {
  const PATCH = 'core/forest-mushrooms#1';

  test('are gathered again in a replay from every tile they were gathered from, and a live gather from out of reach is refused', () => {
    const was = now.map.moved_nodes!.find((m) => m.id === PATCH && m.x === 18 && m.y === 31)!;
    const world = structuredClone(now);
    world.instances[PATCH] = { ...world.instances[PATCH]!, x: was.x, y: was.y };
    delete world.map.moved_nodes;
    const started = step(world, newState(world, SEED), { t: 'start', race: 'core/human', name: 'Tess', look: 0 }, 0);
    if (!started.ok) throw new Error(started.error);
    const state = started.state as State;
    const r = now.resources['core/forest-mushrooms']!;
    state.player.bag[Object.values(now.items).find((i) => i.tool?.kind === r.tool)!.id] = 1;
    for (const school of Object.values(now.verbs)) state.player.xp[school] = 1_000_000_000;
    const open = walkableFor(world, true);
    const is = now.instances[PATCH]!;
    // a world starts at noon, and the mushrooms come up at five: six in the evening
    const evening = now.params.day_length_ms / 4;
    let outOfReach = 0;
    for (let y = was.y - 1; y <= was.y + 1; y++) {
      for (let x = was.x - 1; x <= was.x + 1; x++) {
        if (!open(x, y, state.player)) continue;
        const gather: Action = { t: 'gather', node: PATCH, at: [x, y] };
        const then = step(world, state, gather, evening);
        if (!then.ok) throw new Error(`${x},${y}: ${then.error}`);
        const again = step(now, state, gather, evening, { replay: true });
        expect(again.ok, `${x},${y}${again.ok ? '' : `: ${again.error}`}`).toBe(true);
        if (again.ok) expect(serialize(again.state)).toBe(serialize(then.state));
        if (!near([x, y], { x: is.x, y: is.y, w: 1, h: 1 })) {
          outOfReach++;
          expect(step(now, state, gather, evening)).toEqual({ ok: false, error: 'That is too far away.' });
        }
      }
    }
    expect(outOfReach).toBeGreaterThan(0);
  });
});

describe('a find the map moved', () => {
  const TROWEL = 'core/slid-trowel#0';
  const spots = () => now.map.moved_nodes!.filter((m) => now.instances[m.id]?.kind === 'treasure');

  /** The world with one find back on the tile it left. */
  function before(m: { id: string; x: number; y: number }): Bundle {
    const world = structuredClone(now);
    world.instances[m.id] = { ...world.instances[m.id]!, x: m.x, y: m.y };
    world.map.moved_nodes = world.map.moved_nodes!.filter((o) => o.id !== m.id);
    return world;
  }

  /** A state with the find's own pocket and what its tool asks for, standing anywhere: only the reach is asked. */
  function digger(world: Bundle, id: string): State {
    const s = newState(world, SEED);
    const t = world.treasures[world.instances[id]!.source]!;
    const started = step(world, s, { t: 'start', race: 'core/human', name: 'Tess', look: 0 }, 0);
    if (!started.ok) throw new Error(started.error);
    // the seed wakes at one place only, and each wake's own find is there for that wake alone
    if (t.pocket !== undefined) started.state.player.pocket = t.pocket;
    started.state.player.xp[world.verbs.dig] = 1_000_000_000;
    if (t.tool !== undefined) {
      const tool = Object.values(world.items).find((i) => i.tool?.kind === t.tool)!;
      started.state.player.bag[tool.id] = 1;
    }
    return started.state;
  }

  test('is listed with every tile it left', () => {
    expect(spots().map((m) => [m.id, m.x, m.y])).toEqual([
      ['core/ruins-gate#2', 22, 15],
      ['core/ruins-deep#1', 27, 18],
      ['core/lantern-foot#0', 29, 20],
      ['core/ruins-hall#0', 26, 21],
      ['core/ruins-hall#0', 27, 21],
      ['core/ruins-hall#1', 24, 21],
      ['core/ruins-hall#2', 28, 21],
      ['core/ruins-hall#3', 25, 20],
      ['core/ruins-hall#4', 27, 20],
      ['core/ruins-hall#5', 25, 22],
      ['core/meadow-staff#0', 3, 12],
      ['core/bridge-glint#0', 6, 11],
      [TROWEL, 4, 19],
    ]);
  });

  test('is dug again in a replay from every tile it could be dug from before, with the same find, and a live dig from out of its reach is refused', () => {
    let outOfReach = 0;
    for (const m of spots()) {
      const world = before(m);
      const state = digger(world, m.id);
      const open = walkableFor(world, true);
      const is = now.instances[m.id]!;
      for (let y = m.y - 1; y <= m.y + 1; y++) {
        for (let x = m.x - 1; x <= m.x + 1; x++) {
          if (!open(x, y, state.player)) continue;
          const dig: Action = { t: 'dig', spot: m.id, at: [x, y] };
          const then = step(world, state, dig, 1000);
          if (!then.ok) throw new Error(`${m.id} from ${x},${y}: ${then.error}`);
          const again = step(now, state, dig, 1000, { replay: true });
          expect(again.ok, `${m.id} from ${x},${y}${again.ok ? '' : `: ${again.error}`}`).toBe(true);
          if (again.ok) expect(serialize(again.state)).toBe(serialize(then.state));
          if (!near([x, y], { x: is.x, y: is.y, w: 1, h: 1 })) {
            outOfReach++;
            expect(step(now, state, dig, 1000)).toEqual({ ok: false, error: 'That is too far away.' });
          }
        }
      }
    }
    expect(outOfReach).toBeGreaterThan(0);
  });

  test('keeps the opening of a guest who took the trowel where it lay, from the side the new tile does not reach', async () => {
    const m = spots().find((o) => o.id === TROWEL)!;
    const world = before(m);
    world.tag = `${now.tag}+old`;
    const phone = new LocalPhone(world, SEED);
    await phone.act({ t: 'start', race: 'core/human', name: 'Tess', look: 0 }, 0);
    await phone.walkNear({ x: m.x - 1, y: m.y - 1, w: 1, h: 1 });
    const at: [number, number] = [m.x - 1, m.y];
    await phone.act({ t: 'move', at }, phone.state.tick + 5000);
    await phone.act({ t: 'dig', spot: TROWEL, at }, phone.state.tick);
    expect(phone.state.player.bag['core/trowel']).toBe(1);
    const upload = { ...phone.upload(), state: serialize(adaptState(now, phone.state)!) };
    const taken = takeOpening(now, upload, SEED, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
    expect(taken.record.state.player.bag['core/trowel']).toBe(1);
    // and without the list it is not
    const bare = structuredClone(now);
    bare.map.moved_nodes = bare.map.moved_nodes!.filter((o) => o.id !== TROWEL);
    expect(takeOpening(bare, upload, SEED, 0).kept).toBe(false);
  });
});

describe('the west bank\'s two oaks', () => {
  const OAKS = ['core/oak-trees#4', 'core/oak-trees#2'];

  // one oak a game: its logs fill the bag
  test.each(OAKS)('a save that felled %s on its old tile keeps what it gave and what is left of it, and its opening is kept', async (oak) => {
    const before = structuredClone(now);
    for (const id of OAKS) {
      const was = now.map.moved_nodes!.find((m) => m.id === id)!;
      before.instances[id] = { ...before.instances[id]!, x: was.x, y: was.y };
    }
    delete before.map.moved_nodes;
    before.tag = `${now.tag}+before`;
    const phone = new LocalPhone(before, SEED);
    await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    await phone.gather(oak);
    const carried = adaptState(now, phone.state)!;
    expect(phone.state.nodes[oak]).toBeDefined();
    expect(carried.nodes[oak]).toEqual(phone.state.nodes[oak]);
    // the carry-over may add the first morning's clothes; what the oak gave stays as it was
    expect(carried.player.bag).toMatchObject(phone.state.player.bag);
    const taken = takeOpening(now, { ...phone.upload(), state: serialize(carried) }, SEED, 0);
    expect(taken.kept, taken.kept ? '' : taken.problem).toBe(true);
    expect(taken.record.state.player.bag).toEqual(phone.state.player.bag);
  });

  test.each(OAKS)('a new game walks to %s where it stands now and fells it', async (oak) => {
    const phone = new LocalPhone(now, SEED);
    await phone.act({ t: 'start', starter: STARTS[0].starter, name: 'Tess' }, 0);
    await phone.gather(oak);
    expect(phone.state.player.bag['core/log']).toBeGreaterThan(0);
  });
});
