/**
 * A find that comes once, lost to a fall, goes back to its spot when the pack that holds it is gone (DECISIONS.md, 2026-10-10, "No way back is ever
 * closed"): a wake pocket's own spot, and a searchable that comes `once`. Same world as pack.test.ts: a copy of the bundle with one deadly pit.
 */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, test } from 'vitest';

import { type Action, type Bundle, type State, adaptState, migrateState, newState, spotOpen, step } from '@game/kernel';

import { loadPixelBundle } from '../../tools/test/helpers/world.js';

type Tile = [number, number];
/** a third of the way into the first night: the pit is awake */
const NIGHT = 500_000;
const NEXT_NOON = 1_300_000;
const BESIDE_PIT: Tile = [6, 22];
const PIT: Tile = [7, 22];
const AXE = 'core/axe';

let b: Bundle;
let spot: string;
let bySpot: Tile;

beforeAll(() => {
  b = structuredClone(loadPixelBundle());
  b.map.props = [
    ...b.map.props.filter((p) => !p.hazard),
    { id: 'test/pit', sprite: 'core/base-kit:props/standing_stone', x: PIT[0], y: PIT[1], w: 1, h: 1, solid: false, hazard: { kind: 'pit', window: ['night'] } },
  ];
  b.params.hazard.pit.harm_pct = 100;
  const [id, inst] = Object.entries(b.instances).find(([, i]) => i.kind === 'treasure' && i.source === 'core/bank-axe')!;
  spot = id;
  bySpot = [inst.x, inst.y + 1];
});

function begin(): State {
  const r = step(b, newState(b, 7), { t: 'start', race: 'core/human', name: '' }, 0);
  if (!r.ok) throw new Error(r.error);
  r.state.player.pocket = 'core/west-bank';
  delete r.state.player.bag[AXE];
  return r.state;
}
function act(s: State, a: Action, tick: number): State {
  const r = step(b, s, a, tick);
  if (!r.ok) throw new Error(`${a.t} refused: ${r.error}`);
  return r.state;
}
/** The state with the player stood on a tile at a tick, free to act. */
function place(s: State, at: Tile, tick: number): State {
  const out = structuredClone(s);
  Object.assign(out.player, { at: [...at], movedAt: tick, busyUntil: Math.min(out.player.busyUntil, tick) });
  out.tick = tick;
  return out;
}
const dig = (s: State, tick = 100): State => act(place(s, bySpot, tick), { t: 'dig', spot, at: bySpot }, tick);
const fall = (s: State, night = NIGHT): State => act(place(s, BESIDE_PIT, night), { t: 'move', at: PIT }, night + 190);
/** Any action at a tick: every step looks at the packs first. */
const wait = (s: State, tick: number): State => act(place(s, s.player.at, tick), { t: 'move', at: s.player.at }, tick);
const gone = (s: State): number => s.player.packs![0]!.until;

describe('a pocket\'s own find lost to a fall', () => {
  test('waits in the pack for its day, and then its spot is open and gives it again', () => {
    const dug = dig(begin());
    expect(dug.player.bag[AXE]).toBe(1);
    expect(spotOpen(b, dug, spot)).toBe(false);
    const fell = fall(dug);
    expect(fell.player.bag[AXE]).toBeUndefined();
    expect(fell.player.packs).toMatchObject([{ items: { [AXE]: 1 }, once: [{ spot, item: AXE }] }]);
    expect(spotOpen(b, wait(fell, gone(fell) - 1), spot)).toBe(false);
    const after = wait(fell, gone(fell));
    expect(after.player.packs).toBeUndefined();
    expect(spotOpen(b, after, spot)).toBe(true);
    const again = dig(after, gone(fell) + 1000);
    expect(again.player.bag[AXE]).toBe(1);
    expect(spotOpen(b, again, spot)).toBe(false);
  });

  test('taken back from the pack it opens nothing, and a second fall lays it down with its spot', () => {
    const fell = fall(dig(begin()));
    const out = act(place(fell, [5, 22], NEXT_NOON - 1000), { t: 'move', at: BESIDE_PIT }, NEXT_NOON);
    const back = act(out, { t: 'takepack', pack: 1, at: BESIDE_PIT }, NEXT_NOON + 100);
    expect(back.player.bag[AXE]).toBe(1);
    expect(spotOpen(b, wait(back, gone(fell)), spot)).toBe(false);
    const twice = fall(back, NIGHT + 1_200_000);
    expect(twice.player.packs).toMatchObject([{ id: 2, once: [{ spot, item: AXE }] }]);
    expect(spotOpen(b, wait(twice, gone(twice)), spot)).toBe(true);
  });

  test('put down before the fall it was not lost, and its spot stays shut', () => {
    const dug = dig(begin());
    const at = dug.player.at;
    const down = act(place(dug, at, 50_000), { t: 'drop', item: AXE, qty: 1, at }, 50_000);
    expect(down.player.outing?.once).toBeUndefined();
    const fell = fall(down);
    expect(fell.player.packs).toBeUndefined();
    expect(spotOpen(b, wait(fell, NIGHT + 2_000_000), spot)).toBe(false);
  });

  test('an axe of another source in a pack opens no spot', () => {
    const dug = dig(begin());
    // brought home: the walk is over, the find is safe
    dug.player.outing = null;
    const out = act(place(dug, [5, 22], NIGHT - 1000), { t: 'move', at: BESIDE_PIT }, NIGHT);
    out.player.outing!.gained[AXE] = 1;
    const fell = fall(out);
    expect(fell.player.packs).toMatchObject([{ items: { [AXE]: 1 } }]);
    expect(fell.player.packs![0]!.once).toBeUndefined();
    expect(spotOpen(b, wait(fell, gone(fell)), spot)).toBe(false);
  });

  test('a save of v0.1.22 with a pack loads unchanged, and its pack, which names no spot, opens nothing', () => {
    const file = JSON.parse(readFileSync(new URL('./fixtures/fallen-pack-kernel-0.53.0.json', import.meta.url), 'utf8')) as { spot: string; state: string };
    expect(file.spot).toBe(spot);
    const old = JSON.parse(file.state) as State;
    expect(old.player.packs).toMatchObject([{ items: { [AXE]: 1 } }]);
    expect(migrateState(old)).toEqual(old);
    const loaded = adaptState(b, old)!;
    for (const kept of ['bag', 'packs', 'wear', 'worn', 'quests', 'gold'] as const) expect(loaded.player[kept]).toEqual(old.player[kept]);
    expect(loaded.nodes).toEqual(old.nodes);
    const after = wait(loaded, gone(loaded));
    expect(after.player.packs).toBeUndefined();
    expect(spotOpen(b, after, spot)).toBe(false);
  });

  test('a save brought to content without the item forgets the find with it', () => {
    const fell = fall(dig(begin()));
    fell.player.packs![0]!.items['core/stone'] = 1;
    const items = { ...b.items };
    delete items[AXE];
    const moved = adaptState({ ...b, tag: 'test-next', items }, fell)!;
    expect(moved.player.packs).toMatchObject([{ items: { 'core/stone': 1 } }]);
    expect(moved.player.packs![0]!.once).toBeUndefined();
  });
});

describe('a searchable that comes once', () => {
  test('holds the row again when the pack with it is gone', () => {
    const [id, def] = Object.entries(b.searchables).find(([, d]) => d.place.prop !== undefined)!;
    const prop = b.map.props.find((p) => p.id === def.place.prop)!;
    const at: Tile = [prop.x, prop.y + prop.h];
    const PAGE = 'core/stew-scrap';
    const before = b;
    b = { ...b, searchables: { ...b.searchables, [id]: { ...def, once: true, rows: [{ item: PAGE, chance_pct: 100 }] } } };
    try {
      const seen = act(place(begin(), at, 100), { t: 'search', spot: id, at }, 100);
      const took = act(seen, { t: 'take', spot: id, at }, 200);
      expect(took.searched[id]!.rows).toEqual([]);
      const fell = fall(took);
      expect(fell.player.packs).toMatchObject([{ once: [{ spot: id, item: PAGE }] }]);
      expect(wait(fell, gone(fell)).searched[id]!.rows).toEqual([PAGE]);
    } finally {
      b = before;
    }
  });
});
