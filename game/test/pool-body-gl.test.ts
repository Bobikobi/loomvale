/**
 * The bodies' card (pool-body-gl.ts) without a card: the run of a drawing asked of a device that only writes down what it is asked. A drawing sends the page once and draws two
 * rectangles a body and two more; a sheet's pictures are sent once; the grade's numbers go only when the evening's row is another one; a body that does not fit is refused before
 * anything of it is kept. The shader itself is played against the processor's fill in a browser (game/e2e/gpu-parity.ts).
 */
import { describe, expect, it } from 'vitest';
import type { GradeRow, GradeTop } from '../src/grade-shader';
import { type BodyDevice, BodyGl, FIRST, SHARED, SUM, TEXEL, bodyPrograms, colourBytes, gradeNumbers, sheetBytes } from '../src/pool-body-gl';
import { type BodyAsk, H, PAGE_W } from '../src/pool-body-page';
import { type CasterLight, type CasterView, type SheetMaps, casterLut, rasterCaster, readyLights } from '../src/pool-casters';

const ART = 4;

function sheet(aw: number, ah: number, more: Partial<SheetMaps> = {}): SheetMaps {
  const alpha = new Uint8Array(aw * ah).fill(255);
  const nw = aw >> 1;
  const nh = ah >> 1;
  const normal = new Uint8ClampedArray(nw * nh * 4).fill(128);
  return { normal, nw, nh, alpha, aw, ah, ...more };
}

const view: CasterView = { bx: 94, by: 104, bw: 12, bh: 16, cutX: 0, cutY: 0, cutW: 48, cutH: 64, flipX: false, footY: 120 };
const near: CasterLight = { x: 100 * ART, y: 118 * ART, R: 160, held: false, high: 40 };

function ask(maps: SheetMaps, v: CasterView = view): BodyAsk {
  const r = rasterCaster(v, maps, ART, 0, 0);
  const ready = readyLights(r, [near]);
  return { v, maps, r, ready, luts: [casterLut([1, 0.8, 0.5], 300)], base: [0.3, 0.35, 0.45], passes: 2, art: ART, landOx: 0, landOy: 0, covered: false, more: { rim: false, poolBase: [0.3, 0.35, 0.45] } };
}

type Call = { what: string; program?: number; target?: string; pictures?: string[]; n?: number; clear?: boolean; u?: Record<string, unknown>; w?: number; h?: number; t?: string };

/** A device that keeps a list of what it was asked. */
function paper(widest = 4096): { d: BodyDevice<string, string>; calls: Call[] } {
  const calls: Call[] = [];
  let made = 0;
  const d: BodyDevice<string, string> = {
    ready: () => true,
    epoch: () => 1,
    widest: () => widest,
    picture: (w, h) => {
      const t = `picture${made++}`;
      calls.push({ what: 'picture', t, w, h });
      return t;
    },
    send: (t, _x, _y, w, h, bytes) => {
      if (bytes.length !== w * h * 4) throw new Error(`${bytes.length} bytes for ${w} x ${h}`);
      calls.push({ what: 'send', t, w, h });
    },
    drop: (t) => calls.push({ what: 'drop', t }),
    read: (target) => `read:${target}`,
    set: (program, u) => calls.push({ what: 'set', program, u: { ...u } }),
    draw: (program, target, pictures, u, n, clear) => calls.push({ what: 'draw', program, target, pictures: [...pictures], n, clear, u: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v])) }),
    destroy: () => calls.push({ what: 'destroy' }),
  };
  return { d, calls };
}

const shared = { p1: 'p1', s1: 's1', s2: 's2' };
const row = (k: number): GradeRow => ({ k, mat: [1, 0, 0, 0, 1, 0, 0, 0, 1], gamma: 1, contrast: 0, sat: 1, shadow: [0, 0, 0], light: [0, 0, 0], pool: 0.1, hue: [0, 0, 0], chroma: [1, 1, 1], water: [0, 0, 1, 0, 0] }) as unknown as GradeRow;
const top = Object.assign(() => 0.5, { below: () => 0.7 }) as unknown as GradeTop;

describe("the bodies' card, a drawing's run", () => {
  it('sends the page once and draws two rectangles a body and two more', () => {
    const { d, calls } = paper();
    const card = new BodyGl(d, shared);
    const fig = sheet(48, 64);
    const a = ask(fig);
    const b = ask(fig, { ...view, bx: 110 });
    expect(card.add(a, 'ta', a.r.w + 8, a.r.h + 8)).toBe(true);
    expect(card.add(b, 'tb', b.r.w + 8, b.r.h + 8)).toBe(true);
    expect(card.waiting).toBe(2);
    card.flush(undefined);
    expect(card.waiting).toBe(0);
    const sends = calls.filter((c) => c.what === 'send');
    // the page's used rows, then the one sheet's outline and normals (it has no colours)
    expect(sends.map((c) => [c.w, c.h])).toEqual([[PAGE_W, sends[0]!.h], [48, 64], [24, 32]]);
    expect(sends[0]!.h).toBeLessThan(8);
    const draws = calls.filter((c) => c.what === 'draw');
    expect(draws.map((c) => [c.program, c.target, c.n, c.clear])).toEqual([
      [FIRST, 'p1', 1, false],
      [FIRST, 'p1', 1, false],
      [SUM, 's1', 2, false],
      [SUM, 's2', 2, false],
      [TEXEL, 'ta', 1, true],
      [TEXEL, 'tb', 1, true],
    ]);
    expect(card.sent.draws).toBe(6);
    // the sums read the first target, then the row sums; the last pass reads the sums and is told its target's size
    expect(draws[2]!.pictures![1]).toBe('read:p1');
    expect(draws[3]!.pictures![1]).toBe('read:s1');
    expect(draws[4]!.pictures![4]).toBe('read:s2');
    expect(draws[0]!.u!.uBody).toEqual([PAGE_W, ...SHARED.p1, 0]);
    expect(draws[2]!.u!.uSum).toEqual([0, ...SHARED.s1, 0]);
    expect(draws[3]!.u!.uSum).toEqual([1, ...SHARED.s2, 0]);
    expect(draws[5]!.u!.uBody).toEqual([(draws[1]!.u!.uBody as number[])[0], b.r.w + 8, b.r.h + 8, 0]);
    // a sheet with no colours lends its own picture to the colours' place, so every unit holds a picture
    expect(draws[4]!.pictures![3]).toBe(draws[4]!.pictures![1]);
  });

  it('sends a sheet once, and again when its marks or colours came later', () => {
    const { d, calls } = paper();
    const card = new BodyGl(d, shared);
    const fig = sheet(48, 64);
    const sheetSends = () => calls.filter((c) => c.what === 'send' && c.w !== PAGE_W).length;
    for (let k = 0; k < 2; k++) {
      card.add(ask(fig), 'ta', 60, 80);
      card.flush(undefined);
    }
    expect(sheetSends()).toBe(2);
    const pictures = calls.filter((c) => c.what === 'picture').length;
    fig.colours = { idx: new Uint8Array(48 * 64), pal: new Uint8Array([10, 20, 30]) } as SheetMaps['colours'];
    card.add(ask(fig), 'ta', 60, 80);
    card.flush(undefined);
    expect(sheetSends()).toBe(5);
    // its outline and normals keep their pictures; only the colours' is new
    expect(calls.filter((c) => c.what === 'picture').length).toBe(pictures + 1);
  });

  it('sends the grade only when the evening\'s row is another one', () => {
    const { d, calls } = paper();
    const card = new BodyGl(d, shared);
    const fig = sheet(48, 64);
    const night = row(1);
    const sets = () => calls.filter((c) => c.what === 'set');
    for (const g of [undefined, undefined, { row: night, top }, { row: night, top }, { row: row(1), top }, undefined]) {
      card.add(ask(fig), 'ta', 60, 80);
      card.flush(g);
    }
    expect(sets().map((c) => [c.program, c.u!.uGOn])).toEqual([[TEXEL, 0], [TEXEL, 1], [TEXEL, 1], [TEXEL, 0]]);
    expect(sets()[1]!.u!.uGCalm).toBe(0.7);
    expect(gradeNumbers({ row: night, top }).uGUp).toBe(1.1);
  });

  it('refuses a body whose sheet or target the card cannot hold, and one that does not fit its target', () => {
    const { d } = paper(32);
    const card = new BodyGl(d, shared);
    const a = ask(sheet(48, 64));
    expect(card.add(a, 'ta', 20, 20)).toBe(false);
    const roomy = new BodyGl(paper().d, shared);
    expect(roomy.add(a, 'ta', a.r.w - 1, a.r.h)).toBe(false);
    expect(roomy.add(a, 'ta', a.r.w, a.r.h)).toBe(true);
    expect(card.waiting).toBe(0);
  });

  it('forgets everything on a context made again, and a drawing never drawn', () => {
    let epoch = 1;
    const { d, calls } = paper();
    const card = new BodyGl({ ...d, epoch: () => epoch }, shared);
    const fig = sheet(48, 64);
    card.add(ask(fig), 'ta', 60, 80);
    card.flush(undefined);
    expect(card.renewed()).toBe(false);
    card.add(ask(fig), 'ta', 60, 80);
    card.begin();
    expect(card.waiting).toBe(0);
    epoch = 2;
    expect(card.renewed()).toBe(true);
    expect(calls.filter((c) => c.what === 'drop').length).toBe(3);
    expect(card.renewed()).toBe(false);
  });
});

describe('what a sheet sends the card', () => {
  it('packs the outline, the marks, the part and the ground row', () => {
    const maps = sheet(2, 2, { glow: new Uint8Array([0, 1, 0, 0]), glass: new Uint8Array([0, 0, 2, 1]) });
    maps.alpha[3] = 7;
    expect([...sheetBytes(maps)]).toEqual([255, 0, 0, 0, 255, 4, 0, 0, 255, 2, 0, 0, 7, 1, 0, 0]);
    maps.rows = { d: new Int16Array([0, -3, 300, 1]), body: new Uint8Array([0, 1, 2, 15]) } as unknown as SheetMaps['rows'];
    expect([...sheetBytes(maps)]).toEqual([255, 0, 0, 0, 255, 4 | 8, 0xfd, 0xff, 255, 2 | 16, 300 & 255, 300 >> 8, 7, 1 | 120, 1, 0]);
    maps.colours = { idx: new Uint8Array([1, 0, 0, 1]), pal: new Uint8Array([1, 2, 3, 40, 50, 60]) } as SheetMaps['colours'];
    expect([...colourBytes(maps)]).toEqual([40, 50, 60, 255, 1, 2, 3, 255, 1, 2, 3, 255, 40, 50, 60, 255]);
  });

  it('writes the page\'s places into the programs', () => {
    const texts = bodyPrograms(2, 2);
    expect(texts.map((t) => t.units.length)).toEqual([3, 2, 5]);
    for (const t of texts) {
      expect(t.vs.startsWith('#version 300 es')).toBe(true);
      expect(t.fs.startsWith('#version 300 es')).toBe(true);
      expect(t.vs + t.fs).not.toMatch(/undefined|NaN|\[object/);
    }
    expect(texts[FIRST]!.vs).toContain(`intAt(at + ${H.p1x})`);
    expect(texts[TEXEL]!.fs).toContain('gtop(');
    expect(texts[FIRST]!.fs).not.toContain('gtop(');
    expect(texts[SUM]!.fs).toContain('floatBitsToUint');
  });
});
