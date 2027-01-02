/** One build marker a camp slot: three pieces share the workshop's tile, and only the one a player can build on it now shows. */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { type Bundle, BURNING_BRANCH, campTile, isNight, newState, step } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { campMarkers } from '../src/camp-markers';
import { World3D } from '../src/play3d/world3d';
import { type Target, WorldScene } from '../src/scenes/world';

import { type GameSession } from '../src/session-surface';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});

let b: Bundle;
beforeAll(() => {
  b = loadBundle();
});

const session = (camp: string[]) => ({ state: { player: { camp, restored: [], worn: {} } } });

/** The pictures the pixel scene leaves on the ground after a refresh: the built ones, and the ones that pulse. */
function pixelDoor(camp: string[]): { built: string[]; pulsing: string[] } {
  const alpha = new Map<string, number>();
  const pulsing: string[] = [];
  const art = new Map(Object.keys(b.camps).map((id) => [id, { id, setAlpha: (a: number) => alpha.set(id, a), setFrame() {} }]));
  const world = Object.assign(Object.create(WorldScene.prototype) as { refresh(): void }, {
    b, session: session(camp), restoreArt: new Map(), campArt: art, ringFires: new Map(), campFireAir: new Map(), campCycles: new Map(), embers: new Map(), campLit: new Set(), campGlows: new Map(), campLights: new Map(),
    tweens: {
      killTweensOf() {},
      add: (t: { targets: { id: string }[]; alpha: number }) => {
        for (const { id } of t.targets) {
          expect([alpha.get(id), t.alpha], 'the look of the marker').toEqual([0.3, 0.6]);
          pulsing.push(id);
        }
      },
    },
    refreshNodes() {}, refreshFires() {},
    piles: { refresh() {} }, stones: { refresh() {} }, carcasses: { refresh() {} }, packs: { refresh() {} },
  });
  world.refresh();
  return { built: [...alpha].filter(([, a]) => a === 1).map(([id]) => id), pulsing: pulsing.sort() };
}

/** The pieces the 3D door draws after a refresh. */
async function door3d(camp: string[]): Promise<{ built: string[]; marked: string[] }> {
  const out = { built: [] as string[], marked: [] as string[] };
  const art = new Map(Object.keys(b.camps).map((id) => [id, { art: { children: [], clear() {} }, built: false, hidden: false }]));
  const world = Object.assign(Object.create(World3D.prototype) as { refresh(): Promise<void> }, {
    b, session: session(camp), restoreArt: new Map(), campArt: art,
    drawCamp: async (id: string, _: unknown, built: boolean, hidden: boolean) => void (hidden || out[built ? 'built' : 'marked'].push(id)),
    refreshNodes: async () => {}, refreshGlints() {},
  });
  await world.refresh();
  out.marked.sort();
  return out;
}

const WORKSHOP = ['core/work-stone', 'core/workbench', 'core/workshop'];
const inWorkshop = (ids: Iterable<string>) => [...ids].filter((id) => b.camps[id]?.slot === 'workshop');

describe('the workshop slot', () => {
  test('holds the three pieces this is about', () => {
    expect(inWorkshop(Object.keys(b.camps)).sort()).toEqual(WORKSHOP);
  });

  test('shows the work stone and neither of the other two while nothing is built, in both doors', async () => {
    expect(inWorkshop(campMarkers(b.camps, []))).toEqual(['core/work-stone']);
    expect(inWorkshop(pixelDoor([]).pulsing)).toEqual(['core/work-stone']);
    expect(inWorkshop((await door3d([])).marked)).toEqual(['core/work-stone']);
  });

  test.each(WORKSHOP)('shows no marker with %s built, only the piece itself', async (id) => {
    expect(inWorkshop(campMarkers(b.camps, [id]))).toEqual([]);
    const flat = pixelDoor([id]);
    expect([flat.built, inWorkshop(flat.pulsing)]).toEqual([[id], []]);
    const deep = await door3d([id]);
    expect([deep.built, inWorkshop(deep.marked)]).toEqual([[id], []]);
  });
});

test('every slot of the bundle shows one marker while it is empty, the fire among them', async () => {
  const slots = [...new Set(Object.values(b.camps).map((c) => c.slot))].sort();
  expect(slots).toContain('fire');
  for (const ids of [[...campMarkers(b.camps, [])], pixelDoor([]).pulsing, (await door3d([])).marked]) {
    expect(ids.map((id) => b.camps[id]!.slot).sort()).toEqual(slots);
  }
});

describe('the camp fire in a ring the land paints whole', () => {
  const FIRE = 'core/campfire';
  /** A picture that remembers its opacity and whether a tween runs on it. */
  const pic = () => ({ alpha: 1, tween: false, setAlpha(a: number) { this.alpha = a; return this; }, setFrame() {} });
  function scene(ringed: boolean) {
    const kit = pic();
    const mark = pic();
    const camp: string[] = [];
    const stepsAside: boolean[] = [];
    app.painted = { placesRestored() {}, seatSprite() {}, hearthBuilt: (v: boolean) => stepsAside.push(v) } as never;
    const world = Object.assign(Object.create(WorldScene.prototype) as { refresh(): void }, {
      b, session: session(camp), restoreArt: new Map(), campArt: new Map([[FIRE, kit]]), ringFires: new Map(ringed ? [[FIRE, { spr: mark }]] : []), campFireAir: new Map(), campCycles: new Map(), embers: new Map(),
      campLit: new Set(), campGlows: new Map(), campLights: new Map(),
      tweens: { killTweensOf: (t: { tween: boolean }) => { t.tween = false; }, add: (o: { targets: { tween: boolean }[] }) => { for (const t of o.targets) t.tween = true; } },
      refreshNodes() {}, refreshFires() {},
      piles: { refresh() {} }, stones: { refresh() {} }, carcasses: { refresh() {} }, packs: { refresh() {} },
    });
    return { world, kit, mark, camp, stepsAside };
  }
  afterEach(() => {
    delete app.painted;
  });

  test('the empty ring is its own mark: no flame and no logs lie in it, and the kit\'s fire with its own stones is never seen, built or not', () => {
    const { world, kit, mark, camp, stepsAside } = scene(true);
    kit.alpha = mark.alpha = 0; // as buildCamp lays them
    world.refresh();
    expect([mark.alpha, mark.tween, kit.alpha, kit.tween]).toEqual([0, false, 0, false]);
    camp.push(FIRE);
    world.refresh();
    expect([mark.alpha, mark.tween, kit.alpha, kit.tween]).toEqual([0, false, 0, false]);
    // the painted ring stays under it
    expect(stepsAside).toEqual([false, false]);
  });

  test('on a land with another ring the kit\'s fire is the mark and the fire, and the painted ring steps aside', () => {
    const { world, kit, camp, stepsAside } = scene(false);
    world.refresh();
    expect([kit.alpha, kit.tween]).toEqual([0.3, true]);
    camp.push(FIRE);
    world.refresh();
    expect([kit.alpha, kit.tween]).toEqual([1, false]);
    expect(stepsAside).toEqual([false, true]);
  });
});

test('of two first pieces in a slot the lower tier shows, then the lower id; an upgrade alone shows nothing', () => {
  const camps = (list: Record<string, object>) => Object.fromEntries(Object.entries(list).map(([id, c]) => [id, { slot: 'shelf', ...c }])) as unknown as Bundle['camps'];
  expect([...campMarkers(camps({ 'x/a': { tier: 2 }, 'x/c': {}, 'x/b': { tier: 1 } }), [])]).toEqual(['x/b']);
  expect([...campMarkers(camps({ 'x/up': { upgrades: 'x/gone' } }), [])]).toEqual([]);
});

describe('the "Build:" action', () => {
  /** What each door offers from beside a slot of this bundle. */
  function offers(bundle: Bundle, slot: 'shelf' | 'workshop', camp: string[]): (string | undefined)[] {
    const [x, y] = campTile(bundle, slot)!;
    const player = { camp, restored: [], bag: {}, quests: {}, worn: {} };
    const s = { pos: [x, y + 1], facing: 'up', tick: 0, state: { player, nodes: {} } };
    return [WorldScene, World3D].map((door) => {
      const world = Object.assign(Object.create(door.prototype) as { targetAt(s: object, x: number, y: number): { label: string } | undefined }, {
        b: bundle, stoneTarget() {}, doors: new Map(), npcAt: new Map(), nodeAt: new Map(), tops: new Map(), signs: new Map(),
      });
      return world.targetAt(s, x, y)?.label;
    });
  }

  test('offers the work stone on the empty workshop slot, in both doors', () => {
    expect(offers(b, 'workshop', [])).toEqual(['Build: Work stone', 'Build: Work stone']);
  });

  test('names the piece whose marker shows, whatever the order of the ids', () => {
    const piece = (title: string, rest: object) => ({ ...b.camps['core/work-stone']!, title, slot: 'shelf', ...rest });
    const camps = { ...b.camps, 'x/a': piece('Upgrade', { tier: 3, upgrades: 'x/c' }), 'x/b': piece('Second', { tier: 2 }), 'x/c': piece('First', { tier: 1 }) } as Bundle['camps'];
    expect([...campMarkers(camps, [])]).toContain('x/c');
    expect(offers({ ...b, camps }, 'shelf', [])).toEqual(['Build: First', 'Build: First']);
  });
});

test('a fire offers a branch after a person or quest find, and only with no flame in hand', () => {
  const fire = { id: 'test/fire', fire: true, sprite: 'core/base-kit:props/campfire_unlit', x: 2, y: 1, w: 1, h: 1, solid: false } as const;
  const bundle: Bundle = {
    ...b,
    map: { ...b.map, width: 5, height: 5, ground: Array.from({ length: 5 }, () => '.....'), slots: [], props: [fire] },
    camps: {}, npcs: {}, restores: {}, passages: {},
  };
  const state = newState(bundle, 0);
  state.player.at = [2, 2];
  state.player.fires[fire.id] = { lit: 0, until: 1000 };
  const session = { state, pos: state.player.at, facing: 'up', tick: 10 } satisfies Partial<GameSession>;
  const people = new Map<string, string>([['3,2', 'Pell']]);
  const searches = new Map<string, string>();
  const world = Object.assign(Object.create(WorldScene.prototype) as { target(s: Partial<GameSession>): Target | undefined }, {
    b: bundle, stoneTarget() {}, doors: new Map(), npcAt: people, nodeAt: new Map(), fireAt: new Map(),
    signs: new Map(), notes: new Map(), searches, empty: [], named: [],
  });
  expect(world.target(session)?.label).toBe('Talk to Pell');
  people.clear();
  searches.set('1,2', 'test/find');
  expect(world.target(session)?.label).toBe('Search');
  searches.clear();
  expect(world.target(session)?.label).toBe('Take a burning branch');
  state.player.worn.hand = BURNING_BRANCH;
  state.player.torchLit = BURNING_BRANCH;
  state.player.branchUntil = 200;
  expect(world.target(session)?.label).not.toBe('Take a burning branch');
});

test('a fire that takes wood offers the wood by day and the branch first after dark', () => {
  const fire = { id: 'test/fire', fire: true, sprite: 'core/base-kit:props/campfire_unlit', x: 2, y: 1, w: 1, h: 1, solid: false } as const;
  const bundle: Bundle = {
    ...b,
    map: { ...b.map, width: 5, height: 5, ground: Array.from({ length: 5 }, () => '.....'), slots: [], props: [fire] },
    camps: {}, npcs: {}, restores: {}, passages: {},
    params: { ...b.params, bag_grid: { columns: 2, rows: 4 } },
  };
  const day = bundle.params.day_length_ms;
  const offer = (tick: number, full = false) => {
    const state = newState(bundle, 0);
    state.player.at = [2, 2];
    state.player.bag['core/log'] = 3;
    state.player.fires[fire.id] = { lit: tick, until: tick + 1000 };
    if (full) {
      state.player.race = 'core/human';
      state.player.bag['core/log'] = 1;
      state.player.bag['core/axe'] = 2;
      state.player.worn.hand = 'core/axe';
      expect(step(bundle, state, { t: 'feed', fire: fire.id, item: BURNING_BRANCH, at: state.player.at }, tick))
        .toEqual({ ok: false, error: expect.stringMatching(/room|full/) });
    }
    const session = { state, pos: state.player.at, facing: 'up', tick } satisfies Partial<GameSession>;
    const world = Object.assign(Object.create(WorldScene.prototype) as { target(s: Partial<GameSession>): Target | undefined }, {
      b: bundle, stoneTarget() {}, doors: new Map(), npcAt: new Map(), nodeAt: new Map(), fireAt: new Map([['2,1', fire.id]]),
      signs: new Map(), notes: new Map(), searches: new Map(), empty: [], named: [],
    });
    return world.target(session)?.label;
  };
  const ticks = Array.from({ length: 24 }, (_, h) => day + Math.round((h / 24) * day));
  const noon = ticks.find((t) => !isNight(bundle, t))!, night = ticks.find((t) => isNight(bundle, t))!;
  expect(offer(noon)).toMatch(/^Feed the /);
  expect(offer(night)).toBe('Take a burning branch');
  expect(offer(night, true)).toMatch(/^Feed the /);
});
