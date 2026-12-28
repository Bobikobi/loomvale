/** The wet ground's picture side: which texels are written, when nothing is, and which ground a patch is. */
import { describe, expect, test } from 'vitest';
import ground from '../painted/valley-v1.ground.json';
import { WetField, lowAt, patchAt, wholeDay, type RainDays, type WetKind } from '../src/wet-core';
import { DARK_SHARE, NO_PUDDLE, PATCH_ART, RegionWetField, SET_SPOTS, WET_REACH, WET_TEX, WetWindow, bakeRows, darkUnder, patchKind, patchRegions, patchView, type PatchView, type WetWrite } from '../src/wet-view-core';

const DAY = 1_200_000;
const RAIN: RainDays = { dayMs: DAY, falls: (d) => wholeDay(d === 1 ? 1 : 0, DAY) };
const LAND = { x: 0, y: 0, w: 60, h: 40 };
const VIEW: PatchView = { x: 4, y: 4, w: 24, h: 16 };

const field = (kind: WetKind = 'stone'): WetField => new WetField(7, LAND, () => kind, () => 0, RAIN);
const ones = (): Float32Array => new Float32Array(LAND.w * LAND.h).fill(1);
/** the texture as the card holds it: what an upload changed on it, as "x,y" (inside one texture's span, a texel is its patch) */
class Card {
  readonly bytes = new Uint8Array(WET_TEX * WET_TEX * 4);
  take(w: WetWrite | undefined): string[] {
    if (!w) return [];
    expect(w.data.length).toBe(w.h * WET_TEX * 4);
    const out: string[] = [];
    for (let i = 0; i < w.data.length; i += 4) {
      const at = w.y * WET_TEX * 4 + i;
      if ([0, 1, 2, 3].some((k) => this.bytes[at + k] !== w.data[i + k])) out.push(`${(i / 4) % WET_TEX},${w.y + Math.floor(i / 4 / WET_TEX)}`);
    }
    this.bytes.set(w.data, w.y * WET_TEX * 4);
    return out;
  }
}

describe('the texels written', () => {
  test('a dry view writes nothing and shows nothing', () => {
    const f = field();
    const win = new WetWindow();
    f.advance(10_000);
    expect(win.sync(f, ones(), VIEW)).toBeUndefined();
    expect(win.wet).toBe(0);
  });

  test('a change writes the patches in view that changed, and no write when nothing did', () => {
    const f = field();
    const win = new WetWindow();
    const shares = ones();
    const card = new Card();
    f.advance(DAY + 10_000);
    card.take(win.sync(f, shares, VIEW));
    const before = f.wetness.slice();
    expect(win.sync(f, shares, VIEW)).toBeUndefined();
    f.advance(DAY + 12_000);
    const changed = [...before.keys()]
      .filter((i) => before[i] !== f.wetness[i])
      .map((i) => [i % LAND.w, Math.floor(i / LAND.w)] as const)
      .filter(([x, y]) => x >= VIEW.x && y >= VIEW.y && x < VIEW.x + VIEW.w && y < VIEW.y + VIEW.h);
    expect(changed.length).toBeGreaterThan(0);
    const write = win.sync(f, shares, VIEW)!;
    // one upload, of the view's rows at most
    expect(write.y).toBeGreaterThanOrEqual(VIEW.y);
    expect(write.y + write.h).toBeLessThanOrEqual(VIEW.y + VIEW.h);
    expect(card.take(write).sort()).toEqual(changed.map(([x, y]) => `${x},${y}`).sort());
    expect(card.bytes).toEqual(win.bytes);
    expect(win.sync(f, shares, VIEW)).toBeUndefined();
  });

  test('a full view that does not change uploads nothing', () => {
    const f = field();
    const win = new WetWindow();
    f.advance(DAY + 900_000);
    win.sync(f, ones(), VIEW);
    expect(win.wet).toBe(VIEW.w * VIEW.h);
    for (let t = 900_500; t < 920_000; t += 500) {
      f.advance(DAY + t);
      expect(win.sync(f, ones(), VIEW)).toBeUndefined();
    }
  });

  test('a view that moves by one tile keeps what it knows and writes only what came in', () => {
    const f = field();
    const win = new WetWindow();
    const shares = ones();
    f.advance(DAY + 900_000);
    const card = new Card();
    card.take(win.sync(f, shares, VIEW));
    const right = { ...VIEW, x: VIEW.x + 2 };
    const came = card.take(win.sync(f, shares, right)).map((t) => Number(t.split(',')[0]));
    expect(new Set(came)).toEqual(new Set([VIEW.x + VIEW.w, VIEW.x + VIEW.w + 1]));
    expect(came.length).toBe(2 * VIEW.h);
    // and back: the ring still holds them
    expect(win.sync(f, shares, VIEW)).toBeUndefined();
  });

  test('a patch outside the land is dry, and a lost texture is written again', () => {
    const f = field();
    const win = new WetWindow();
    f.advance(DAY + 900_000);
    win.sync(f, ones(), { x: -2, y: 0, w: 8, h: 4 });
    expect(win.wet).toBe(6 * 4);
    expect(win.bytes[(0 * WET_TEX + (WET_TEX - 1)) * 4]).toBe(0);
    win.forget(true);
    expect(new Card().take(win.sync(f, ones(), { x: -2, y: 0, w: 8, h: 4 })).length).toBe(6 * 4);
  });

  test('the red is the wetness by the kind’s share, the green the water that stands', () => {
    const f = field('grass');
    const win = new WetWindow();
    f.advance(DAY + 900_000);
    win.sync(f, new Float32Array(LAND.w * LAND.h).fill(DARK_SHARE.grass), VIEW);
    const o = (VIEW.y * WET_TEX + VIEW.x) * 4;
    expect(win.bytes[o]).toBe(Math.round(255 * DARK_SHARE.grass));
    expect(win.bytes[o + 1]).toBe(0);
  });
});

describe('the view in patches', () => {
  test('covers the art px with a margin and never outgrows the texture', () => {
    expect(patchView(100, 64, 640, 360)).toEqual({ x: 1, y: 0, w: 25, h: 16 });
    expect(patchView(0, 0, 1e5, 1e5).w).toBe(WET_TEX);
  });
});

describe('the kind of a patch', () => {
  const g = { format: 1 as const, scene: 't', cell: 64, rows: ['sseg', 'sseg', 'wwgg'] };

  test('water stays water and land never becomes it', () => {
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 8; x++) {
        const own = g.rows[Math.floor((y * PATCH_ART) / 64)]![Math.floor((x * PATCH_ART) / 64)];
        expect(patchKind(g, 3, x, y) === 'water').toBe(own === 'w');
      }
    }
  });

  test('a straight side between two kinds is broken up, and most patches keep their own tile’s kind', () => {
    const rows = Array.from({ length: 20 }, () => 'ssssgggg');
    const half = { ...g, rows };
    const column = Array.from({ length: 40 }, (_, y) => patchKind(half, 3, 7, y));
    expect(new Set(column)).toEqual(new Set(['stone', 'grass']));
    expect(column.filter((k) => k === 'stone').length).toBeGreaterThan(20);
    expect(Array.from({ length: 40 }, (_, y) => patchKind(half, 3, 3, y))).toEqual(Array(40).fill('stone'));
  });

  test('the painted valley names every patch', () => {
    const kinds = new Set(Array.from({ length: 78 * 56 }, (_, i) => patchKind(ground as never, 1, i % 78, Math.floor(i / 78))));
    expect(kinds).toEqual(new Set(['stone', 'earth', 'grass', 'water']));
  });
});

describe('each region keeps its own sky', () => {
  const names = patchRegions(7, LAND, (x) => (x < 15 ? 'west' : 'east'));
  const land = (rainOf: (id: string) => RainDays): RegionWetField => new RegionWetField(7, LAND, names, () => 'stone', () => 0, rainOf);
  const DRY: RainDays = { dayMs: DAY, falls: () => [] };

  test('one sky over all of them is the one field', () => {
    const one = field();
    const many = land(() => RAIN);
    for (const t of [DAY + 10_000, DAY + 120_000, DAY + 600_000]) {
      one.advance(t);
      many.advance(t);
      expect(many.wetness).toEqual(one.wetness);
      expect(many.puddle).toEqual(one.puddle);
    }
  });

  test('rain over one region wets its patches alone, and the line between two is not straight', () => {
    const many = land((id) => (id === 'west' ? RAIN : DRY));
    many.advance(DAY + 600_000);
    for (let i = 0; i < names.length; i++) expect(many.wetness[i]! > 0).toBe(names[i] === 'west');
    const widths = new Set(Array.from({ length: LAND.h }, (_, y) => names.slice(y * LAND.w, (y + 1) * LAND.w).filter((n) => n === 'west').length));
    expect(widths.size).toBeGreaterThan(3);
  });
});

describe('where the wet is worked out', () => {
  const rect = { x: 0, y: 0, w: 40, h: 30 };
  const seen = (wet: readonly (readonly [number, number])[], stood: readonly (readonly [number, number])[] = []): WetWindow => {
    const bytes = (at: typeof wet): Uint8Array => {
      const out = new Uint8Array(rect.w * rect.h);
      for (const [x, y] of at) out[y * rect.w + x] = 200;
      return out;
    };
    const field = { rect, wetness: bytes(wet), puddle: bytes(stood), revision: 1, changedSince: () => [] };
    const w = new WetWindow();
    w.sync(field as unknown as Parameters<WetWindow['sync']>[0], new Float32Array(rect.w * rect.h).fill(1), { x: 0, y: 0, w: 40, h: 30 });
    return w;
  };

  test('every art pixel the shader could give a wet colour lies in the reach, and the reach holds little more', () => {
    const [px, py] = [12, 9];
    const r = seen([[px, py]]).reach({ x: 0, y: 0, w: 1280, h: 896 })!;
    // the shader's own reading, its edge bent by the most the two noises give (18 + 6)
    const touches = (p: number, patch: number): boolean => [-24, 0, 24].some((bend) => [0, 1].some((k) => Math.floor((p + bend) / PATCH_ART - 0.5) + k === patch));
    for (let x = 0; x < 1280; x++) if (touches(x + 0.5, px)) expect(x >= r.x && x < r.x + r.w, `x ${x}`).toBe(true);
    for (let y = 0; y < 896; y++) if (touches(y + 0.5, py)) expect(y >= r.y && y < r.y + r.h, `y ${y}`).toBe(true);
    expect(r.w).toBe(PATCH_ART + 2 * WET_REACH);
  });

  test('it stays on its unit, a neighbour a wet patch leans into has its own, and standing water counts as wet ground does', () => {
    const w = seen([], [[19, 5]]);
    const west = w.reach({ x: 0, y: 0, w: 640, h: 896 })!;
    const east = w.reach({ x: 640, y: 0, w: 640, h: 896 })!;
    expect(west.x + west.w).toBe(640);
    expect([east.x, east.x + east.w]).toEqual([640, 640 + WET_REACH]);
    expect(w.reach({ x: 960, y: 0, w: 320, h: 896 })).toBeUndefined();
    expect(seen([]).reach({ x: 0, y: 0, w: 1280, h: 896 })).toBeUndefined();
  });
});

describe('the ground pictures worked out in pieces', () => {
  test('the pieces cover every row once', () => {
    for (const height of [5, 896, 1000]) {
      const rows: number[] = [];
      for (let row = 0; row < height; row += rows.at(-1)!) rows.push(bakeRows(height, row));
      expect(rows.reduce((a, b) => a + b, 0)).toBe(height);
      expect(Math.min(...rows)).toBeGreaterThan(0);
      expect(Math.max(...rows)).toBeLessThanOrEqual(224);
    }
  });

  test('the land is dry before its rain, wet while any region is, and dry again in the end', () => {
    const names = Array.from({ length: LAND.w * LAND.h }, (_, i) => (i % LAND.w < 30 ? 'west' : 'east'));
    const f = new RegionWetField(7, LAND, names, () => 'stone', () => 0, (id) => (id === 'west' ? RAIN : { dayMs: DAY, falls: () => [] }));
    f.advance(DAY / 2);
    expect(f.dry).toBe(true);
    f.advance(DAY + DAY / 2);
    expect(f.dry).toBe(false);
    f.advance(4 * DAY);
    expect(f.dry).toBe(true);
  });
});

describe('the low spots set by hand', () => {
  const spots = SET_SPOTS['valley-v1']!;

  test('each lies on open stone or earth, off the stairs and the sand', () => {
    for (const { x, y, r } of spots) {
      for (let j = Math.floor(y - r); j <= y + r; j++) {
        for (let i = Math.floor(x - r); i <= x + r; i++) {
          if (Math.hypot(i + 0.5 - x, j + 0.5 - y) >= r) continue;
          expect(ground.rows[Math.floor((j * PATCH_ART) / ground.cell)]![Math.floor((i * PATCH_ART) / ground.cell)]).toMatch(/[se]/);
          for (const [x0, y0, x1, y1] of NO_PUDDLE['valley-v1']!) expect((i + 1) * PATCH_ART > x0 && i * PATCH_ART < x1 && (j + 1) * PATCH_ART > y0 && j * PATCH_ART < y1).toBe(false);
        }
      }
    }
  });

  test('a patch in one is as deep as in a drawn one, by its place; a patch off it keeps what the seed gave it, and grass stays dry', () => {
    const { x, y, r } = spots[0]!;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    expect(patchAt(7, 'stone', i, j, 0, spots)!.low).toBeGreaterThanOrEqual(1 - Math.SQRT1_2 / r);
    expect(patchAt(7, 'grass', i, j, 0, spots)!.low).toBe(0);
    for (let k = 0; k < 40; k++) if (Math.hypot(k + 0.5 - x, 30.5 - y) > r) expect(lowAt(7, k, 30, spots)).toBe(lowAt(7, k, 30));
  });
});

describe('how wet the ground under a piece is', () => {
  const two = { rect: { x: 0, y: 0, w: 2, h: 1 }, wetness: Uint8Array.of(0, 255) };
  const shares = Float32Array.of(1, 0.5);
  test("a patch's own at its middle, half way between two, and the last patch's beyond the land", () => {
    const y = PATCH_ART / 2;
    expect(darkUnder(two, shares, PATCH_ART / 2, y)).toBe(0);
    expect(darkUnder(two, shares, PATCH_ART, y)).toBeCloseTo(0.25);
    expect(darkUnder(two, shares, PATCH_ART * 1.5, y)).toBe(0.5);
    expect(darkUnder(two, shares, PATCH_ART * 9, -50)).toBe(0.5);
  });
});
