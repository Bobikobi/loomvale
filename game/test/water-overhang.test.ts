import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distanceTo, fieldPixels, rampPixels, waterFieldOf } from '../src/waterfield';
import { layReopened, reopenedIn, type Overhangs } from '../src/water-overhang';
import { openUnder, reopenedOf } from '../src/water-overhang-bake';
import { STILL, STILL_FS } from '../src/waterstill';

const read = (p: string): unknown => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')) as unknown;
/** the valley's own field, from the outline of its water (the fixture of water-rects.test.ts, held to the shipped file there) */
const fix = read('./fixtures/valley-still-water-alpha.json') as { w: number; h: number; rows: number[][] };
const { w, h } = fix;
const wet = new Uint8Array(w * h);
fix.rows.forEach((runs, y) => {
  let x = 0;
  runs.forEach((n, i) => {
    if (i % 2 === 1) wet.fill(1, y * w + x, y * w + x + n);
    x += n;
  });
});
const ART = 4;
const land = read('../painted/valley-v1.overhangs.json') as Overhangs;
const hangs = land.hangs;
const all = hangs.map((o) => o.pts);
/** as the game reads them: a canvas keeps no colour where the alpha is 0 */
const canvas = (p: Uint8ClampedArray): Uint8ClampedArray => p.map((v, i) => (p[i - (i % 4) + 3] ? v : 0));
const baked = (): { field: Uint8ClampedArray; ramp: Uint8ClampedArray } => {
  const f = waterFieldOf(wet, w, h, 1, []);
  return { field: canvas(fieldPixels(f)), ramp: canvas(rampPixels(f)) };
};
/** water texels of a box (scene px) whose shore is within the foam's widest reach */
const foamy = (field: Uint8ClampedArray, [x0, y0, x1, y1]: readonly [number, number, number, number]): number => {
  let n = 0;
  for (let y = y0 / ART; y < y1 / ART; y++) for (let x = x0 / ART; x < x1 / ART; x++) if (field[(y * w + x) * 4 + 3] && field[(y * w + x) * 4]! / 4 < STILL.foam.hi + 1) n++;
  return n;
};
/** under the crown of the arch, and along the north parapet, clear of the banks and the feet */
const CROWN = [444, 400, 516, 420] as const;
const NORTH = [444, 300, 516, 324] as const;

describe('the water goes on under what hangs over it', () => {
  it('has no shore along the arch and the parapet, where the baked field has one', () => {
    const { field, ramp } = baked();
    expect(foamy(field, CROWN)).toBeGreaterThan(20);
    expect(foamy(field, NORTH)).toBeGreaterThan(20);
    for (const o of hangs) openUnder(field, ramp, w, h, o.pts, all, ART);
    expect(foamy(field, CROWN)).toBe(0);
    expect(foamy(field, NORTH)).toBe(0);
  });

  it('names the two of the valley, the bridge and the broken jetty, and each frees some water', () => {
    expect(hangs.map((o) => o.id)).toEqual(['bridge', 'broken-jetty']);
    const { field, ramp } = baked();
    for (const o of hangs) expect(openUnder(field, ramp, w, h, o.pts, all, ART), o.id).toBeGreaterThan(20);
  });

  it('gives the distance the whole land gives with the overhangs left out of the shore, and touches nothing else', () => {
    const was = baked();
    const now = baked();
    for (const o of hangs) openUnder(now.field, now.ramp, w, h, o.pts, all, ART);
    const whole = fieldPixels(waterFieldOf(wet, w, h, 1, []));
    const shore = new Uint8Array(w * h);
    const thing = new Uint8Array(w * h);
    const inside = (pts: readonly (readonly [number, number])[], x: number, y: number): boolean => pts.reduce((odd, [ax, ay], i) => {
      const [bx, by] = pts[(i + 1) % pts.length]!;
      return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
    }, false);
    for (let i = 0; i < shore.length; i++) {
      if (wet[i] || hangs.some((o) => inside(o.pts, ((i % w) + 0.5) * ART, (Math.floor(i / w) + 0.5) * ART))) continue;
      if (whole[i * 4] === 0) shore[i] = 1;
      else thing[i] = 1;
    }
    const dt = distanceTo(thing, w, h);
    const d = distanceTo(shore, w, h);
    /** the texels that differ: x, y, was, now, the whole land's */
    const off: number[][] = [];
    let thingOff = 0;
    let other = 0;
    let shallower = 0;
    let far = 0;
    for (let i = 0; i < shore.length; i++) {
      const k = i * 4;
      const exact = Math.min(255, Math.round(d[i]! * 4));
      if (wet[i] && now.field[k] !== exact) off.push([i % w, Math.floor(i / w), was.field[k]!, now.field[k]!, exact]);
      if (wet[i] && now.field[k + 1] !== Math.min(255, Math.round(dt[i]! * 4))) thingOff++;
      if (now.field[k + 2] !== was.field[k + 2] || now.field[k + 3] !== was.field[k + 3] || now.ramp[k + 1] !== was.ramp[k + 1] || now.ramp[k + 3] !== was.ramp[k + 3]) other++;
      if (now.ramp[k]! < was.ramp[k]!) shallower++;
      // the change stays by the overhangs: the bridge's reach of the river and the jetty's corner
      const [x, y] = [(i % w) * ART, Math.floor(i / w) * ART];
      const by = (x > 380 && x < 620 && y > 200 && y < 540) || (x > 500 && x < 660 && y > 1480 && y < 1620);
      if (!by && (now.ramp[k] !== was.ramp[k] || now.ramp[k + 2] !== was.ramp[k + 2] || now.field[k] !== was.field[k])) far++;
    }
    // one texel at the jetty is a quarter of a texel short: a post's texel there lies as near to the water beside it as the bank does, so the water cannot tell the two apart (edgeOf)
    expect({ off, thingOff, other, shallower, far }).toEqual({ off: [[138, 394, 17, 17, 18]], thingOff: 0, other: 0, shallower: 0, far: 0 });
  });

  it('keeps the foam at the banks and at the feet of the arch', () => {
    const { field, ramp } = baked();
    const bank = foamy(field, [400, 444, 560, 520]);
    for (const o of hangs) openUnder(field, ramp, w, h, o.pts, all, ART);
    expect(foamy(field, [400, 444, 560, 520])).toBe(bank);
    expect(foamy(field, [412, 424, 432, 440])).toBeGreaterThan(3);
  });

  it('leaves the post beside the jetty standing in the water, and frees two overhangs that lie side by side', () => {
    // a pond with a post, and two planks from its left bank with a strip of water between them
    const W = 40;
    const H = 30;
    const pond = new Uint8Array(W * H);
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) pond[y * W + x] = 1;
    const plank = (y: number): void => { for (let x = 2; x < 20; x++) pond[y * W + x] = 0; };
    plank(12);
    plank(16);
    pond[14 * W + 24] = 0;
    const f = waterFieldOf(pond, W, H, 1, []);
    const field = canvas(fieldPixels(f));
    const ramp = canvas(rampPixels(f));
    const two = [12, 16].map((y) => [[2, y], [20, y], [20, y + 1], [2, y + 1]] as [number, number][]);
    for (const o of two) openUnder(field, ramp, W, H, o, two, 1);
    const at = (x: number, y: number): number[] => [...field.subarray((y * W + x) * 4, (y * W + x) * 4 + 2)];
    expect(at(12, 14)).toEqual([11 * 4, 12 * 4]); // the left bank, and the post, not the planks
    expect(at(23, 14)).toEqual([13 * 4, 4]); // beside the post the shore is the pond's own, the bank above
  });

  it('ships the texels worked out from the pictures and the outlines the land has now', () => {
    const ships = read('../painted/valley-v1.json') as { files: { path: string; sha256: string }[] };
    const sha = (path: string): string | undefined => ships.files.find((f) => f.path === path)?.sha256;
    // red here: the still water was baked anew or an outline moved, run `pnpm painted:overhangs`
    expect(land.from).toEqual({ field: sha('tiles/still-field.png'), ramp: sha('tiles/still-ramp.png'), pts: createHash('sha256').update(JSON.stringify(all)).digest('hex') });
    const { field, ramp } = baked();
    layReopened(field, ramp, land.open);
    expect(foamy(field, CROWN)).toBe(0);
    expect(foamy(field, NORTH)).toBe(0);
  });

  it('lays the list so that it gives what the work gives', () => {
    const { field, ramp } = baked();
    const laid = baked();
    layReopened(laid.field, laid.ramp, reopenedOf(field, ramp, w, h, hangs, ART));
    for (const o of hangs) openUnder(field, ramp, w, h, o.pts, all, ART);
    expect(laid.field).toEqual(field);
    expect(laid.ramp).toEqual(ramp);
  });

  it('takes no file but the land\'s own', () => {
    expect(reopenedIn(land, 'valley-v1')).toBe(land.open);
    expect(reopenedIn(undefined, 'valley-v1')).toBeUndefined();
    expect(reopenedIn(land, 'other')).toBeUndefined();
    expect(reopenedIn({ ...land, open: { ...land.open, shore: [1] } }, 'valley-v1')).toBeUndefined();
  });

  it('lets the shader end the water on the drawn stone there, by the ramp\'s blue', () => {
    expect(STILL_FS).toContain('bool hang = texture2D(uBody, uvA).b > 0.5;');
    expect(STILL_FS).toContain('dA = min(dS, dT);');
    expect(STILL_FS).toContain('if (hang) w *= step(0.02, pn.b - pn.r);');
  });
});
