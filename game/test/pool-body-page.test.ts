/**
 * The page the night pool sends the card to light its bodies (pool-body-page.ts): every number read back from the page's bytes, low byte first as the card reads them, is the number
 * the processor's fill holds; a body that does not fit is not written; a table two bodies read is written once.
 */
import { describe, expect, it } from 'vitest';
import { bodyHigh, bodyMean } from '../src/light';
import { type BodyAsk, BodyPage, F, H, HEAD, L, LIGHT, MAX_BODIES, P1_H, P1_W, PAGE_H, PAGE_W, Shelf, littleEndian } from '../src/pool-body-page';
import { type CasterLight, type CasterView, type SheetMaps, casterLut, rasterCaster, readyLights } from '../src/pool-casters';

const ART = 4;

/** A made-up sheet: an ellipse of opaque pixels, a flat normal. */
function sheet(aw: number, ah: number): SheetMaps {
  const alpha = new Uint8Array(aw * ah);
  for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) alpha[y * aw + x] = ((x - aw / 2) / (aw / 2)) ** 2 + ((y - ah / 2) / (ah / 2)) ** 2 < 0.95 ? 255 : 0;
  const nw = aw >> 1;
  const nh = ah >> 1;
  const normal = new Uint8ClampedArray(nw * nh * 4);
  for (let k = 0; k < nw * nh; k++) normal.set([128, 128, 255, 255], k * 4);
  return { normal, nw, nh, alpha, aw, ah };
}

const fig = sheet(48, 64);
const view: CasterView = { bx: 94, by: 104, bw: 12, bh: 16, cutX: 0, cutY: 0, cutW: 48, cutH: 64, flipX: false, footY: 120 };
const near: CasterLight = { x: 100 * ART, y: 118 * ART, R: 160, held: false, high: 40 };
const lamp: CasterLight = { x: 118 * ART, y: 116 * ART, R: 220, held: false, high: 60 };
const far: CasterLight = { x: 2000 * ART, y: 2000 * ART, R: 120, held: false, high: 60 };

function ask(v: CasterView, lights: readonly CasterLight[], o: Partial<BodyAsk> = {}): BodyAsk {
  const r = rasterCaster(v, fig, ART, 0, 0);
  const ready = readyLights(r, lights);
  const luts = lights.map((_, k) => casterLut([1, 0.8 - 0.1 * k, 0.5], 300));
  return { v, maps: fig, r, ready, luts, base: [0.3, 0.35, 0.45], passes: 2, art: ART, landOx: 0, landOy: 0, covered: false, more: { rim: false, poolBase: [0.3, 0.35, 0.45] }, ...o };
}

const read = (p: BodyPage) => {
  const d = new DataView(p.bytes.buffer);
  return { i: (t: number) => d.getInt32(t * 4, true), f: (t: number) => d.getFloat32(t * 4, true) };
};

describe('the page of the bodies lit on the card', () => {
  it('runs on a machine whose bytes run low first', () => {
    expect(littleEndian).toBe(true);
  });

  it('holds a body\'s numbers bit for bit', () => {
    const p = new BodyPage();
    p.begin();
    const a = ask(view, [near, far, lamp], { more: { rim: true, poolBase: [0.2, 0.25, 0.3], twin: 1.3, built: false, glass: { tint: [1, 0.7, 0.35], burn: 0.8 } } });
    const at = p.add(a)!;
    const { i, f } = read(p);
    expect(at.index).toBe(0);
    expect(i(0)).toBe(at.at);
    expect(at.at).toBe(PAGE_W);
    const b = at.at;
    expect([i(b + H.x), i(b + H.y), i(b + H.w), i(b + H.h), i(b + H.foot)]).toEqual([a.r.x, a.r.y, a.r.w, a.r.h, a.r.foot]);
    expect([i(b + H.aw), i(b + H.ah), i(b + H.nw), i(b + H.nh)]).toEqual([48, 64, 24, 32]);
    expect(i(b + H.flags)).toBe(F.rim | F.glass);
    expect(f(b + H.base + 1)).toBe(Math.fround(0.35));
    expect(f(b + H.poolBase + 2)).toBe(Math.fround(0.3));
    expect(f(b + H.tint + 1)).toBe(Math.fround(0.7));
    expect(f(b + H.burn)).toBe(Math.fround(0.8));
    expect(f(b + H.high)).toBe(Math.fround(bodyHigh(false)));
    expect(f(b + H.mean)).toBe(Math.fround(bodyMean(1.3, false)));
    // the light out of reach is not written; each light names its place among all the lights
    expect(a.ready[1]!.out).toBe(true);
    expect(i(b + H.lights)).toBe(2);
    expect(i(b + H.allLights)).toBe(3);
    const la = i(b + H.lightsAt);
    expect(la).toBe(b + HEAD);
    expect([i(la + L.of), i(la + LIGHT + L.of)]).toEqual([0, 2]);
    const l2 = a.ready[2]!;
    const q = la + LIGHT;
    expect([f(q + L.x), f(q + L.y), f(q + L.gx), f(q + L.gy), f(q + L.gh), f(q + L.dc), f(q + L.mean)]).toEqual([l2.x, l2.y, l2.gx, l2.gy, l2.gh, l2.dc, l2.mean].map(Math.fround));
    expect(i(q + L.tableLen)).toBe(l2.table.length);
    // its level table and its colour table, where the light says
    const ta = i(q + L.tableAt);
    for (const k of [0, 7, l2.table.length - 1]) expect(f(ta + k)).toBe(l2.table[k]);
    const ca = i(q + L.lutAt);
    const lut = a.luts[2]!;
    for (const k of [0, 100, 299]) expect([...p.bytes.subarray((ca + k) * 4, (ca + k) * 4 + 4)]).toEqual([lut[k * 3], lut[k * 3 + 1], lut[k * 3 + 2], 255]);
    // the sheet's column under the middle tap of a texel inside the body, and off it before the body's left edge
    const tables = i(b + H.tablesAt);
    const col = (t: number, x: number) => i(tables + t * a.r.w + x);
    const row = (t: number, y: number) => i(tables + 3 * a.r.w + t * a.r.h + y);
    const mid = Math.floor(a.r.w / 2);
    expect(col(1, mid)).toBe(Math.floor(((a.r.x + mid + 0.5) / ART - view.bx) / view.bw * 48));
    expect(row(1, 3)).toBe(Math.floor(((a.r.y + 3 + 0.5) / ART - view.by) / view.bh * 64));
    const offLeft = (a.r.x + 0.15) / ART < view.bx;
    if (offLeft) expect(col(0, 0)).toBe(-1);
    expect([i(b + H.maskAt), i(b + H.keepAt), i(b + H.partsAt), i(b + H.parts)]).toEqual([-1, -1, -1, 1]);
    expect(p.rows()).toBeGreaterThan(1);
    expect(p.rows()).toBeLessThan(8);
  });

  it('a flipped body reads its sheet from the other side', () => {
    const p = new BodyPage();
    p.begin();
    const a = ask({ ...view, flipX: true }, [near]);
    const at = p.add(a)!;
    const { i } = read(p);
    expect(i(at.at + H.flags) & F.flip).toBe(F.flip);
    const tables = i(at.at + H.tablesAt);
    const mid = Math.floor(a.r.w / 2);
    expect(i(tables + a.r.w + mid)).toBe(Math.floor((1 - ((a.r.x + mid + 0.5) / ART - view.bx) / view.bw) * 48));
  });

  it('sends the outline only when a cover took a texel, and her shade\'s share as it is', () => {
    const p = new BodyPage();
    p.begin();
    const a = ask(view, [near, lamp]);
    const n = a.r.w * a.r.h;
    for (let k = 0; k < n; k++) if (k % a.r.w > a.r.w / 2) a.r.mask[k] = 0;
    const keep = new Float32Array(n * 2).fill(1);
    keep[5] = 0.625;
    const at = p.add({ ...a, covered: true, more: { ...a.more, keep } })!;
    const { i, f } = read(p);
    expect(i(at.at + H.flags)).toBe(F.keep | F.mask);
    const m = i(at.at + H.maskAt);
    expect([...p.bytes.subarray(m * 4, m * 4 + n)]).toEqual([...a.r.mask.subarray(0, n)]);
    const k = i(at.at + H.keepAt);
    expect(k).toBe(m + Math.ceil(n / 4));
    expect(f(k + 5)).toBe(0.625);
    expect(f(k + 6)).toBe(1);
  });

  it('writes a table two bodies read once, and each body its own cells', () => {
    const p = new BodyPage();
    p.begin();
    const a = ask(view, [near, lamp]);
    const b = ask({ ...view, bx: 110 }, [near, lamp]);
    // the lights' tables come from one cache by radius, the colour tables from the pool's own list
    const one = p.add(a)!;
    const two = p.add({ ...b, luts: a.luts })!;
    const { i } = read(p);
    expect(two.index).toBe(1);
    expect(i(1)).toBe(two.at);
    const la = i(one.at + H.lightsAt);
    const lb = i(two.at + H.lightsAt);
    expect(i(lb + L.tableAt)).toBe(i(la + L.tableAt));
    expect(i(lb + L.lutAt)).toBe(i(la + L.lutAt));
    expect(one.p1).toEqual([0, 0]);
    expect(two.p1).toEqual([a.r.w, 0]);
    expect(two.s1).toEqual([2, 0]);
    // a new drawing starts the page again
    p.begin();
    expect(p.count).toBe(0);
    expect(p.rows()).toBe(1);
    expect(p.add(a)!.at).toBe(PAGE_W);
  });

  it('writes nothing of a body that does not fit', () => {
    const p = new BodyPage();
    p.begin();
    const a = ask(view, [near]);
    // more lights in reach than the card reads
    const big = { ...a, ready: Array.from({ length: 33 }, () => a.ready[0]!), luts: Array.from({ length: 33 }, () => a.luts[0]!) };
    expect(p.add(big)).toBeUndefined();
    expect(p.count).toBe(0);
    let fit = 0;
    while (p.add(a) && fit < 10_000) fit++;
    // the count of bodies or the first target's cells end it, whichever comes first; the page itself has room for all of them
    expect(fit).toBe(Math.min(MAX_BODIES, Math.floor(P1_W / a.r.w) * Math.floor(P1_H / a.r.h)));
    expect(p.count).toBe(fit);
    expect(p.rows()).toBeLessThanOrEqual(PAGE_H);
  });
});

describe('the cells of a shared target', () => {
  it('are laid in rows and never over each other', () => {
    const s = new Shelf(100, 50);
    expect(s.take(60, 20)).toEqual([0, 0]);
    expect(s.take(40, 30)).toEqual([60, 0]);
    expect(s.take(10, 10)).toEqual([0, 30]);
    expect(s.take(10, 30)).toBeUndefined();
    expect(s.take(90, 20)).toEqual([10, 30]);
    expect(s.take(101, 1)).toBeUndefined();
    const m = s.mark();
    expect(s.take(1, 21)).toBeUndefined();
    s.back(m);
    s.reset();
    expect(s.take(100, 50)).toEqual([0, 0]);
  });
});
