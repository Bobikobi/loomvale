import { describe, expect, test } from 'vitest';

import { BandPainter, type Shadow, FALLOFF, ROUND, SUN_TODAY, bandOf, boxRadii, castsShadow, kitRest, cutOfSolid, downsampleAlpha, dropOf, footRows, maskOfAlpha, mirrorMask, shadowBox, shadowOf, solidOfRgba, sunAt, sunKey, sunTableOf, variantBase } from '../src/cast.js';

/**
 * STYLE section 4, the shadow the owner picked on 18.10: the caster's silhouette laid on
 * the ground and sheared away from the sun, long in the morning and evening, short at noon,
 * and nothing at night. The numbers here are the sun's table, not a formula in the scene.
 */
describe('the sun', () => {
  test('is up from 06:00 to 18:00 and down outside those hours', () => {
    expect(sunAt(SUN_TODAY, 6 * 60).up).toBe(true);
    expect(sunAt(SUN_TODAY, 18 * 60).up).toBe(false);
    expect(sunAt(SUN_TODAY, 19 * 60).up).toBe(false);
    expect(sunAt(SUN_TODAY, 5 * 60).up).toBe(false);
  });

  test('points left in the morning, straight back at noon, right in the evening', () => {
    expect(sunAt(SUN_TODAY, 8 * 60).sx).toBeLessThan(0);
    expect(sunAt(SUN_TODAY, 12 * 60).sx).toBeCloseTo(0, 6);
    expect(sunAt(SUN_TODAY, 16 * 60 + 30).sx).toBeGreaterThan(0);
  });

  test('falls away from the viewer all day: the sun stands south (GK2 B)', () => {
    for (const minute of [6 * 60, 8 * 60, 12 * 60, 16 * 60 + 30, 17 * 60]) {
      expect(sunAt(SUN_TODAY, minute).sy).toBeLessThan(0);
    }
  });

  test('is long at 08:00 and 16:30 and short at noon, within the decided range', () => {
    expect(sunAt(SUN_TODAY, 8 * 60).length).toBeCloseTo(0.936, 3);
    expect(sunAt(SUN_TODAY, 16 * 60 + 30).length).toBeCloseTo(1.099, 3);
    expect(sunAt(SUN_TODAY, 12 * 60).length).toBeCloseTo(0.11, 3);
    expect(sunAt(SUN_TODAY, 8 * 60).length).toBeGreaterThanOrEqual(0.8);
    expect(sunAt(SUN_TODAY, 8 * 60).length).toBeLessThanOrEqual(1.1);
    expect(sunAt(SUN_TODAY, 16 * 60 + 30).length).toBeGreaterThanOrEqual(0.8);
    expect(sunAt(SUN_TODAY, 16 * 60 + 30).length).toBeLessThanOrEqual(1.1);
  });

  test('at noon the shadow reaches no more than 12 art px past the feet at 64', () => {
    // a 96 art px character at 64 px per tile: the shear is the shadow's length
    expect(sunAt(SUN_TODAY, 12 * 60).length * 96).toBeLessThanOrEqual(12);
  });

  test('steps evenly between two keys, the shear away from the viewer throughout', () => {
    const seven = sunAt(SUN_TODAY, 7 * 60);
    expect(seven.sx).toBeCloseTo(-0.945, 3);
    expect(seven.sy).toBeCloseTo(-0.38, 3);
  });

  test('never grows past the cap, and carries the table alpha', () => {
    const long = sunTableOf({
      alpha: 40,
      cap: 100,
      keys: [
        { at: '06:00', right: 200, down: 100 },
        { at: '18:00', right: 200, down: 100 },
      ],
    });
    const sun = sunAt(long, 12 * 60);
    expect(sun.length).toBeCloseTo(1, 6);
    expect(Math.hypot(sun.sx, sun.sy)).toBeCloseTo(1, 6);
    expect(sun.alpha).toBeCloseTo(0.4, 6);
  });

  test('reads the valley params into minutes and fractions, in order', () => {
    const table = sunTableOf({
      alpha: 30,
      cap: 110,
      keys: [
        { at: '16:30', right: 102, down: -41 },
        { at: '08:00', right: -86, down: -37 },
      ],
    });
    expect(table.keys.map((k) => k.at)).toEqual([8 * 60, 16 * 60 + 30]);
    expect(table.alpha).toBeCloseTo(0.3, 6);
    expect(table.cap).toBeCloseTo(1.1, 6);
    expect(sunAt(table, 8 * 60).sx).toBeCloseTo(-0.86, 6);
  });

  test('a key changes only when the shear does', () => {
    expect(sunKey(sunAt(SUN_TODAY, 12 * 60))).toBe(sunKey(sunAt(SUN_TODAY, 12 * 60)));
    expect(sunKey(sunAt(SUN_TODAY, 8 * 60))).not.toBe(sunKey(sunAt(SUN_TODAY, 16 * 60)));
  });
});

describe('the mask', () => {
  const cross = maskOfAlpha(
    Uint8Array.from([
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
    ]),
    5,
    3,
  );

  test('reads rows into runs and finds the feet', () => {
    expect(cross.feet).toBe(2);
    expect(cross.top).toBe(0);
    expect(cross.rows[0]).toEqual([[1, 3]]);
  });

  test('an empty mask has no feet', () => {
    const empty = maskOfAlpha(new Uint8Array(9), 3, 3);
    expect(empty.feet).toBe(-1);
    expect(empty.top).toBe(-1);
  });
});

describe('the shadow', () => {
  const mask = maskOfAlpha(
    Uint8Array.from([
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
    ]),
    5,
    3,
  );
  const sun = (sx: number, sy: number) => ({ up: true, sx, sy, length: Math.hypot(sx, sy), alpha: 0.3 });

  test('moves each row by its height, and the feet stay at the feet', () => {
    const shadow = shadowOf(mask, sun(0.5, 0.5));
    expect(shadow.contact).toEqual([[1, 3]]);
    expect(shadow.minX).toBe(1);
    expect(shadow.maxX).toBe(4);
    expect(shadow.height).toBe(2);
    expect(shadow.spans).toContainEqual({ x: 1, y: 0, w: 3 });
    expect(shadow.spans).toContainEqual({ x: 2, y: 1, w: 3 });
  });

  test('of a body whose feet are hidden is the open one without its contact band, every other row in its own band', () => {
    const tall = maskOfAlpha(new Uint8Array(3 * 20).fill(1), 3, 20);
    const of = (bare: boolean) => {
      const s = shadowOf(tall, { ...sun(0.5, 0.5), bare });
      return s.spans.map((p, i) => ({ ...p, z: s.z![i]! }));
    };
    const kept = of(false).filter((p) => p.z > FALLOFF.bands[0].to);
    expect(of(true)).toEqual(kept);
    expect(kept.length).toBe(of(false).length - FALLOFF.bands[0].to - 1);
  });

  test('mirrors a shear left and right', () => {
    const left = shadowOf(mask, sun(-0.5, 0.5));
    expect(left.minX).toBe(0);
    expect(left.maxX).toBe(3);
    expect(left.spans).toContainEqual({ x: 0, y: 1, w: 3 });
  });

  test('under the valley sun the shadow falls up-screen: up-left at 08:00, up-right at 16:30', () => {
    const morning = shadowOf(mask, sunAt(SUN_TODAY, 8 * 60));
    expect(morning.spans.every((s) => s.y <= 0)).toBe(true);
    expect(morning.spans.some((s) => s.y < 0)).toBe(true);
    expect(morning.minX).toBeLessThan(1);
    expect(morning.contact).toEqual([[1, 3]]);
    const evening = shadowOf(mask, sunAt(SUN_TODAY, 16 * 60 + 30));
    expect(evening.spans.every((s) => s.y <= 0)).toBe(true);
    expect(evening.spans.some((s) => s.y < 0)).toBe(true);
    expect(evening.maxX).toBeGreaterThan(3);
    expect(evening.contact).toEqual([[1, 3]]);
  });

  test('a flat sun keeps the silhouette on one row', () => {
    const flat = shadowOf(mask, sun(0, 0));
    expect(flat.height).toBe(1);
    expect(flat.spans.every((s) => s.y === 0)).toBe(true);
  });

  test('nothing casts when the sun is down, or from an empty mask', () => {
    expect(shadowOf(mask, sunAt(SUN_TODAY, 22 * 60)).spans).toEqual([]);
    expect(shadowOf(maskOfAlpha(new Uint8Array(9), 3, 3), sunAt(SUN_TODAY, 12 * 60)).spans).toEqual([]);
  });
});

/**
 * The owner on 30.10: "the objects look like they are floating above the ground". The shadow's row 0 was laid on the
 * frame's bottom edge, the row under the sprite, so every caster showed a band of its own shadow below its feet.
 * A thing placed on a tile has its origin on the tile's foot; its lowest row, its shadow's row 0 and the tile's last
 * row are one row, and only the contact line lies under it.
 */
describe('a caster stands on its tile', () => {
  const sun = sunAt(SUN_TODAY, 10 * 60);

  test("the sprite's lowest row, the shadow's anchor and the tile's last row meet", () => {
    // a 16-row sprite whose bottom row is solid, its origin (0.5, 1) on the foot of the tile at row 13: y = 224
    const alpha = new Uint8Array(16 * 16);
    for (let y = 2; y < 16; y++) for (let x = 3; x < 13; x++) alpha[y * 16 + x] = 1;
    const shadow = shadowOf(maskOfAlpha(alpha, 16, 16), sun);
    const tileFoot = 14 * 16;
    const rows = footRows(tileFoot, shadow);
    expect(rows.feet).toBe(tileFoot - 1);
    expect(rows.shadow).toBe(rows.feet);
    expect(rows.contact).toBe(tileFoot);
    // nothing of the cast shadow lies below the feet: the sun stands south, so it falls up-screen from there
    expect(Math.max(...shadow.spans.map((s) => rows.shadow + s.y))).toBe(rows.feet);
  });

  test('a sprite with clear rows under its feet casts from its feet, not from its frame', () => {
    const alpha = new Uint8Array(8 * 8);
    for (let y = 1; y < 5; y++) for (let x = 2; x < 6; x++) alpha[y * 8 + x] = 1;
    const shadow = shadowOf(maskOfAlpha(alpha, 8, 8), sun);
    expect(shadow.base).toBe(-4);
    const rows = footRows(64, shadow);
    expect(rows.feet).toBe(64 - 8 + 4);
    expect(rows.shadow).toBe(rows.feet);
    expect(rows.contact).toBe(rows.feet + 1);
  });
});

describe('a mask on the layer grid', () => {
  test('a density-4 sprite is brought down by its blocks: a quarter of a block solid casts, less does not', () => {
    // 8 x 4 art px at 4 per world px: two cells; the left block is 4 of 16 solid, the right 3 of 16
    const alpha = new Uint8Array(32);
    for (const [x, y] of [[0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3]] as const) alpha[y * 8 + x] = 1;
    const grid = downsampleAlpha(alpha, 8, 4, 4);
    expect([grid.w, grid.h]).toEqual([2, 1]);
    expect([...grid.alpha]).toEqual([1, 0]);
  });

  test('a 64 px prop casts at the 16 px it is drawn, not four times larger', () => {
    const alpha = new Uint8Array(64 * 64);
    for (let y = 32; y < 64; y++) for (let x = 16; x < 48; x++) alpha[y * 64 + x] = 1;
    const grid = downsampleAlpha(alpha, 64, 64, 4);
    const mask = maskOfAlpha(grid.alpha, grid.w, grid.h);
    expect([mask.w, mask.h, mask.top, mask.feet]).toEqual([16, 16, 8, 15]);
    expect(mask.rows[15]).toEqual([[4, 11]]);
    const shadow = shadowOf(mask, sunAt(SUN_TODAY, 16 * 60 + 30));
    // the far edge lies within the cap of the 8 px it stands, not of the 32 art px it was drawn in
    expect(Math.min(...shadow.spans.map((sp) => sp.y))).toBeGreaterThanOrEqual(-Math.ceil(8 * 1.1));
  });

  test('density 1 keeps the alpha as it is', () => {
    const alpha = Uint8Array.from([0, 1, 1, 0]);
    expect(downsampleAlpha(alpha, 2, 2, 1).alpha).toBe(alpha);
  });

  test('a mirrored sprite casts its mirrored silhouette', () => {
    const mask = maskOfAlpha(
      Uint8Array.from([
        1, 0, 0, 0, 0,
        1, 1, 0, 1, 0,
      ]),
      5,
      2,
    );
    const mirrored = mirrorMask(mask);
    expect(mirrored.rows[0]).toEqual([[4, 4]]);
    expect(mirrored.rows[1]).toEqual([[1, 1], [3, 4]]);
    expect([mirrored.feet, mirrored.top]).toEqual([mask.feet, mask.top]);
    const noon = { up: true, sx: 0, sy: -0.5, length: 0.5, alpha: 0.3 };
    expect(shadowOf(mirrored, noon).spans).toContainEqual({ x: 4, y: -1, w: 1 });
  });
});

describe("a moving caster's own texture", () => {
  const sun = (sx: number, sy: number) => ({ up: true, sx, sy, length: Math.hypot(sx, sy), alpha: 0.3 });
  const mask = maskOfAlpha(Uint8Array.from([0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1]), 4, 3);

  test('is the box of its runs: every run inside it, and each edge touched by one', () => {
    for (const [sx, sy] of [[0.5, 0.5], [-0.7, 0.4], [0, 1.2]] as const) {
      const shadow = shadowOf(mask, sun(sx, sy));
      const box = shadowBox(shadow);
      for (const s of shadow.spans) {
        expect(s.x).toBeGreaterThanOrEqual(box.x);
        expect(s.x + s.w).toBeLessThanOrEqual(box.x + box.w);
        expect(s.y).toBeGreaterThanOrEqual(box.y);
        expect(s.y + 1).toBeLessThanOrEqual(box.y + box.h);
      }
      expect(Math.min(...shadow.spans.map((s) => s.x))).toBe(box.x);
      expect(Math.max(...shadow.spans.map((s) => s.x + s.w))).toBe(box.x + box.w);
      expect(Math.min(...shadow.spans.map((s) => s.y))).toBe(box.y);
      expect(Math.max(...shadow.spans.map((s) => s.y + 1))).toBe(box.y + box.h);
    }
  });

  test('an empty shadow is one clear pixel, never a zero-sized texture', () => {
    expect(shadowBox(shadowOf(maskOfAlpha(new Uint8Array(4), 2, 2), sun(0.5, 0.5)))).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});

describe('what casts (wave 2b)', () => {
  test('a plant casts its shadow, a thing lying flat does not', () => {
    for (const name of ['flowers', 'flowers_white', 'flowers_blue', 'reeds', 'grass_tall', 'herb_plant', 'bush_berry']) {
      expect(castsShadow(`core/base-kit:props/${name}`), name).toBe(true);
    }
    for (const name of ['pebbles', 'fence', 'campfire_lit', 'fog']) {
      expect(castsShadow(`core/base-kit:props/${name}`), name).toBe(false);
    }
  });

  test('a fallen log casts, as a thing lying along the ground; a mossy rock sits sunk; the rest stand (L15, L16)', () => {
    for (const name of ['log_fallen', 'log_mossy', 'fallen_branches']) {
      expect(castsShadow(`core/base-kit:props/${name}`), name).toBe(true);
      expect(kitRest(`core/base-kit:props/${name}`), name).toBe('lying');
    }
    expect(kitRest('core/base-kit:props/rock_mossy_b')).toBe('embedded');
    expect(kitRest('core/base-kit:props/tree_oak')).toBe('standing');
  });

  test('a drawn variant follows its base prop, not its own name', () => {
    expect(variantBase('grass_tall_b')).toBe('grass_tall');
    expect(variantBase('shop_sign_food')).toBe('shop_sign_food');
    expect(castsShadow('core/base-kit:props/grass_tall_c')).toBe(true);
    expect(castsShadow('core/base-kit:props/campfire_lit_b')).toBe(false);
    expect(castsShadow('core/base-kit:props/campfire_unlit_c')).toBe(false);
  });
});

/** A mask cut from a whole sheet's bits is the mask read from the frame alone (public #976: a sheet is read once, not once a frame). */
describe('a mask cut from a whole sheet', () => {
  const W = 96;
  const H = 40;
  const sheet = new Uint8ClampedArray(W * H * 4);
  let s = 7;
  for (let i = 0; i < W * H; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    sheet[i * 4 + 3] = (s >> 8) % 3 === 0 ? 0 : (s >> 4) % 256;
  }
  const frameRgba = (x: number, y: number, w: number, h: number) => {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let row = 0; row < h; row++) out.set(sheet.subarray(((y + row) * W + x) * 4, ((y + row) * W + x + w) * 4), row * w * 4);
    return out;
  };

  test.each([
    [0, 0, 32, 40, 1],
    [32, 0, 32, 40, 4],
    [64, 8, 29, 30, 2],
  ])('frame at %i,%i (%ix%i, factor %i) equals its own read', (x, y, w, h, factor) => {
    const own = downsampleAlpha(solidOfRgba(frameRgba(x, y, w, h), w * h), w, h, factor);
    const cut = downsampleAlpha(cutOfSolid(solidOfRgba(sheet, W * H), W, x, y, w, h), w, h, factor);
    expect(maskOfAlpha(cut.alpha, cut.w, cut.h)).toEqual(maskOfAlpha(own.alpha, own.w, own.h));
  });

  test('a pixel is solid at alpha 128 and clear at 127', () => {
    expect([...solidOfRgba(new Uint8Array([0, 0, 0, 127, 0, 0, 0, 128]), 2)]).toEqual([0, 1]);
  });
});

/**
 * L15 (the owner, 07.12): a shadow is darkest and sharpest where the thing meets the ground and lighter and softer as it runs away. Every run keeps the
 * height that throws it, and the bands lay the near ones strong and sharp, the far ones light and soft.
 */
describe('strength and blur by the height that throws the shadow (L15)', () => {
  const column = (h: number): ReturnType<typeof maskOfAlpha> => maskOfAlpha(new Uint8Array(h).fill(1), 1, h);
  const morning = sunAt(SUN_TODAY, 8 * 60);

  test('the bands weaken and soften with height, and start at full depth', () => {
    const b = FALLOFF.bands;
    expect(b[0]!.s).toBe(1);
    for (let i = 1; i < b.length; i++) {
      expect(b[i]!.s).toBeLessThan(b[i - 1]!.s);
      expect(b[i]!.blur).toBeGreaterThan(b[i - 1]!.blur);
    }
    expect(bandOf(0)).toBe(0);
    expect(bandOf(1e6)).toBe(b.length - 1);
    expect(FALLOFF.deep).toBeGreaterThan(1);
  });

  test("a standing post's runs carry their height: 0 at the feet, the post's height at the far end", () => {
    const shadow = shadowOf(column(20), morning);
    expect(shadow.z).toHaveLength(shadow.spans.length);
    const near = shadow.spans.findIndex((s) => s.y === 0 && s.x === 0);
    expect(shadow.z![near]).toBe(0);
    expect(Math.max(...shadow.z!)).toBe(19);
    // the far end of the shadow is thrown by the top of the post
    const far = shadow.z!.indexOf(19);
    expect(Math.abs(shadow.spans[far]!.x)).toBe(Math.max(...shadow.spans.map((s) => Math.abs(s.x))));
  });

  test('a lying log casts a short shadow hugging its side away from the sun, near the contact, and it moves with the hour', () => {
    // a log 12 wide and 4 rows deep
    const log = maskOfAlpha(new Uint8Array(12 * 4).fill(1), 12, 4);
    const standing = shadowOf(log, morning);
    const lying = shadowOf(log, morning, 'lying');
    const reach = (s: ReturnType<typeof shadowOf>) => Math.max(...s.spans.map((sp) => -sp.x));
    // the morning shadow leans left past the log's left edge, a few px only, and much shorter than if the log stood
    expect(reach(lying)).toBeGreaterThan(0);
    expect(reach(lying)).toBeLessThanOrEqual(3);
    expect(reach(lying)).toBeLessThan(reach(standing));
    // every run is thrown from low: the strong bands
    expect(Math.max(...lying.z!)).toBeLessThanOrEqual(FALLOFF.bands[1]!.to);
    // the evening's leans right instead
    const evening = shadowOf(log, sunAt(SUN_TODAY, 16 * 60 + 30), 'lying');
    expect(Math.max(...evening.spans.map((sp) => sp.x + sp.w - 1))).toBeGreaterThan(11);
    expect(Math.min(...evening.spans.map((sp) => sp.x))).toBeGreaterThanOrEqual(0);
    // its rows stay where the log lies, not laid onto the feet row
    expect(Math.min(...lying.spans.map((sp) => sp.y))).toBeLessThanOrEqual(-3);
  });

  test('a tall heap lying on the ground keeps its dark at its edge: no part of it reaches more than FALLOFF.lieMax past the heap', () => {
    // a heap 20 wide and 60 rows deep: lying, its top would throw 30 px at the share; it throws at most lieMax
    const heap = maskOfAlpha(new Uint8Array(20 * 60).fill(1), 20, 60);
    const lying = shadowOf(heap, morning, 'lying');
    const left = Math.min(...lying.spans.map((sp) => sp.x));
    // the rows count up from the feet row (0): the heap's top row is -59
    const top = Math.min(...lying.spans.map((sp) => sp.y));
    expect(-left).toBeLessThanOrEqual(FALLOFF.lieMax);
    expect(top).toBeGreaterThanOrEqual(-59 - FALLOFF.lieMax);
    expect(Math.max(...lying.z!)).toBeLessThanOrEqual(FALLOFF.lieMax);
  });

  test('a sunk stone casts nothing past itself and keeps its contact (L16: the lip and the seam are its contact)', () => {
    const stone = maskOfAlpha(new Uint8Array(8 * 6).fill(1), 8, 6);
    const sunk = shadowOf(stone, morning, 'embedded');
    expect(sunk.spans).toHaveLength(0);
    expect(sunk.contact).toEqual([[0, 7]]);
  });
});

/** A moving caster's own shadow is banded in plain arrays (cast.ts BandPainter): full and sharp at the feet, lighter and softer at the far end (L15). */
describe('the band painter (L15)', () => {
  test('box radii come close to the gaussian they stand for', () => {
    for (const sigma of [0.8, 1.7, 2.9, 7.2]) {
      const v = boxRadii(sigma).reduce((a, r) => a + (r * (r + 1)) / 3, 0);
      expect(Math.sqrt(v), String(sigma)).toBeGreaterThan(sigma * 0.75);
      expect(Math.sqrt(v), String(sigma)).toBeLessThan(sigma * 1.25);
    }
    expect(boxRadii(0)).toEqual([]);
  });

  test("a post's shadow is full and sharp at its feet, lighter and softer at its far end", () => {
    const h = 40;
    const shadow = shadowOf(maskOfAlpha(new Uint8Array(12 * h).fill(1), 12, h), sunAt(SUN_TODAY, 8 * 60));
    const box = shadowBox(shadow);
    const W = box.w + 40;
    const H = box.h + 40;
    const d = { x: 20 - box.x, y: 20 - box.y, shadow };
    const a = new BandPainter().paint([d], W, H, 1.8);
    const at = (x: number, y: number): number => a[(d.y + y) * W + d.x + x]!;
    expect(at(5, 0)).toBeCloseTo(1, 2);
    const far = shadow.spans[shadow.z!.indexOf(Math.max(...shadow.z!))]!;
    expect(at(far.x, far.y)).toBeLessThanOrEqual(FALLOFF.bands[FALLOFF.bands.length - 1]!.s + 0.01);
    // the edge across a row: pixels between 5% and 95% of the row's peak, within 8 px of a point on the shadow's edge
    const ramp = (y: number, x0: number): number => {
      const row = Array.from({ length: 16 }, (_, k) => at(x0 - 8 + k, y));
      const peak = Math.max(...row);
      return row.filter((v) => v > 0.05 * peak && v < 0.95 * peak).length;
    };
    expect(ramp(0, 0)).toBeLessThanOrEqual(3);
    expect(ramp(far.y, far.x)).toBeGreaterThanOrEqual(5);
  });

  test('a shadow laid a little under the feet keeps its contact on them: no sharp dark bar lies on the ground below (22.12)', () => {
    // a pillar with a stepped foot, as the standing stone's: only the middle reaches the lowest row
    const w = 40;
    const h = 120;
    const solid = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x >= 6 && x < 34 && (y < h - 3 || (x >= 14 && x < 26))) solid[y * w + x] = 1;
    const mask = maskOfAlpha(solid, w, h);
    const drop = 4;
    for (const minute of [12 * 60, 16 * 60 + 30]) {
      const shadow = shadowOf(mask, sunAt(SUN_TODAY, minute));
      const box = shadowBox(shadow, drop);
      const m = 12;
      const [W, H] = [box.w + 2 * m, box.h + 2 * m];
      const d = { x: m - box.x, y: m - box.y, shadow };
      /** the hardest step down a column under the foot, and the lighter of the two rows right under it */
      const below = (a: Float32Array): { step: number; near: number } => {
        let step = 0;
        let near = 1;
        for (let y = 1; y < drop + 6; y++) {
          const i = (d.y + y) * W + d.x + 20;
          step = Math.max(step, a[i]! - a[i + W]!);
          if (y <= 2) near = Math.min(near, a[i]!);
        }
        return { step, near };
      };
      const before = below(new BandPainter().paint([{ ...d, y: d.y + drop }], W, H, 1.8).slice());
      const now = below(new BandPainter().paint([{ ...d, drop }], W, H, 1.8).slice());
      // the rule before laid the contact in the middle of the soft shade (noon) or out on the lit ground (16:30)
      expect(before.step, `the bar, minute ${minute}`).toBeGreaterThan(0.6);
      expect(now.step, `minute ${minute}`).toBeLessThan(before.step / 2);
      // no light gap between the foot and its shade: the thing does not float
      expect(now.near, `minute ${minute}`).toBeGreaterThan(0.4);
    }
  });

  test('the drop moves every run but the contact, the box follows them, and the flat cast goes down whole', () => {
    const c = FALLOFF.bands[0].to;
    expect([dropOf(bandOf(c), 4), dropOf(bandOf(c + 1), 4), dropOf(0, 4, true), dropOf(1, 0)]).toEqual([0, 4, 4, 0]);
    const shadow: Shadow = { spans: [{ x: 0, y: 0, w: 5 }, { x: 1, y: -2, w: 5 }], z: [0, c + 1], minX: 0, maxX: 5, height: 1, contact: [], base: 0 };
    expect(shadowBox(shadow)).toEqual({ x: 0, y: -2, w: 6, h: 3 });
    expect(shadowBox(shadow, 4)).toEqual({ x: 0, y: 0, w: 6, h: 3 });
    expect(shadowBox(shadow, 4, true)).toEqual({ x: 0, y: 2, w: 6, h: 3 });
  });

  test('flat keeps one band at the full depth (the measure before)', () => {
    const shadow = shadowOf(maskOfAlpha(new Uint8Array(30).fill(1), 1, 30), sunAt(SUN_TODAY, 8 * 60));
    const box = shadowBox(shadow);
    const a = new BandPainter().paint([{ x: 10 - box.x, y: 10 - box.y, shadow }], box.w + 20, box.h + 20, 0, true);
    expect([...new Set(Array.from(a).filter((v) => v > 0))]).toEqual([1]);
  });
});

describe('a night pool\'s soft sun leaves the contact to the pool (#1204 contact step 1)', () => {
  // a post 3 px wide and 30 high, lit from the side by a light level with it
  const post = maskOfAlpha(new Uint8Array(3 * 30).fill(1), 3, 30);
  const level = { up: true, sx: 0.9, sy: 0, length: 0.9, alpha: 0.5, thick: 4 } as const;

  test('without it the post\'s lowest rows lie in the contact band, full and sharp', () => {
    const hard = shadowOf(post, level);
    expect(hard.z!.some((z) => bandOf(z) === 0)).toBe(true);
  });

  test('the baked seat replaces the old joint across every rest', () => {
    for (const rest of ['standing', 'rooted', 'round', 'lying', 'embedded'] as const) {
      expect(shadowOf(post, level, rest).contact).toHaveLength(1);
      const seated = shadowOf(post, { ...level, seated: true }, rest);
      expect(seated.contact).toEqual([]);
      expect(seated.z!.some((z) => bandOf(z) === 0)).toBe(false);
      if (rest === 'standing' || rest === 'rooted' || rest === 'round') expect(seated.spans.length).toBeGreaterThan(0);
    }
  });

  test('with it no row lies in the contact band and none of the contact rows is cast', () => {
    const soft = shadowOf(post, { ...level, soft: true });
    expect(soft.spans.length).toBeGreaterThan(0);
    expect(soft.z!.every((z) => bandOf(z) >= 2)).toBe(true);
    // the rows at the feet cast nothing: the nearest span starts past the contact band's sweep
    expect(Math.min(...soft.spans.map((s) => s.x))).toBeGreaterThan(Math.round(FALLOFF.bands[0].to * level.sx));
    expect(sunKey({ ...level, soft: true })).not.toBe(sunKey(level));
  });
});

describe('where two casters\' runs meet, the stronger holds (#1204, review of #1299)', () => {
  // one solid run and one laid at a quarter (her fading shadow's tip) over the same pixels, in either order
  const solid: Shadow = { spans: [{ x: 0, y: 0, w: 6 }], minX: 0, maxX: 5, height: 1, contact: [], base: -1, z: [0] };
  const faint: Shadow = { spans: [{ x: 0, y: 0, w: 6 }], minX: 0, maxX: 5, height: 1, contact: [], base: -1, z: [0], a: [0.25] };
  test('a run laid at a share never lightens a solid one under it', () => {
    for (const order of [[solid, faint], [faint, solid]]) {
      const out = new BandPainter().paint(order.map((shadow) => ({ x: 2, y: 2, shadow })), 10, 5, 0, true);
      expect(out[2 * 10 + 4]).toBe(1);
    }
  });
});

describe('a round stone casts from its own curved foot (#1204, the boulders)', () => {
  // a disc 33 px across: its lowest row is short, and its foot climbs to the sides
  const D = 33;
  const disc = maskOfAlpha(Uint8Array.from({ length: D * D }, (_, i) => (Math.hypot((i % D) - 16, Math.floor(i / D) - 16) <= 16.2 ? 1 : 0)), D, D);
  const evening = sunAt(SUN_TODAY, 17 * 60 + 30);
  const lowest = (s: Shadow): Map<number, number> => {
    const m = new Map<number, number>();
    for (const sp of s.spans) for (let x = sp.x; x < sp.x + sp.w; x++) m.set(x, Math.max(m.get(x) ?? -Infinity, sp.y));
    return m;
  };
  const bottomOf = (x: number): number => Math.max(...disc.rows.map((row, y) => (row.some(([a, b]) => x >= a && x <= b) ? y : -1)));

  test('the lower edge of its shade climbs with the foot, where a standing thing\'s lies along its lowest row', () => {
    const round = lowest(shadowOf(disc, evening, 'round'));
    const standing = lowest(shadowOf(disc, evening));
    // under the stone's own columns, from its middle to the side the shade falls on
    expect(standing.get(20)! - standing.get(27)!).toBeLessThanOrEqual(1);
    expect(round.get(20)!).toBeGreaterThan(round.get(24)!);
    expect(round.get(24)!).toBeGreaterThan(round.get(27)!);
    expect(round.get(20)! - round.get(27)!).toBeGreaterThanOrEqual(3);
  });

  test('no gap is left between the foot and the seam under it, and the seam is dark at the foot', () => {
    const s = shadowOf(disc, evening, 'round');
    const rows = Math.round(D * ROUND.seam);
    expect(rows).toBeGreaterThan(0);
    for (const x of [8, 12, 16, 20, 24]) {
      for (let k = 1; k <= rows; k++) {
        const at = s.spans.findIndex((sp, i) => sp.y === bottomOf(x) - disc.feet + k && x >= sp.x && x < sp.x + sp.w && (k > 1 || bandOf(s.z![i]!) === 0));
        expect(at, `column ${x}, ${k} under the foot`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test('a night pool\'s soft sun leaves its contact and seam to the pool, and with the sun down it casts nothing', () => {
    const soft = shadowOf(disc, { up: true, sx: 0.9, sy: 0, length: 0.9, alpha: 0.5, thick: 4, soft: true }, 'round');
    expect(soft.spans.length).toBeGreaterThan(0);
    expect(soft.z!.every((z) => bandOf(z) >= 2)).toBe(true);
    expect(shadowOf(disc, sunAt(SUN_TODAY, 23 * 60), 'round').spans).toHaveLength(0);
  });
});

describe('a tree on its roots casts from where each root lies (the owner 24.12: the oaks float)', () => {
  // a crown of 30 px, a trunk of 8, and two roots: the front one in the middle ends on row 39, the side ones on row 33
  const W = 40;
  const oak = maskOfAlpha(
    Uint8Array.from({ length: W * 40 }, (_, i) => {
      const x = i % W, y = Math.floor(i / W);
      if (y < 14) return x >= 5 && x < 35 ? 1 : 0;
      if (y < 28) return x >= 16 && x < 24 ? 1 : 0;
      if (y < 34) return x >= 8 && x < 32 ? 1 : 0;
      return x >= 17 && x < 22 ? 1 : 0;
    }), W, 40);
  /** the lowest row a column's shade reaches, of what is thrown from no higher than `near` */
  const lowestAt = (s: Shadow, x: number, near: number): number => Math.max(...s.spans.filter((sp, i) => s.z![i]! <= near && x >= sp.x && x < sp.x + sp.w).map((sp) => sp.y));

  test.each([12 * 60, 17 * 60 + 30])('at minute %i the shade of a side root lies at that root, not on the row of the front one', (minute) => {
    const sun = sunAt(SUN_TODAY, minute);
    // the front root's row is 0, the side roots end six rows over it
    expect(lowestAt(shadowOf(oak, sun, 'rooted'), 28, 3)).toBe(-6);
    expect(lowestAt(shadowOf(oak, sun, 'rooted'), 19, 3)).toBe(0);
    expect(lowestAt(shadowOf(oak, sun), 28, 12)).toBeGreaterThan(-6);
  });

  test.each([{ soft: true }, { bare: true }])('%o leaves out the contact alone, so the shade of the roots stays on the tree', (kind) => {
    const sun = { ...sunAt(SUN_TODAY, 17 * 60 + 30), ...kind };
    const s = shadowOf(oak, sun, 'rooted');
    // the side roots are 6 px high: what stands over the contact band still casts, right behind the root, and no nearer row is lost with it
    const roots = s.spans.filter((sp) => sp.y > -14);
    expect(roots.length).toBeGreaterThan(0);
    const contact = shadowOf(oak, sunAt(SUN_TODAY, 17 * 60 + 30), 'rooted');
    const shut = contact.spans.filter((_, i) => contact.z![i]! <= FALLOFF.bands[0].to).length;
    expect(s.spans.length).toBe(contact.spans.length - shut);
  });

  test('the crown casts as a standing thing\'s does', () => {
    const sun = sunAt(SUN_TODAY, 10 * 60);
    const far = (s: Shadow): string[] => s.spans.filter((_, i) => s.z![i]! >= 26).map((sp) => `${sp.x},${sp.y},${sp.w}`);
    expect(far(shadowOf(oak, sun, 'rooted'))).toEqual(far(shadowOf(oak, sun)));
  });
});
