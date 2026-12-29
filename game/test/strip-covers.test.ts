/** The walls before a lit body, as painted.ts gives them to the night's light: each by its own rectangle, for the bodies that ask for strips and for none of the painting's own pieces. */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { app } from '../src/app';
import { PaintedMount } from '../src/painted';
import { OccIndex } from '../src/painted-occlude';
import { SignBoards } from '../src/sign-boards';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const base: Record<string | symbol, unknown> = { BlendModes: { NORMAL: 0 } };
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (base[k] ?? t[k] ?? any)), has: () => true });
});

const sprite = (key: string) => ({ texture: { key }, frame: { cutWidth: 16, cutHeight: 20 }, x: 320, y: 25, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, displayWidth: 16, displayHeight: 20, depth: 25, flipX: false, visible: true });

/** A figure and a painted bush at one place behind a wall in the land's second unit, whose corner is far to the left; the wall has a gap in its columns 1290 to 1293. */
function land() {
  const player = sprite('core/base-kit:chars/elf_down');
  const bush = sprite('painted:objects');
  const units = [{ ux: 0, uy: 0, x: 0, y: 0, w: 1024, h: 512 }, { ux: 1, uy: 0, x: 1024, y: 0, w: 1024, h: 512 }];
  const strip = { setCrop: () => strip, setDepth: () => strip, setVisible: () => strip };
  let reads = 0;
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    occ: new OccIndex({ format: 1, scene: 'test', rects: [[1260, 60, 40, 32, 129], [1600, 60, 40, 32, 129]] }, units),
    origin: [0, 0],
    world: { player, children: { list: [player, bush] }, noCast: new Set() },
    actorKeys: new Map(), actorAsks: new WeakMap(), stripWant: new Set(), stripAsk: new Set(), stripImgs: new Map(), stripPool: new Map(), stripRecs: new Map(), strips: new WeakSet(),
    unitImgs: new Map([['painted:walls@1,0', {}]]),
    opaqueBox: () => [0, 0, 16, 20],
    newStrip: () => strip,
    wallAlpha: (_key: string, x: number, y: number) => { reads++; return y >= 0 && x + 1024 >= 1290 && x + 1024 < 1294 ? 0 : 255; },
  }) as unknown as { stepStrips(): void; stripImgs: Map<number, { im: unknown; key: string }>; stripCovers: PaintedMount['stripCovers'] };
  return { mount, player, bush, reads: () => reads };
}
const covers = (m: Pick<PaintedMount, 'stripCovers'>, p: object) => { const out: Parameters<PaintedMount['stripCovers']>[1] = []; m.stripCovers(p, out); return out; };

afterEach(() => { delete (app as { painted?: unknown }).painted; });

describe('the walls before a lit body', () => {
  it('are the rectangles over it, each at its own place and with the wall\'s own gaps', () => {
    const { mount, player } = land();
    const key = [...(mount.stepStrips(), mount.stripImgs.keys())];
    expect(key).toEqual([0]);
    const [c, ...more] = covers(mount, player);
    expect(more).toEqual([]);
    expect(c!.key).toBe('w0');
    expect(c!.view).toMatchObject({ bx: 315, by: 15, bw: 10, bh: 8 });
    expect([...c!.alpha as Uint8Array].slice(28, 36)).toEqual([255, 255, 0, 0, 0, 0, 255, 255]);
  });
  it('are read once, however many frames ask', () => {
    const { mount, player, reads } = land();
    mount.stepStrips();
    const first = covers(mount, player)[0];
    const n = reads();
    expect(covers(mount, player)[0]).toBe(first);
    expect(reads()).toBe(n);
  });
  it('are none for a piece of the painting under the same showing strip', () => {
    const { mount, bush } = land();
    mount.stepStrips();
    expect(mount.stripImgs.size).toBe(1);
    expect(covers(mount, bush)).toEqual([]);
  });
});

describe('the scan of what stands near a body', () => {
  it('leaves a strip out, whose place is its unit\'s corner and whose box is the whole unit', () => {
    const near = { ...sprite('painted:walls'), depth: 40, active: true, alpha: 1, blendMode: 0, rotation: 0, displayHeight: 16 };
    const body = { ...near, depth: 2, displayHeight: 17 };
    const at = (strip: boolean): number => {
      const w = Object.assign(Object.create(WorldScene.prototype) as object, { children: { list: [body, near] }, signBoards: new SignBoards(), coverCounts: { scanned: 0 }, nearRecs: new WeakMap() }) as unknown as { scanNear(p: unknown, list: unknown[]): void };
      const list: unknown[] = [];
      (app as { painted?: unknown }).painted = { isStrip: (o: unknown) => strip && o === near };
      w.scanNear(body, list);
      return list.length;
    };
    expect([at(false), at(true)]).toEqual([1, 0]);
  });
});
