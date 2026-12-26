/**
 * A save keeps crossing map frames for as long as the map changes. Historical steps carry it in order, with each
 * frame's own clamp, while the state itself is visited once after the tile functions have been composed.
 */
import { describe, expect, test } from 'vitest';

import { adaptState, newState, preyKey, remapTile, type Bundle, type State, type Tile } from '../src';
import { assemble } from '../../tools/src/assemble.js';
import { readBoard } from '../../tools/src/board.js';
import { checkFrame } from '../../tools/src/check.js';
import { loadAll } from '../../tools/src/load.js';
import { loadBundle } from '../../tools/test/helpers/world.js';
import { classic, paintedBundle } from './helpers/painted-frame';

type Slot = { id: string; x: number; y: number; w: number; h: number };
type Spot = { kind: string; x: number; y: number };
type Earlier = NonNullable<Bundle['map']['earlier']>[number];

/** Frame 2 from its fixture, never the live map: these numbers stay true when the shipped map goes on to frame 3. */
const shipped = paintedBundle();
const OPEN = Object.entries(shipped.map.legend).find(([, tile]) => !tile.solid)![0];
const BERRY = 'core/berry';
const TOOL = 'core/axe';
const MEAT = 'core/hare-meat';
const STONE = 'core/stone';

const rects = (slots: readonly Slot[]): Bundle['map']['slots'] => slots.map((slot) => ({ ...slot, kind: 'area' as const }));
const key = (at: readonly [number, number]): string => `${at[0]},${at[1]}`;

function openBundle(
  frame: number,
  width: number,
  height: number,
  step: { moved?: { dx: number; dy: number }; remap?: { slots: Slot[] }; slots?: Slot[]; earlier?: Earlier[] },
  spots: Spot[] = [],
): Bundle {
  const map = {
    ...shipped.map,
    width,
    height,
    ground: Array.from({ length: height }, () => OPEN.repeat(width)),
    levels: Array.from({ length: height }, () => '0'.repeat(width)),
    props: [],
    spawn: { x: 0, y: 0 },
    slots: rects(step.slots ?? []),
    creatures: { kinds: shipped.map.creatures?.kinds ?? {}, spots },
    stones: { spots: [] },
    plan: undefined,
    retired_fires: undefined,
    moved_nodes: undefined,
    moved_props: undefined,
    moved_stones: undefined,
    regions: undefined,
    frame,
    moved: step.moved,
    remap: step.remap,
    earlier: step.earlier,
  };
  return { ...shipped, tag: `open-frame-${frame}`, map, instances: {}, pockets: {}, restores: {}, camps: {}, npcs: {} } as Bundle;
}

/** The shipped frame grown by five rows at the top: all authored map coordinates and wake coordinates move down. */
function grownShipped(earlier: Earlier[]): Bundle {
  const dy = 5;
  const map = structuredClone(shipped.map);
  map.height += dy;
  map.ground = [...Array<string>(dy).fill(OPEN.repeat(map.width)), ...map.ground];
  if (map.levels) map.levels = [...Array<string>(dy).fill('0'.repeat(map.width)), ...map.levels];
  map.spawn.y += dy;
  for (const row of map.slots) {
    row.y += dy;
    for (const tile of row.tiles ?? []) tile.y += dy;
  }
  for (const row of map.props) {
    row.y += dy;
    if (row.portal) row.portal.y += dy;
  }
  for (const row of map.creatures?.spots ?? []) {
    row.y += dy;
    for (const tile of row.route ?? []) tile[1] += dy;
  }
  for (const row of map.stones?.spots ?? []) row.y += dy;
  for (const row of map.retired_fires ?? []) row.y += dy;
  for (const row of map.moved_nodes ?? []) row.y += dy;
  for (const row of map.moved_props ?? []) row.y += dy;
  for (const row of map.moved_stones ?? []) row.y += dy;
  for (const row of map.regions ?? []) row.y += dy;
  if (map.plan) {
    for (const region of map.plan.regions ?? []) for (const cell of region.cells) cell[1] += dy;
    for (const path of map.plan.paths ?? []) for (const tile of path.via) tile[1] += dy;
    for (const route of map.plan.routes ?? []) for (const tile of route.via) tile[1] += dy;
    for (const tile of map.plan.rests ?? []) tile.y += dy;
    for (const exit of map.plan.exits ?? []) if (exit.at) exit.at[1] += dy;
  }
  map.frame = 3;
  map.moved = { dx: 0, dy };
  delete map.remap;
  map.earlier = earlier;
  const pockets = Object.fromEntries(Object.entries(shipped.pockets).map(([id, pocket]) => [id, { ...pocket, wake: { ...pocket.wake, y: pocket.wake.y + dy } }]));
  const instances = Object.fromEntries(Object.entries(shipped.instances).map(([id, instance]) => [id, { ...instance, y: instance.y + dy }]));
  const npcs = structuredClone(shipped.npcs);
  for (const npc of Object.values(npcs)) if (npc.home) npc.home.door[1] += dy;
  return { ...shipped, tag: 'grown-frame-3', map, pockets, instances, npcs };
}

const shippedStep: Earlier = {
  frame: 2,
  width: shipped.map.width,
  height: shipped.map.height,
  remap: structuredClone(shipped.map.remap!),
  slots: shipped.map.slots.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
};
const grown = grownShipped([shippedStep]);

function savedOn(bundle: Bundle, tiles: Tile[], spots: Spot[] = []): State {
  const state = newState(bundle, 7);
  const p = state.player;
  p.at = [...tiles[0]!] as Tile;
  p.restored = Object.keys(bundle.restores).sort();
  p.own = { at: [...tiles[1]!] as Tile, lit: 0, until: 1, log: 1 };
  p.carcasses = [{ id: 1, kind: 'core/roe', at: [...tiles[2]!] as Tile, grade: 1, since: 0 }];
  p.packs = [{ id: 1, at: [...tiles[3]!] as Tile, items: { [BERRY]: 1 }, until: 100 }];
  p.snares = [{ at: [...tiles[4]!] as Tile, readyDay: 2 }];
  p.stones = {
    taken: { '0': true },
    placed: { [key(tiles[5]!)]: { [STONE]: 2 } },
    returns: [{ key: key(tiles[6]!), kind: STONE, at: 5 }, { key: '', kind: STONE, at: 6 }],
  };
  if (key(tiles[0]!) !== key(tiles[5]!)) p.stones.placed[key(tiles[0]!)] = { [STONE]: 3 };
  p.ground = {
    [key(tiles[7]!)]: { [BERRY]: 1, [TOOL]: 1, [MEAT]: 1 },
    [key(tiles[8]!)]: { [BERRY]: 2, [TOOL]: 1, [MEAT]: 2 },
  };
  p.groundWear = { [key(tiles[7]!)]: { [TOOL]: 3 }, [key(tiles[8]!)]: { [TOOL]: 4 } };
  p.huntStock = {
    bag: {},
    ground: {
      [key(tiles[7]!)]: { [MEAT]: [{ qty: 1, until: 90 }] },
      [key(tiles[8]!)]: { [MEAT]: [{ qty: 2, until: 90 }] },
    },
  };
  if (spots.length >= 1) p.preyReturns = { [preyKey(spots[0]!)]: 90 };
  if (spots.length >= 2) {
    p.preySeats = { [preyKey(spots[0]!)]: preyKey(spots[1]!) };
  }
  state.content = 'older-map';
  return state;
}

function tileState(state: State): unknown {
  const p = state.player;
  return {
    own: p.own,
    carcasses: p.carcasses,
    packs: p.packs,
    snares: p.snares,
    preyReturns: p.preyReturns,
    preySeats: p.preySeats,
    stones: p.stones,
    ground: p.ground,
    groundWear: p.groundWear,
    huntStock: p.huntStock,
  };
}

function compareComposed(combined: Bundle, frames: Bundle[], saved: State, playerAt: Tile): State {
  const direct = adaptState(combined, saved)!;
  const oneAtATime = frames.reduce((state, bundle) => adaptState(bundle, state)!, saved);
  expect(tileState(direct)).toEqual(tileState(oneAtATime));
  // The reach check runs after every separate adapt and may move player.at at a middle frame. The composed carry is
  // the rule under test, so its player tile is checked against the hand-worked/composed value instead.
  expect(direct.player.at).toEqual(playerAt);
  expect(adaptState(combined, direct)).toEqual(direct);
  return direct;
}

function survivingClassicSpots(): Spot[] {
  const today = new Set((shipped.map.creatures?.spots ?? []).map(preyKey));
  return (classic.map.creatures?.spots ?? []).filter((spot) => {
    const [x, y] = remapTile(shipped, [spot.x, spot.y]);
    return today.has(preyKey({ ...spot, x, y }));
  });
}

describe('a save crosses the shipped remap and the next moved frame', () => {
  test('the shipped remap is the earlier step and every saved tile then moves down five rows', () => {
    const spots = survivingClassicSpots();
    expect(spots.length).toBeGreaterThan(0);
    const bridge: Tile[] = [[13, 17], [14, 17], [15, 18], [13, 17], [15, 18], [14, 17], [15, 18], [13, 17], [14, 17]];
    const saved = savedOn(classic, bridge, spots.slice(0, 1));
    const direct = compareComposed(grown, [shipped, grownShipped([])], saved, [8, 11]);

    // Hand-worked: the old bridge's 3x2 slot at (13,17) becomes the 2x2 slot at (8,6), then moves down 5.
    expect(direct.player.own!.at).toEqual([8, 11]);
    expect(direct.player.carcasses![0]!.at).toEqual([9, 12]);
    expect(direct.player.ground).toMatchObject({ '8,11': { [BERRY]: 3 } });
    expect(direct.player.stones!.placed).toEqual({ '8,11': { [STONE]: 5 } });
    expect(direct.player.groundWear).toEqual({ '8,11': { [TOOL]: 7 } });
    expect(direct.player.huntStock!.ground).toEqual({ '8,11': { [MEAT]: [{ qty: 3, until: 90 }] } });
    expect(direct.player.stones!.returns[1]!.key).toBe('');
    expect(direct.frame).toBe(3);
  });

  test('a coarse grid is carried exactly as the two frame bundles carry it one after another', () => {
    const saved = newState(classic, 9);
    saved.content = 'frame-1';
    saved.player.ground = {};
    for (let y = 0; y < classic.map.height; y += 11) {
      for (let x = 0; x < classic.map.width; x += 13) saved.player.ground[key([x, y])] = { [BERRY]: 1 };
    }
    const direct = adaptState(grown, saved)!;
    const sequential = adaptState(grownShipped([]), adaptState(shipped, saved)!)!;
    expect(direct.player.ground).toEqual(sequential.player.ground);
  });
});

function threeFrameCase(order: 'remap-moved-moved' | 'moved-remap-moved'): {
  first: Bundle;
  frames: [Bundle, Bundle, Bundle];
  combined: Bundle;
  sourceSpots: Spot[];
  tiles: Tile[];
  playerAt: Tile;
} {
  const a: Slot[] = [{ id: 'core/test-area', x: 2, y: 2, w: 4, h: 4 }];
  const b: Slot[] = [{ id: 'core/test-area', x: 6, y: 4, w: 4, h: 4 }];
  const c: Slot[] = [{ id: 'core/test-area', x: 4, y: 8, w: 4, h: 4 }];
  const sourceSpots: Spot[] = [{ kind: 'core/sparrow', x: 2, y: 2 }, { kind: 'core/sparrow', x: 3, y: 2 }];
  if (order === 'remap-moved-moved') {
    const frame1 = openBundle(1, 16, 16, { slots: a }, sourceSpots);
    const spots2 = sourceSpots.map((spot) => ({ ...spot, x: spot.x + 4, y: spot.y + 2 }));
    const frame2 = openBundle(2, 16, 16, { remap: { slots: a }, slots: b }, spots2);
    const spots3 = spots2.map((spot) => ({ ...spot, x: spot.x + 2, y: spot.y + 1 }));
    const frame3 = openBundle(3, 20, 20, { moved: { dx: 2, dy: 1 }, slots: b }, spots3);
    const spots4 = spots3.map((spot) => ({ ...spot, x: spot.x - 1, y: spot.y + 3 }));
    const earlier: Earlier[] = [
      { frame: 2, width: 16, height: 16, remap: { slots: a }, slots: b },
      { frame: 3, width: 20, height: 20, moved: { dx: 2, dy: 1 } },
    ];
    const combined = openBundle(4, 20, 20, { moved: { dx: -1, dy: 3 }, slots: b, earlier }, spots4);
    const frame4 = openBundle(4, 20, 20, { moved: { dx: -1, dy: 3 }, slots: b }, spots4);
    return { first: frame1, frames: [frame2, frame3, frame4], combined, sourceSpots, tiles: [[2, 2], [3, 2], [4, 2], [5, 2], [2, 3], [3, 3], [4, 3], [2, 2], [3, 2]], playerAt: [7, 8] };
  }

  const frame1 = openBundle(1, 16, 16, { slots: a }, sourceSpots);
  const spots2 = sourceSpots.map((spot) => ({ ...spot, x: spot.x + 2, y: spot.y + 1 }));
  const frame2 = openBundle(2, 16, 16, { moved: { dx: 2, dy: 1 }, slots: b }, spots2);
  const remapFrom = a.map((slot) => ({ ...slot, x: slot.x + 2, y: slot.y + 1 }));
  const spots3 = spots2.map((spot) => ({ ...spot, y: spot.y + 5 }));
  const frame3 = openBundle(3, 20, 20, { remap: { slots: remapFrom }, slots: c }, spots3);
  const spots4 = spots3.map((spot) => ({ ...spot, x: spot.x + 1, y: spot.y - 2 }));
  const earlier: Earlier[] = [
    { frame: 2, width: 16, height: 16, moved: { dx: 2, dy: 1 } },
    { frame: 3, width: 20, height: 20, remap: { slots: remapFrom }, slots: c },
  ];
  const combined = openBundle(4, 20, 20, { moved: { dx: 1, dy: -2 }, slots: c, earlier }, spots4);
  const frame4 = openBundle(4, 20, 20, { moved: { dx: 1, dy: -2 }, slots: c }, spots4);
  return { first: frame1, frames: [frame2, frame3, frame4], combined, sourceSpots, tiles: [[2, 2], [3, 2], [4, 2], [5, 2], [2, 3], [3, 3], [4, 3], [2, 2], [3, 2]], playerAt: [5, 6] };
}

describe.each(['remap-moved-moved', 'moved-remap-moved'] as const)('three steps: %s', (order) => {
  test('the coarse grid and every tile-bearing kind equal the three bundles adapted one at a time', () => {
    const c = threeFrameCase(order);
    const saved = savedOn(c.first, c.tiles, c.sourceSpots);
    saved.player.ground ??= {};
    for (let y = 0; y <= 12; y += 4) for (let x = 0; x <= 12; x += 4) saved.player.ground[key([x, y])] = { [BERRY]: 1 };
    compareComposed(c.combined, c.frames, saved, c.playerAt);
  });

  test('a save beginning at either middle frame takes only the steps after it', () => {
    const c = threeFrameCase(order);
    const from2 = savedOn(c.frames[0], Array<Tile>(9).fill([6, 4]), c.frames[0].map.creatures?.spots ?? []);
    const direct2 = adaptState(c.combined, from2)!;
    const sequential2 = c.frames.slice(1).reduce((state, bundle) => adaptState(bundle, state)!, from2);
    expect(tileState(direct2)).toEqual(tileState(sequential2));
    const from3 = savedOn(c.frames[1], Array<Tile>(9).fill([8, 5]), c.frames[1].map.creatures?.spots ?? []);
    expect(tileState(adaptState(c.combined, from3)!)).toEqual(tileState(adaptState(c.frames[2], from3)!));
  });
});

describe('the composed carry rules', () => {
  test('each step clamps to its own frame before the next step', () => {
    const earlier: Earlier[] = [{ frame: 2, width: 8, height: 8, moved: { dx: 5, dy: 0 } }];
    const map = openBundle(3, 20, 20, { moved: { dx: -3, dy: 0 }, earlier });
    const saved = newState(openBundle(1, 20, 20, {}), 1);
    saved.player.ground = { '6,2': { [BERRY]: 1 } };
    expect(adaptState(map, saved)!.player.ground).toEqual({ '4,2': { [BERRY]: 1 } });
  });

  test('move-only cooldowns look back by the summed shift', () => {
    const earlier: Earlier[] = [
      { frame: 2, width: 20, height: 20, moved: { dx: 1, dy: 2 } },
      { frame: 3, width: 20, height: 20, moved: { dx: 3, dy: 0 } },
    ];
    const spots = [{ kind: 'core/sparrow', x: 9, y: 8 }];
    const map = openBundle(4, 20, 20, { moved: { dx: 0, dy: -1 }, earlier }, spots);
    const saved = newState(openBundle(1, 20, 20, {}), 1);
    saved.player.preyReturns = { 'core/sparrow@5,7': 90, 'core/sparrow@1,1': 80 };
    expect(adaptState(map, saved)!.player.preyReturns).toEqual({ 'core/sparrow@9,8': 90 });
  });

  test('a remapped cooldown is tested against spots once, after the last step', () => {
    const from = [{ id: 'core/a', x: 2, y: 2, w: 2, h: 2 }];
    const to = [{ id: 'core/a', x: 6, y: 4, w: 2, h: 2 }];
    const earlier: Earlier[] = [{ frame: 2, width: 16, height: 16, remap: { slots: from }, slots: to }];
    const map = openBundle(3, 20, 20, { moved: { dx: 1, dy: 2 }, earlier }, [{ kind: 'core/sparrow', x: 7, y: 6 }]);
    const saved = newState(openBundle(1, 16, 16, { slots: from }), 1);
    saved.player.preyReturns = { 'core/sparrow@2,2': 90 };
    expect(adaptState(map, saved)!.player.preyReturns).toEqual({ 'core/sparrow@7,6': 90 });
  });

  test('stones.taken survives moves only and is emptied by a remap in the middle', () => {
    const movedEarlier: Earlier[] = [{ frame: 2, width: 20, height: 20, moved: { dx: 1, dy: 0 } }];
    const remapEarlier: Earlier[] = [{ frame: 2, width: 20, height: 20, remap: { slots: [{ id: 'core/a', x: 1, y: 1, w: 2, h: 2 }] }, slots: [{ id: 'core/a', x: 2, y: 2, w: 2, h: 2 }] }];
    const save = () => {
      const state = newState(openBundle(1, 20, 20, {}), 1);
      state.player.stones = { taken: { '0': true }, placed: {}, returns: [] };
      return state;
    };
    expect(adaptState(openBundle(3, 20, 20, { moved: { dx: 1, dy: 0 }, earlier: movedEarlier }), save())!.player.stones!.taken).toEqual({ '0': true });
    expect(adaptState(openBundle(3, 20, 20, { moved: { dx: 1, dy: 0 }, earlier: remapEarlier }), save())!.player.stones!.taken).toEqual({});
  });

  test('a missing middle step is an identity, never an exception; current and later saves stay put', () => {
    const earlier: Earlier[] = [{ frame: 2, width: 20, height: 20, moved: { dx: 2, dy: 0 } }];
    const map = openBundle(4, 20, 20, { moved: { dx: 0, dy: 3 }, earlier });
    const saved = newState(openBundle(1, 20, 20, {}), 1);
    saved.player.ground = { '1,1': { [BERRY]: 1 } };
    expect(() => adaptState(map, saved)).not.toThrow();
    expect(adaptState(map, saved)!.player.ground).toEqual({ '3,4': { [BERRY]: 1 } });
    for (const frame of [4, 5]) {
      const later = structuredClone(saved);
      later.frame = frame;
      expect(adaptState(map, later)!.player.ground).toEqual({ '1,1': { [BERRY]: 1 } });
      expect(adaptState(map, later)!.frame).toBe(frame);
    }
  });
});

describe('checkFrame history', () => {
  const messages = (bundle: Bundle): string[] => checkFrame(bundle, {}).map((issue) => issue.message);
  const valid = () => grownShipped([structuredClone(shippedStep)]);

  test('the shipped map is clean, so is the painted frame 2, and the content merger passes earlier through', () => {
    expect(checkFrame(loadBundle(), {})).toEqual([]);
    expect(checkFrame(shipped, {})).toEqual([]);
    expect(checkFrame(valid(), {})).toEqual([]);
    const { files } = loadAll();
    const mapFile = files.find((file) => file.rel === 'core/map.json')!;
    const data = mapFile.data as unknown as { map: Record<string, unknown> };
    data.map = { ...data.map, frame: 3, moved: { dx: 0, dy: 0 }, remap: undefined, earlier: [shippedStep] };
    const bundle = assemble(files, readBoard()).bundle!;
    expect(bundle.map.earlier).toEqual([shippedStep]);
  });

  test('every older frame is present exactly once, ascending, and none is today or later', () => {
    const missing = valid();
    missing.map.earlier = [];
    expect(messages(missing)).toContain('no earlier step carries saves into frame 2');
    const duplicate = valid();
    duplicate.map.earlier = [structuredClone(shippedStep), structuredClone(shippedStep)];
    expect(messages(duplicate)).toContain('frame 2 is listed twice: each earlier frame has one step');
    const descending = { ...valid(), map: { ...valid().map, frame: 4, earlier: [
      { frame: 3, width: 20, height: 20, moved: { dx: 0, dy: 0 } },
      structuredClone(shippedStep),
    ] } } as Bundle;
    expect(messages(descending)).toContain('earlier steps ascend by frame: 2 comes after 3');
    const today = valid();
    today.map.earlier = [{ ...structuredClone(shippedStep), frame: 3 }];
    expect(messages(today)).toContain("frame 3 is not earlier than today's frame 3");
    const second = { ...shipped, map: { ...shipped.map, earlier: [structuredClone(shippedStep)] } } as Bundle;
    expect(messages(second)).toEqual(["frame 2 is not earlier than today's frame 2"]);
    const tooEarly = valid();
    tooEarly.map.earlier = [{ ...structuredClone(shippedStep), frame: 1 }];
    expect(messages(tooEarly)).toContain('an earlier step starts at frame 2, not frame 1');
  });

  test('today and each earlier entry name exactly one carry', () => {
    const noToday = valid();
    delete noToday.map.moved;
    expect(messages(noToday)).toContain("a map of frame 3 needs a `moved` or `remap` step into today's frame");
    const neither = valid();
    delete neither.map.earlier![0]!.remap;
    expect(messages(neither)).toContain('an earlier step needs `moved` or `remap` to carry saves');
    const both = valid();
    both.map.earlier![0]!.moved = { dx: 0, dy: 0 };
    expect(messages(both)).toContain('an earlier step carries saves by `moved` or by `remap`, not both');
  });

  test('an earlier remap has unique source and target ids, and every source has a target', () => {
    const noTargets = valid();
    delete noTargets.map.earlier![0]!.slots;
    expect(messages(noTargets)).toContain('a remap step needs the slots of its own frame as targets');
    const sourceTwice = valid();
    sourceTwice.map.earlier![0]!.remap!.slots.push(structuredClone(sourceTwice.map.earlier![0]!.remap!.slots[0]!));
    expect(messages(sourceTwice)).toContain(`"${sourceTwice.map.earlier![0]!.remap!.slots[0]!.id}" is listed twice in this earlier remap`);
    const targetTwice = valid();
    targetTwice.map.earlier![0]!.slots!.push(structuredClone(targetTwice.map.earlier![0]!.slots![0]!));
    expect(messages(targetTwice)).toContain(`"${targetTwice.map.earlier![0]!.slots![0]!.id}" is listed twice in this earlier frame's slots`);
    const missingTarget = valid();
    missingTarget.map.earlier![0]!.slots = missingTarget.map.earlier![0]!.slots!.filter((slot) => slot.id !== missingTarget.map.earlier![0]!.remap!.slots[0]!.id);
    expect(messages(missingTarget)).toContain(`"${missingTarget.map.earlier![0]!.remap!.slots[0]!.id}" is no slot of frame 2, so nothing saved in it can be carried`);
  });

  test('a frame 2 map without its step is refused', () => {
    const bare = { ...shipped, map: { ...shipped.map, remap: undefined } } as Bundle;
    expect(messages(bare)).toEqual(["a map of frame 2 needs a `moved` or `remap` step into today's frame"]);
  });

  test('a slot of an earlier frame lies inside it, and where the next remap says it lay', () => {
    const a = { id: 'core/a', x: 2, y: 2, w: 2, h: 2 };
    const step = (slots: Slot[]): Earlier[] => [{ frame: 2, width: 16, height: 16, remap: { slots: [a] }, slots }];
    const check = (slots: Slot[], from: Slot) => messages(openBundle(3, 20, 20, { remap: { slots: [from] }, slots: [a], earlier: step(slots) }));
    const there = { ...a, x: 10 };
    expect(check([there], there)).toEqual([]);
    expect(check([there], a)).toEqual(['"core/a" lies elsewhere in the remap into frame 3: both name where it lay in frame 2']);
    const out = { ...a, x: 15 };
    expect(check([out], out)).toEqual(['"core/a" reaches outside frame 2 (16x16)']);
  });

  test('slots copied from today, already moved, are caught, and so is a remap that forgets the move between', () => {
    const copied = valid();
    copied.map.earlier![0]!.slots = copied.map.slots.map(({ id, x, y, w, h }) => ({ id, x, y, w, h }));
    expect(messages(copied)).toContain("these are today's slots, already moved by 0,5: give them where they lay in frame 2");

    const a = { id: 'core/a', x: 2, y: 2, w: 2, h: 2 };
    const between: Earlier[] = [
      { frame: 2, width: 16, height: 16, remap: { slots: [a] }, slots: [a] },
      { frame: 3, width: 16, height: 16, moved: { dx: 0, dy: 5 } },
    ];
    const check = (from: Slot) => messages(openBundle(4, 20, 20, { remap: { slots: [from] }, slots: [a], earlier: between }));
    expect(check({ ...a, y: 7 })).toEqual([]);
    expect(check(a)).toEqual(['"core/a" lies elsewhere in the remap into frame 4: both name where it lay in frame 2']);
  });

  test('a moved earlier step has no target slots', () => {
    const moved = valid();
    moved.map.earlier = [{ frame: 2, width: 20, height: 20, moved: { dx: 1, dy: 1 }, slots: [{ id: 'core/a', x: 1, y: 1, w: 1, h: 1 }] }];
    expect(messages(moved)).toContain('a moved step has no slots: its whole frame shifts together');
  });
});
