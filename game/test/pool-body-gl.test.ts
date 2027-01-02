/**
 * The bodies' card (pool-body-gl.ts) without a card: the run of a drawing asked of a device that only writes down what it is asked. A drawing sends the page once and draws two
 * rectangles a body and two more; the programs and the page are made one a call ahead of it; a sheet's pictures are sent once, as many as a drawing has room for and one sheet at a time,
 * none over the limit, and the sheet unused for longest is deleted when the card holds its fill; the grade's numbers go only when the evening's row is another one; a body that does not fit is refused before
 * anything of it is kept. The shader itself is played against the processor's fill in a browser (game/e2e/gpu-parity.ts).
 */
import { describe, expect, it } from 'vitest';
import type { GradeRow, GradeTop } from '../src/grade-shader';
import { type BodyDevice, BodyGl, FIRST, SHARED, SHEET_LIMITS, SUM, TEXEL, WARM_STEPS, bodyPrograms, colourBytes, gradeNumbers, sheetBytes, sheetCost } from '../src/pool-body-gl';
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
    make: (program) => calls.push({ what: 'make', program }),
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

/** A card with everything made ahead, as the pool has it by the first lit body. */
function warmCard(d: BodyDevice<string, string>, limits?: { sheet: number; held: number; drawing: number }): BodyGl<string, string> {
  const card = new BodyGl(d, shared, limits);
  while (card.warm());
  return card;
}

/** A card whose drawings have room for one picture of a sheet: every picture goes alone, as the large ones do. */
const ONE = { ...SHEET_LIMITS, drawing: 1 };

/** Brings a sheet whole onto the card, over as many drawings as it takes, as the drawings before a body's first one on the card do. */
function bring(card: BodyGl<string, string>, maps: SheetMaps): void {
  for (let k = 0; k < 4 && !card.holds(maps); k++) card.begin();
}

describe("the bodies' card, a drawing's run", () => {
  it('makes one thing a call ahead of the first drawing, and asks nothing before all is made', () => {
    const { d, calls } = paper();
    const card = new BodyGl(d, shared);
    const a = ask(sheet(48, 64));
    const made: (string | undefined)[] = [];
    for (let k = 0; k < WARM_STEPS.length; k++) {
      expect(card.add(a, 'ta', 60, 80)).toBe(false);
      expect(card.holds(a.maps)).toBe(false);
      made.push(card.warm());
      expect(calls.length).toBe(k + 1);
    }
    expect(made).toEqual([...WARM_STEPS]);
    expect(card.warm()).toBe(undefined);
    expect(calls.map((c) => [c.what, c.program ?? c.w])).toEqual([['make', FIRST], ['make', SUM], ['make', TEXEL], ['picture', PAGE_W]]);
    bring(card, a.maps);
    expect(card.add(a, 'ta', 60, 80)).toBe(true);
  });

  it('sends the page once and draws two rectangles a body and two more', () => {
    const { d, calls } = paper();
    const card = warmCard(d);
    const fig = sheet(48, 64);
    const a = ask(fig);
    const b = ask(fig, { ...view, bx: 110 });
    bring(card, fig);
    expect(card.add(a, 'ta', a.r.w + 8, a.r.h + 8)).toBe(true);
    expect(card.add(b, 'tb', b.r.w + 8, b.r.h + 8)).toBe(true);
    expect(card.waiting).toBe(2);
    card.flush(undefined);
    expect(card.waiting).toBe(0);
    const sends = calls.filter((c) => c.what === 'send');
    // the one sheet's outline and normals at the ask (it has no colours), then the page's used rows at the run
    expect(sends.map((c) => [c.w, c.h])).toEqual([[48, 64], [24, 32], [PAGE_W, sends[2]!.h]]);
    expect(sends[2]!.h).toBeLessThan(8);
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
    const card = warmCard(d, ONE);
    const fig = sheet(48, 64);
    const sheetSends = () => calls.filter((c) => c.what === 'send' && c.w !== PAGE_W).length;
    const lit: boolean[] = [];
    const draw = (): void => {
      card.begin();
      lit.push(card.add(ask(fig), 'ta', 60, 80));
      card.flush(undefined);
    };
    for (let k = 0; k < 3; k++) draw();
    // its marks in the drawing that first asks, its normals in the next: the body is the card's from then on
    expect(lit).toEqual([false, true, true]);
    expect(sheetSends()).toBe(2);
    expect(card.sent).toMatchObject({ sheets: 1, held: sheetCost(fig), waitMost: 1 });
    fig.colours = { idx: new Uint8Array(48 * 64), pal: new Uint8Array([10, 20, 30]) } as SheetMaps['colours'];
    for (let k = 0; k < 3; k++) draw();
    expect(lit.slice(3)).toEqual([false, false, true]);
    expect(sheetSends()).toBe(5);
    // the pictures it was sent in before are deleted, so the card holds the sheet once
    expect(calls.filter((c) => c.what === 'drop').length).toBe(2);
    expect(card.sent).toMatchObject({ sheets: 2, held: sheetCost(fig), sheetBytes: sheetCost(fig) + sheetCost({ ...fig, colours: undefined }), sendMost: 48 * 64 * 4, waitMost: 2 });
    // the longest a drawing took over its pictures, packed and sent, is kept as a measure
    expect(card.sent.sendMs).toBeGreaterThanOrEqual(0);
  });

  it('sends a small sheet whole in the drawing that first asks with it: its body is the card\'s at once', () => {
    const { d, calls } = paper();
    const card = warmCard(d);
    const one = ask(sheet(48, 64));
    const two = ask(sheet(48, 64, { colours: { idx: new Uint8Array(48 * 64), pal: new Uint8Array([10, 20, 30]) } as SheetMaps['colours'] }));
    card.begin();
    expect(card.add(one, 'ta', 60, 80)).toBe(true);
    expect(card.add(two, 'tb', 60, 80)).toBe(true);
    expect(calls.filter((c) => c.what === 'send').map((c) => [c.w, c.h])).toEqual([[48, 64], [24, 32], [48, 64], [24, 32], [48, 64]]);
    expect(card.refused.waits).toBe(0);
    expect(card.sent).toMatchObject({ sheets: 2, waitMost: 0, sendMost: sheetCost(one.maps) + sheetCost(two.maps), held: sheetCost(one.maps) + sheetCost(two.maps) });
  });

  it('sends pictures together while the drawing has room: one that would pass it waits for the next drawing', () => {
    const { d, calls } = paper();
    const marks = 48 * 64 * 4;
    const normals = 24 * 32 * 4;
    const card = warmCard(d, { ...SHEET_LIMITS, drawing: marks + normals });
    const one = ask(sheet(48, 64, { colours: { idx: new Uint8Array(48 * 64), pal: new Uint8Array([10, 20, 30]) } as SheetMaps['colours'] }));
    const two = ask(sheet(48, 64));
    const sheetSends = () => calls.filter((c) => c.what === 'send' && c.w !== PAGE_W).length;
    card.begin();
    // its marks and its normals fill the drawing's room; its colours would pass it
    expect(card.add(one, 'ta', 60, 80)).toBe(false);
    expect(sheetSends()).toBe(2);
    expect(card.add(two, 'tb', 60, 80)).toBe(false);
    card.begin();
    // the colours at the drawing's start; the second sheet's marks would pass the room beside them
    expect(sheetSends()).toBe(3);
    expect(card.add(one, 'ta', 60, 80)).toBe(true);
    expect(card.add(two, 'tb', 60, 80)).toBe(false);
    expect(sheetSends()).toBe(3);
    card.begin();
    expect(card.add(two, 'tb', 60, 80)).toBe(true);
    expect(sheetSends()).toBe(5);
    expect(card.sent).toMatchObject({ sheets: 2, sendMost: marks + normals, waitMost: 2 });
  });

  it('gives a second drawing of one frame only the room the first one left', () => {
    const { d, calls } = paper();
    const card = warmCard(d, ONE);
    const fig = sheet(48, 64);
    card.begin();
    expect(card.holds(fig)).toBe(false);
    card.begin(true);
    expect(card.holds(fig)).toBe(false);
    expect(calls.filter((c) => c.what === 'send').length).toBe(1);
    card.begin();
    expect(card.holds(fig)).toBe(true);
  });

  it('sends a picture with no room beside it alone, and one sheet at a time: the body of a second sheet waits its turn', () => {
    const { d, calls } = paper();
    const card = warmCard(d, ONE);
    const one = ask(sheet(48, 64));
    const two = ask(sheet(48, 64));
    const sheetSends = () => calls.filter((c) => c.what === 'send' && c.w !== PAGE_W).map((c) => c.w);
    card.begin();
    expect(card.holds(one.maps)).toBe(false);
    expect(sheetSends()).toEqual([48]);
    expect(card.holds(two.maps)).toBe(false);
    expect(card.add(one, 'ta', 60, 80)).toBe(false);
    expect(card.waiting).toBe(0);
    card.flush(undefined);
    // the run opens nothing: only the next drawing carries the next picture
    expect(sheetSends()).toEqual([48]);
    card.begin();
    expect(sheetSends()).toEqual([48, 24]);
    expect(card.add(one, 'ta', 60, 80)).toBe(true);
    // this drawing has sent its picture
    expect(card.add(two, 'tb', 60, 80)).toBe(false);
    expect(sheetSends()).toEqual([48, 24]);
    card.begin();
    expect(card.add(two, 'tb', 60, 80)).toBe(false);
    card.begin();
    expect(card.add(two, 'tb', 60, 80)).toBe(true);
    expect(card.add(one, 'ta', 60, 80)).toBe(true);
    expect(sheetSends()).toEqual([48, 24, 48, 24]);
    expect(card.refused.waits).toBe(5);
    // the second sheet's body was the processor's for three drawings
    expect(card.sent.waitMost).toBe(3);
  });

  it('brings a sheet under way to the card whether or not its body asks again', () => {
    const { d, calls } = paper();
    const card = warmCard(d, ONE);
    const fig = sheet(48, 64, { colours: { idx: new Uint8Array(48 * 64), pal: new Uint8Array([10, 20, 30]) } as SheetMaps['colours'] });
    card.begin();
    expect(card.holds(fig)).toBe(false);
    // its bytes count as held from its first picture
    expect(card.sent).toMatchObject({ held: sheetCost(fig), sheets: 0 });
    card.begin();
    card.begin();
    expect(calls.filter((c) => c.what === 'send').map((c) => [c.w, c.h])).toEqual([[48, 64], [24, 32], [48, 64]]);
    expect(card.sent).toMatchObject({ held: sheetCost(fig), sheets: 1 });
    card.begin();
    expect(calls.filter((c) => c.what === 'send').length).toBe(3);
    expect(card.add(ask(fig), 'ta', 60, 80)).toBe(true);
  });

  it('starts a sheet again when it changed halfway, and when the context was made again halfway', () => {
    let epoch = 1;
    const { d, calls } = paper();
    const card = warmCard({ ...d, epoch: () => epoch }, ONE);
    const fig = sheet(48, 64, { colours: { idx: new Uint8Array(48 * 64), pal: new Uint8Array([10, 20, 30]) } as SheetMaps['colours'] });
    const drops = () => calls.filter((c) => c.what === 'drop').length;
    const sheetSends = () => calls.filter((c) => c.what === 'send' && c.w !== PAGE_W).length;
    card.begin();
    expect(card.holds(fig)).toBe(false);
    card.begin();
    expect(sheetSends()).toBe(2);
    fig.glow = new Uint8Array(48 * 64);
    // the two pictures it had are deleted, and this drawing has sent its picture: it starts in the next
    expect(card.holds(fig)).toBe(false);
    expect(drops()).toBe(2);
    expect(card.sent.held).toBe(0);
    expect(sheetSends()).toBe(2);
    card.begin();
    expect(sheetSends()).toBe(2);
    expect(card.holds(fig)).toBe(false);
    expect(sheetSends()).toBe(3);
    expect(card.sent.held).toBe(sheetCost(fig));
    card.begin();
    epoch = 2;
    expect(card.renewed()).toBe(true);
    // its two pictures and the page's
    expect(drops()).toBe(5);
    expect(card.sent).toMatchObject({ held: 0, sheets: 0 });
    while (card.warm());
    bring(card, fig);
    expect(card.sent).toMatchObject({ held: sheetCost(fig), sheets: 1 });
    expect(sheetSends()).toBe(7);
  });

  it('never sends a sheet over the limit', () => {
    const fig = sheet(48, 64);
    const card = warmCard(paper().d, { ...SHEET_LIMITS, sheet: sheetCost(fig) - 1 });
    for (let k = 0; k < 3; k++) {
      card.begin();
      expect(card.add(ask(fig), 'ta', 60, 80)).toBe(false);
    }
    expect(card.refused).toEqual({ page: 0, size: 0, waits: 0, large: 3, full: 0 });
    expect(card.sent.sheets).toBe(0);
  });

  it('holds sheets up to its limit: the one no body asked with for longest is deleted first, never one of this drawing', () => {
    const { d, calls } = paper();
    const figs = [sheet(48, 64), sheet(48, 64), sheet(48, 64)];
    const cost = sheetCost(figs[0]!);
    const card = warmCard(d, { sheet: cost, held: 2 * cost, drawing: 1 });
    const drops = () => calls.filter((c) => c.what === 'drop').length;
    /** a drawing in which these bodies ask, in this order */
    const draw = (...ks: number[]): boolean[] => {
      card.begin();
      return ks.map((k) => card.add(ask(figs[k]!), `t${k}`, 60, 80));
    };
    expect(draw(0)).toEqual([false]);
    expect(draw(0)).toEqual([true]);
    expect(draw(1)).toEqual([false]);
    expect(draw(1)).toEqual([true]);
    expect(card.sent).toMatchObject({ held: 2 * cost, dropped: 0, sheets: 2 });
    // the first is asked with again, so the second is the one not used for longest: it goes for the third
    expect(draw(0, 2)).toEqual([true, false]);
    expect(drops()).toBe(2);
    expect(card.sent).toMatchObject({ held: 2 * cost, dropped: 1, sheets: 2 });
    expect(draw()).toEqual([]);
    expect(card.sent.sheets).toBe(3);
    // both it holds light a body of this drawing: the second stays with the processor for now
    expect(draw(0, 2, 1)).toEqual([true, true, false]);
    expect(card.refused.full).toBe(1);
    expect(drops()).toBe(2);
    expect(draw(1)).toEqual([false]);
    expect(drops()).toBe(4);
    expect(draw(1)).toEqual([true]);
    expect(card.sent).toMatchObject({ held: 2 * cost, dropped: 2, sheets: 4 });
  });

  it('sends the grade only when the evening\'s row is another one', () => {
    const { d, calls } = paper();
    const card = warmCard(d);
    const fig = sheet(48, 64);
    const night = row(1);
    const sets = () => calls.filter((c) => c.what === 'set');
    bring(card, fig);
    for (const g of [undefined, undefined, { row: night, top }, { row: night, top }, { row: row(1), top }, undefined]) {
      card.add(ask(fig), 'ta', 60, 80);
      card.flush(g);
    }
    expect(sets().map((c) => [c.program, c.u!.uGOn])).toEqual([[TEXEL, 0], [TEXEL, 1], [TEXEL, 1], [TEXEL, 0]]);
    expect(sets()[1]!.u!.uGCalm).toBe(0.7);
    expect(gradeNumbers({ row: night, top }).uGUp).toBe(1.1);
  });

  it('refuses a body whose sheet or target the card cannot hold, and one that does not fit its target', () => {
    const card = warmCard(paper(32).d);
    const a = ask(sheet(48, 64));
    expect(card.add(a, 'ta', 20, 20)).toBe(false);
    expect(card.add(a, 'ta', 60, 80)).toBe(false);
    expect(card.refused.size).toBe(2);
    const roomy = warmCard(paper().d);
    expect(roomy.add(a, 'ta', a.r.w - 1, a.r.h)).toBe(false);
    expect(roomy.add(a, 'ta', a.r.w, a.r.h)).toBe(true);
    expect(roomy.refused).toEqual({ page: 0, size: 1, waits: 0, large: 0, full: 0 });
    expect(card.waiting).toBe(0);
  });

  it('forgets everything on a context made again, and a drawing never drawn', () => {
    let epoch = 1;
    const { d, calls } = paper();
    const card = warmCard({ ...d, epoch: () => epoch });
    const fig = sheet(48, 64);
    bring(card, fig);
    card.add(ask(fig), 'ta', 60, 80);
    card.flush(undefined);
    expect(card.renewed()).toBe(false);
    card.add(ask(fig), 'ta', 60, 80);
    card.begin();
    expect(card.waiting).toBe(0);
    epoch = 2;
    expect(card.renewed()).toBe(true);
    // the sheet's two pictures and the page's
    expect(calls.filter((c) => c.what === 'drop').length).toBe(3);
    expect(card.sent.held).toBe(0);
    expect(card.renewed()).toBe(false);
    // everything is made again before a body is asked
    expect(card.add(ask(fig), 'ta', 60, 80)).toBe(false);
    expect(card.warm()).toBe('first');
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
