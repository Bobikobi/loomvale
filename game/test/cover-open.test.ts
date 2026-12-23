/** The see-through opening as the night's light reads it (cover-open.ts): the figure keeps their own light inside it, the thing keeps its own around it, and nothing is made while the figure stands. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { app } from '../src/app';
import { type CoverOpening, OpenCovers, isOpen, openCell } from '../src/cover-open';
import { type CasterRaster, coverCaster } from '../src/pool-casters';
import { WorldScene } from '../src/scenes/world';
import { SignBoards } from '../src/sign-boards';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const ART = 4;
/** an opening `w` x `h` art px at (x, y), open in its upper `rows` rows only, as behind stone */
function opening(x: number, y: number, w: number, h: number, rows: number): CoverOpening {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < rows; j++) for (let i = 0; i < w; i++) data[(j * w + i) * 4 + 3] = 255;
  return { x, y, w, h, data };
}

describe('a cover with an opening', () => {
  const body = () => ({ x: 8, y: 8, w: 8, h: 12, mask: new Uint8Array(96).fill(1) }) as unknown as CasterRaster;
  const wall = { view: { bx: 0, by: 0, bw: 8, bh: 8, cutX: 0, cutY: 0, cutW: 32, cutH: 32, flipX: false }, alpha: new Uint8Array(32 * 32).fill(255), aw: 32, ah: 32 };

  it('takes the whole body when it has none', () => {
    const r = body();
    expect(coverCaster(r, [wall], ART, 0, 0)).toBe(96);
  });

  it('leaves the body its light inside it and takes the rest: the legs behind the stone show nothing of the body', () => {
    const r = body();
    // over the body's columns 2 to 5 (land 10 to 13) and its first 5 rows
    expect(coverCaster(r, [{ ...wall, open: opening(10 / ART, 8 / ART, 4, 12, 5) }], ART, 0, 0)).toBe(96 - 20);
    for (let j = 0; j < 12; j++) for (let i = 0; i < 8; i++) expect(r.mask[j * 8 + i], `${i},${j}`).toBe(i >= 2 && i < 6 && j < 5 ? 1 : 0);
  });

  it('gives the body nothing back that a second thing without an opening covers', () => {
    const r = body();
    coverCaster(r, [{ ...wall, open: opening(8 / ART, 8 / ART, 8, 12, 12) }, wall], ART, 0, 0);
    expect(r.mask.some((m) => m === 1)).toBe(false);
  });

  it('is open from half on, and nowhere outside its picture', () => {
    const o = opening(0, 0, 2, 2, 2);
    (o.data as Uint8ClampedArray)[3] = 127;
    expect([isOpen(o, 0, 0), isOpen(o, 1, 0), isOpen(o, -1, 0), isOpen(o, 2, 0), isOpen(o, 0, 2)]).toEqual([false, true, false, false, false]);
  });
});

describe("the opening's place", () => {
  it("steps with the body's own floored place and never by itself, wherever between two pixels the body stands", () => {
    const cells = new Set<number>();
    for (let k = 0; k < 400; k++) {
      const at = 100 + k * 0.0137;
      cells.add(openCell(at, at + 11.875, 3, 26, ART) - Math.floor((at - 3) * ART));
    }
    expect(cells.size).toBe(1);
  });
});

describe("the player's covers behind an open thing (world.ts coversOf)", () => {
  afterEach(() => { delete (app as { painted?: unknown }).painted; });
  const frame = { name: '0', texture: { key: 'arch' } };
  const alpha = { alpha: new Uint8Array(16), w: 4, h: 4 };
  const thing = (x: number, y: number, depth: number) => ({ x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 16, depth, visible: true, active: true, alpha: 1, blendMode: 0, rotation: 0, flipX: false, texture: { key: 'arch' }, frame });
  const rect = { x: 0, y: 0, right: 64, bottom: 64 };

  function scene(arches: ReturnType<typeof thing>[]) {
    const player = thing(20, 20, 2);
    const other = thing(22, 20, 2);
    const state = { open: false, at: 7, hold: new Set<string>() };
    (app as { painted?: unknown }).painted = {
      openingIn: () => (state.open ? { key: `waist${state.at},9`, at: () => opening(state.at, 9, 4, 4, 2) } : undefined),
      hold: state.hold, stand: undefined, isStrip: () => false, stripCovers: () => {}, grassCover: () => undefined,
    };
    const w = Object.assign(Object.create(WorldScene.prototype) as object, {
      children: { list: [player, other, ...arches] }, player, signBoards: new SignBoards(), coverNear: new Map(), coverMade: new WeakMap(), steadyOf: new WeakMap(),
      coverCounts: { calls: 0, made: 0, kept: 0, checked: 0, wrong: 0, relists: 0, scanned: 0, nearRead: 0, same: 0, sameKey: 0, listed: 0, touched: 0, checkedNear: 0 },
      verifyCovers: true, events: { on: () => {} }, gatherAt: 0, gatherOf: { x: 0, y: 0 }, inGather: false, oldCovers: false, frameAlpha: { of: () => alpha }, time: { now: 0 },
      opened: [], openPieces: [], openRecs: new OpenCovers(),
    }) as unknown as { coversOf(p: unknown, pb: unknown): { key: string; open?: CoverOpening }[]; openRecs: { made: number }; coverCounts: { made: number; wrong: number } };
    return { w, player, other, state };
  }

  it('makes no new record in 60 frames of standing, and one when the opening moves', () => {
    const { w, player, state } = scene([thing(24, 40, 6)]);
    state.open = true;
    const first = w.coversOf(player, rect)[0];
    expect(first!.open).toBeDefined();
    for (let k = 0; k < 60; k++) expect(w.coversOf(player, rect)[0]).toBe(first);
    expect([w.openRecs.made, w.coverCounts.made, w.coverCounts.wrong]).toEqual([1, 1, 0]);
    state.at = 8;
    expect(w.coversOf(player, rect)[0]!.key).not.toBe(first!.key);
    expect(w.openRecs.made).toBe(2);
  });

  it('changes the key when it opens or closes under a standing player, and gives every other body the plain record', () => {
    const { w, player, other, state } = scene([thing(24, 40, 6)]);
    const shut = w.coversOf(player, rect)[0]!;
    state.open = true;
    const open = w.coversOf(player, rect)[0]!;
    expect(open.key).not.toBe(shut.key);
    expect(open.key).not.toContain('+');
    expect(w.coversOf(other, rect).find((c) => c.key === shut.key)).toBe(shut);
    state.open = false;
    expect(w.coversOf(player, rect)[0]).toBe(shut);
  });

  it('reads the openings by the long way too (`?hold=oldcovers`), so the lever draws the same light', () => {
    const { w, player, state } = scene([thing(24, 40, 6)]);
    state.open = true;
    state.hold.add('oldcovers');
    expect(w.coversOf(player, rect).filter((c) => c.open)).toHaveLength(1);
  });

  it('reads four opened things at most; the ones past them stay whole', () => {
    const { w, player, state } = scene([0, 1, 2, 3, 4, 5].map((k) => thing(20 + k, 40, 6 + k / 10)));
    state.open = true;
    expect(w.coversOf(player, rect).filter((c) => c.open)).toHaveLength(4);
  });
});
