/**
 * Where grass cuts a body's legs, the shades under it lie on the row where the legs go into the grass (grass-rise.ts): the player of every race, and the creatures grass cuts by the same code.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

import { RISE_SLACK, hiddenRows, riseOf, stepRise, type Rise } from '../src/grass-rise';
import { setDeep } from '../src/grass-trial';
import { PaintedMount } from '../src/painted';
import { CHUNK, chunkThreads, threadEdge, type Thread } from '../src/painted-threads-core';

afterEach(() => setDeep('off'));

const ART = 4;
/** meadow west of column `line` */
const grassTo = (line: number) => {
  const field = { meadow: (x: number) => x < line, bare: () => false, colour: (): Pick<Thread, 'mean' | 'span'> => ({ mean: [90, 120, 40], span: [20, 20, 10] }) };
  return [-1, 0, 1, 2].flatMap((i) => [-1, 0, 1].flatMap((j) => chunkThreads(i, j, field)));
};

describe('the rows grass hides', () => {
  it('are the mean over the columns of the feet, a bare column counted 0, and no higher than the cap', () => {
    const edge = { x0: 0, tips: [90, 90, 90, 90, Infinity, Infinity, Infinity, Infinity] };
    expect(hiddenRows(edge, { ax: 2, ay: 100, hw: 2 })).toBe(10);
    expect(hiddenRows(edge, { ax: 4, ay: 100, hw: 4 })).toBe(5);
    expect(hiddenRows({ ...edge, cap: 96 }, { ax: 2, ay: 100, hw: 2 })).toBe(4);
    expect(hiddenRows(edge, { ax: 40, ay: 100, hw: 4 })).toBe(0);
  });

  it('put the shade within 2 art px of the legs\' last seen pixel, over a whole field', () => {
    const threads = grassTo(Infinity);
    let asked = 0;
    for (let ax = 10; ax < CHUNK.w; ax += 7) {
      const body = { ax, ay: 50, hw: 7 };
      const e = threadEdge(threads, body);
      if (!e) continue;
      asked++;
      const rise = hiddenRows(e, body);
      const seen: number[] = [];
      for (let x = ax - 7; x < ax + 7; x++) seen.push(Math.min(body.ay, e.tips[x - e.x0]!));
      seen.sort((a, b) => a - b);
      expect(Math.abs(body.ay - rise - seen[seen.length >> 1]!), `at ${ax}`).toBeLessThanOrEqual(2);
    }
    expect(asked).toBeGreaterThan(10);
  });
});

describe('the rise glides', () => {
  const from = (now: number, wants: number[]): number[] => {
    const r: Rise = { now, want: now, at: '', off: false };
    return wants.map((want) => { r.want = want; stepRise(r); return r.now; });
  };

  it('steps one art px a frame until it is there', () => {
    expect(from(0, Array(10).fill(8))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8, 8]);
    expect(from(5, Array(7).fill(0))).toEqual([4, 3, 2, 1, 0, 0, 0]);
  });

  it('lies still while the field\'s teeth change the cut by a row, and never stays further off than the slack', () => {
    expect(from(4, [5, 3, 5, 4, 3, 5.5, 2.5])).toEqual([4, 4, 4, 4, 4, 4, 4]);
    expect(RISE_SLACK).toBeLessThan(2);
    expect(from(4, [5.6, 5.6, 5.6])).toEqual([5, 6, 6]);
    // out of the grass nothing is left of it
    expect(from(1, [0, 0])).toEqual([0, 0]);
  });

  it('never hops on a walk out over a field\'s rim and back', () => {
    const threads = grassTo(100);
    let r: Rise | undefined;
    const rows: number[] = [];
    const path = [...Array(161).keys()].map((k) => 40 + (k <= 80 ? k : 160 - k) * 1.5);
    for (const ax of path) {
      const body = { ax, ay: 50, hw: 7 };
      const e = threadEdge(threads, body);
      r = riseOf(r, `${Math.round(ax)}`, () => (e ? hiddenRows(e, body) : 0));
      rows.push(r.now);
    }
    expect(Math.max(...rows)).toBeGreaterThan(1);
    expect(rows[80]).toBe(0);
    rows.forEach((v, i) => expect(Math.abs(v - (rows[i - 1] ?? 0))).toBeLessThanOrEqual(1));
  });

  it('is not read again while the body stands', () => {
    const read = vi.fn(() => 6);
    let r: Rise | undefined;
    for (let k = 0; k < 180; k++) r = riseOf(r, 'here', read);
    expect(read).toHaveBeenCalledTimes(1);
    expect(r!.now).toBe(6);
  });
});

interface Spr { x: number; y: number; active: boolean; visible: boolean; flipX: boolean; texture: { key: string } }
interface Mount { stepRises(): void; riseOn(s: unknown): number; shadeFoot(p: unknown): [number, number]; blades: { edge: unknown; cutV: string } }

/** The mount over a player and one creature, each cut `rows` deep by grass while `cut` says so. */
function mount(key: string, creature: string, rows: number) {
  const spr = (k: string): Spr => ({ x: 100, y: 200, active: true, visible: true, flipX: false, texture: { key: k } });
  const [player, animal] = [spr(key), spr(creature)];
  const casts = new Map<unknown, { rise?: number }>([[player, {}], [animal, {}]]);
  const state = { cut: true, rows };
  const edge = {};
  const blades = {
    cutV: '1',
    get edge() { return state.cut ? edge : undefined; },
    creatureEdges: () => (state.cut ? [[animal, edge]] : []),
    hiddenOn: vi.fn(() => state.rows),
  };
  const m = Object.assign(Object.create(PaintedMount.prototype), { world: { player, cast: { of: (s: unknown) => casts.get(s) } }, blades, rises: new Map(), drawnSole: () => [100, 210] }) as Mount;
  return { m, player, animal, casts, state, blades };
}

describe('every body grass cuts lays its shades on that row', () => {
  it.each(['human', 'elf', 'skeleton'])('the %s: the ring and the patch, the cast shadow and the night\'s shades by one number, and back on the sole in the open', (race) => {
    const { m, player, casts, state } = mount(`core/base-kit:chars/${race}_idle_left`, 'core/base-kit:creatures/wolf_idle', 7);
    for (let k = 1; k <= 12; k++) {
      m.stepRises();
      expect(m.riseOn(player)).toBe(Math.min(k, 7));
    }
    expect(m.shadeFoot(player)).toEqual([100, 210 - 7 / ART]);
    expect(casts.get(player)!.rise).toBe(7 / ART);
    state.cut = false;
    for (let k = 0; k < 12; k++) m.stepRises();
    expect(m.riseOn(player)).toBe(0);
    expect(casts.get(player)!.rise).toBe(0);
    expect(m.shadeFoot(player)).toEqual([100, 210]);
  });

  it.each(['sparrow', 'crow', 'hare', 'roe', 'wolf'])('a %s in the grass, by the same code', (kind) => {
    const { m, animal, casts } = mount('core/base-kit:chars/human_idle_left', `core/base-kit:creatures/${kind}_idle`, 3);
    for (let k = 0; k < 6; k++) m.stepRises();
    expect(m.riseOn(animal)).toBe(3);
    expect(casts.get(animal)!.rise).toBe(3 / ART);
  });

  it('reads a cut again when the body moves an art px, turns or the grass is made anew, not for a part of a px', () => {
    const { m, player, blades } = mount('core/base-kit:chars/elf_idle_left', 'core/base-kit:creatures/hare_idle', 5);
    for (let k = 0; k < 20; k++) m.stepRises();
    expect(blades.hiddenOn).toHaveBeenCalledTimes(2);
    player.x += 0.05;
    m.stepRises();
    expect(blades.hiddenOn).toHaveBeenCalledTimes(2);
    player.x += 1 / ART;
    m.stepRises();
    expect(blades.hiddenOn).toHaveBeenCalledTimes(3);
    player.flipX = true;
    m.stepRises();
    expect(blades.hiddenOn).toHaveBeenCalledTimes(4);
    blades.cutV = '2';
    m.stepRises();
    expect(blades.hiddenOn).toHaveBeenCalledTimes(6);
  });
});
