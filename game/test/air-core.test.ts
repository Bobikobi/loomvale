/**
 * The painted page's smooth air (track #1307), the pure half: a piece flies over one ground row, moves by fractions of a pixel, and each kind
 * keeps the classic door's rate and cap. Its colours are steps of the shared ramps.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../../tools/src/load';

import { FIGURE_ART_H, PAINTED_SCREEN_PX_PER_ART_PX } from '../src/contact';
import * as air from '../src/air-core';
import type { AirSpec } from '../src/air-core';
import { nightAt } from '../src/light';
import { AirFlight, BODY_MAX_SHARE, BUTTERFLY_REST_DARKNESS, FIREFLY_DARKNESS, FLY_MAX_SHARE, HAZE_MOTE, bothEndsLit, birth, BUTTERFLY, bodyAt, LEAF, CAMP_EMBER, CAMP_SMOKE, campAir, CHIMNEY_SMOKE, chimneyAir, smokeChimney, DUST, duskShade, EMBER, fireAir, FLY, GLINT, glintAir, MOTE, pieceAt, pieceColumn, POP, rise, shaftSpot, SMOKE, SPECK_PX, THREAD_SMOKE, type FireNow } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { seeded } from '../src/flicker';
import { AIR_PREFIX } from '../src/idle-air';
import { RAMPS } from '../src/light';

const FULL = ambientOf({ motion: true, motionFull: true });

describe('the kinds', () => {
  test('wear the smooth air prefix and take their colours from the shared ramps', () => {
    const steps = new Set(RAMPS.flat());
    for (const spec of [MOTE, HAZE_MOTE, DUST, FLY, SMOKE, CAMP_SMOKE, CHIMNEY_SMOKE, EMBER, CAMP_EMBER, POP, GLINT]) {
      expect(spec.key.startsWith(AIR_PREFIX)).toBe(true);
      const { ink, heart, sheen, rays } = spec.glow;
      for (const c of [...ink, ...(heart ? [heart.ink] : []), ...[sheen, rays, spec.dusk?.tint].filter((c) => c !== undefined), ...(spec.tints ?? [])]) expect(steps.has(c)).toBe(true);
    }
  });

  test('keep the dust apart from the firefly: a speck laid over, many, and only inside the shaft', () => {
    expect(DUST.glow.add).toBe(false);
    // a firefly is 4.5 art px, dust a single pixel: dust keeps a real margin under it, beside the other things that tell them apart
    expect(DUST.glow.across).toBeLessThanOrEqual(FLY.glow.across * 0.65);
    expect(DUST.glow.heart).toBeUndefined();
    expect(DUST.lit).toBe(false);
    expect(DUST.crowd).toBeGreaterThan(1);
    const rng = seeded(4);
    for (let i = 0; i < 200; i++) {
      const [x, y] = shaftSpot(rng, [0, 0, 100, 100], 16);
      expect(Math.abs(x - y) / Math.SQRT2).toBeLessThanOrEqual(8);
    }
  });

  test('hold the widest glow of a firefly to a tenth of the figure\'s height, so it cannot grow back (the owner, 19.12: it was a quarter, as wide as a head)', () => {
    // the widest a glow gets: its baked width, times its size at birth, times how many times that it is at the end of its life
    const widest = FLY.glow.across * (FLY.size ?? 1) * Math.max(1, FLY.grow ?? 1);
    expect(widest).toBeLessThanOrEqual(FIGURE_ART_H * FLY_MAX_SHARE);
    // a small light still reads as one: a white heart of two screen px in its own middle
    expect(FLY.glow.heart!.across * PAINTED_SCREEN_PX_PER_ART_PX).toBeCloseTo(2, 5);
    expect(FLY.glow.add).toBe(true);
  });

  test('every flying body of the air is held to a share of the player\'s drawn height, read from contact.ts (the owner, 19.12: "a giant butterfly"; fireflies, motes, dust, glints and birds are not bodies of the air and are outside it)', () => {
    // every export that is a kit sprite flown over the world (a `ref` and a `cell`), so a body added later is caught here
    const bodies = Object.entries(air).filter(([, v]) => typeof v === 'object' && v !== null && 'ref' in v && 'cell' in v) as [string, air.BodySpec][];
    expect(bodies.map(([name]) => name).sort()).toEqual(['BUTTERFLY', 'LEAF']);
    for (const [name, spec] of bodies) {
      const wide = Math.max(...spec.cell);
      expect(wide / FIGURE_ART_H, `${name} is ${wide} art px against her ${FIGURE_ART_H}`).toBeLessThanOrEqual(BODY_MAX_SHARE);
    }
    // the owner's pick: the butterfly 9 art px wide (it was 24), the leaf 7 (it was 16); the kit schema's cell is at least 8 x 8, so the sheets carry a clear margin round the drawing
    expect([BUTTERFLY.cell[0], LEAF.cell[0]]).toEqual([9, 8]);
  });

  test('nothing drawn by day gives off light or has a halo: the day\'s motes and dust are specks laid over the ground, one canvas pixel, two at most (the owner, 19.12: "fireflies by day"; 28.12: "the smallest possible")', () => {
    // the kinds that may give light: the night's firefly, a fire's own sparks, and the quest marker's glints (a sign the player has to find, not a creature)
    const LIGHT = new Set<unknown>([FLY, EMBER, CAMP_EMBER, POP, GLINT]);
    const specs = Object.values(air).filter((v): v is AirSpec => typeof v === 'object' && v !== null && 'glow' in v && 'life' in v);
    expect(specs.length).toBeGreaterThanOrEqual(10);
    for (const spec of specs) {
      if (LIGHT.has(spec)) continue;
      expect(spec.glow.add, spec.key).toBe(false);
      expect(spec.lit, spec.key).toBe(false);
      expect(spec.glow.heart, spec.key).toBeUndefined();
      expect(spec.glow.rays, spec.key).toBeUndefined();
    }
    expect(SPECK_PX).toBeLessThanOrEqual(2);
    for (const spec of [MOTE, HAZE_MOTE, DUST]) {
      // a hard square, no soft round edge (painted-air.test.ts holds what is drawn)
      expect(spec.glow.pixel, spec.key).toBe(true);
      expect(spec.glow.across * PAINTED_SCREEN_PX_PER_ART_PX, spec.key).toBeLessThanOrEqual(SPECK_PX + 0.0001);
    }
    // and the night's glows are the only ones the engine takes for light: the firefly alone of the ambient kinds
    expect([MOTE, DUST, FLY].filter((k) => k.lit)).toEqual([FLY]);
  });

  test('no firefly is born while the hour is light: they begin at the darkness of 0.77, which is 20:33 in the evening, never in daylight', () => {
    // the air gives fireflies (and takes the motes) from FIREFLY_DARKNESS on; walk the whole day by the game's own darkness
    const out: number[] = [];
    for (let minute = 0; minute < 1440; minute++) if (nightAt(minute) >= FIREFLY_DARKNESS) out.push(minute);
    const evening = out.find((m) => m > 12 * 60)!;
    const dawn = Math.max(...out.filter((m) => m < 12 * 60));
    expect(evening).toBe(20 * 60 + 33);
    expect(nightAt(evening - 1)).toBeLessThan(FIREFLY_DARKNESS);
    for (let minute = dawn + 1; minute < evening; minute++) expect(nightAt(minute)).toBeLessThan(FIREFLY_DARKNESS);
    // the wired rule is the same constant (painted.ts hands the air `night: darkness >= FIREFLY_DARKNESS`)
    expect(readFileSync(join(REPO_ROOT, 'game/src/painted.ts'), 'utf8')).toContain('night: w.darkness >= FIREFLY_DARKNESS');
  });

  test('a butterfly rests before dusk: over a whole day no minute can birth both a butterfly and a firefly', () => {
    expect(BUTTERFLY.restDarkness).toBe(BUTTERFLY_REST_DARKNESS);
    expect(BUTTERFLY_REST_DARKNESS).toBeLessThan(FIREFLY_DARKNESS);
    for (let minute = 0; minute < 1440; minute++) {
      const d = nightAt(minute);
      const butterfly = d < BUTTERFLY_REST_DARKNESS;
      const firefly = d >= FIREFLY_DARKNESS;
      expect(butterfly && firefly).toBe(false);
    }
    // the wired rule: the air's body step reads restDarkness
    expect(readFileSync(join(REPO_ROOT, 'game/src/painted-air.ts'), 'utf8')).toContain('spec.restDarkness !== undefined && darkness >= spec.restDarkness');
  });

  test('only the firefly gives light of its own', () => {
    expect([MOTE.lit, DUST.lit, FLY.lit]).toEqual([false, false, true]);
  });
});

describe('a piece', () => {
  test('keeps its ground row, under where it was born, for its whole life', () => {
    const rng = seeded(1);
    const p = birth(rng, MOTE, 100, 50, 0);
    expect(p.ground - p.y).toBeGreaterThanOrEqual(MOTE.lift[0]);
    expect(p.ground - p.y).toBeLessThanOrEqual(MOTE.lift[1]);
  });

  test('moves by fractions of a pixel and ends with its life', () => {
    const p = { born: 0, life: 4000, x: 10, y: 20, vx: 1, vy: -2, ground: 30 };
    expect(pieceAt(p, MOTE, 100)).toMatchObject({ x: 10.1, y: 19.8 });
    expect(pieceAt(p, MOTE, 2000)?.alpha).toBeCloseTo(0.9);
    expect(pieceAt(p, MOTE, 4000)).toBeUndefined();
  });
});

describe('a flight', () => {
  test('births one piece each period and never more than the cap', () => {
    const flight = new AirFlight(FLY, FULL.flies, seeded(2));
    const alive = (now: number) => flight.slots.filter((p) => p && now - p.born < p.life).length;
    flight.step(0, true, () => [0, 0]);
    flight.step(FULL.flies.every - 1, true, () => [0, 0]);
    expect(alive(FULL.flies.every - 1)).toBe(1);
    let most = 0;
    for (let now = 0; now < 60_000; now += 16) {
      flight.step(now, true, () => [0, 0]);
      most = Math.max(most, alive(now));
    }
    expect(most).toBeLessThanOrEqual(FULL.flies.cap);
    expect(most).toBeGreaterThan(1);
    expect(flight.slots.length).toBeLessThanOrEqual(FULL.flies.cap);
  });

  test('that stops emitting lets its pieces live out and births none', () => {
    const flight = new AirFlight(MOTE, FULL.motes, seeded(3));
    flight.step(0, true, () => [0, 0]);
    flight.step(1000, false, () => [0, 0]);
    expect(flight.slots.filter(Boolean)).toHaveLength(1);
    flight.step(MOTE.life[1] + 1, false, () => [0, 0]);
    // a place that gives none (a speck of the haze over a shaded ground) takes its turn and puts nothing in the air
    const none = new AirFlight(HAZE_MOTE, FULL.motes, seeded(3));
    none.step(0, true, () => undefined);
    expect(none.slots.filter(Boolean)).toHaveLength(0);
    expect(flight.slots.filter(Boolean)).toHaveLength(0);
  });
});

describe('a covering piece that sways', () => {
  test('is read through the padding of its wind frame, both ways round', () => {
    // a piece 10 wide leaning up to 3: its frame is 16, three columns of nothing on each side
    expect(pieceColumn(3, 16, 10, false)).toBe(0);
    expect(pieceColumn(12, 16, 10, false)).toBe(9);
    expect(pieceColumn(12, 16, 10, true)).toBe(0);
    for (const lx of [0, 2, 13, 15]) expect(pieceColumn(lx, 16, 10, false)).toBeUndefined();
    // a still piece's frame is its own width
    expect(pieceColumn(4, 10, 10, false)).toBe(4);
    expect(pieceColumn(4, 10, 10, true)).toBe(5);
  });
});

describe('what rises from a source', () => {
  const amb = { fireSmoke: 6, fireEmbers: 10, campEmbers: 12 };
  const fire: FireNow = { id: 'core/elder-hearth', x: 100, y: 200, smokes: true, sparks: true, emberEvery: 300, lean: 0, popSeq: 2, popN: 3 };

  test('keeps the source\'s ground row wherever it was born and however far it rises', () => {
    const rng = seeded(7);
    for (let i = 0; i < 100; i++) expect(rise(rng, EMBER, 100, 194, 200, 0).ground).toBe(200);
  });

  test('a fire sends smoke, embers and its pops from the classic door\'s points over its own row', () => {
    const [smoke, embers, pop] = fireAir(fire, amb);
    expect([smoke!.spec, embers!.spec, pop!.spec]).toEqual([SMOKE, EMBER, POP]);
    expect([smoke!.y, embers!.y, pop!.y]).toEqual([190.4375, 195.21875, 194.421875]); // 12, 6 and 7 at FIRE_SHARE, the 51 px ring's share of the old 64
    expect(new Set([smoke!.ground, embers!.ground, pop!.ground])).toEqual(new Set([200]));
    expect([smoke!.emitting, embers!.emitting]).toEqual([true, true]);
    expect(pop!.burst).toEqual({ seq: 2, n: 3 });
    const out = fireAir({ ...fire, smokes: false, sparks: false }, amb);
    expect(out.map((s) => s.emitting)).toEqual([false, false, false]);
  });

  test('the camp fire\'s smoke is the tended fire\'s, thinner and fainter', () => {
    const [smoke, embers] = campAir('core/campfire', 50, 80, amb);
    const [tended] = fireAir(fire, amb);
    expect(smoke!.spec.key).toBe(tended!.spec.key);
    expect(smoke!.rate.cap).toBeLessThan(tended!.rate.cap);
    expect(smoke!.rate.every).toBeGreaterThan(tended!.rate.every);
    expect(Math.max(...smoke!.spec.alpha)).toBeLessThan(Math.max(...tended!.spec.alpha));
    expect(smoke!.spec.size!).toBeLessThan(1);
    expect([smoke!.ground, embers!.ground]).toEqual([80, 80]);
    expect(embers!.spec).toBe(CAMP_EMBER);
  });

  test('a glint and a chimney stand over their own rows', () => {
    expect(glintAir(10, 20, 48, 6)).toMatchObject({ spec: GLINT, y: 20, ground: 48 });
    const chimney = chimneyAir(10, 20, 90, 10);
    expect(chimney).toMatchObject({ spec: CHIMNEY_SMOKE, y: 20, ground: 90 });
    // its house asleep: thinner, then no new puff
    smokeChimney(chimney, 0.5);
    expect(chimney).toMatchObject({ gain: 0.5, emitting: true });
    smokeChimney(chimney, 0);
    expect(chimney).toMatchObject({ gain: 0, emitting: false });
  });

  test('a thinner chimney keeps the dry cadence and puff cap', () => {
    const chimney = chimneyAir(10, 20, 90, 10);
    const dryRate = { ...chimney.rate };
    smokeChimney(chimney, 0.67);
    expect(chimney).toMatchObject({ gain: 0.67, emitting: true, rate: dryRate });
  });

  test('smoke grows and rises, a popped spark falls back', () => {
    const rng = seeded(3);
    const puff = rise(rng, SMOKE, 0, 0, 10, 0);
    const early = pieceAt(puff, SMOKE, 100)!;
    const late = pieceAt(puff, SMOKE, puff.life - 1)!;
    expect(late.scale).toBeGreaterThan(early.scale * 2);
    expect(late.y).toBeLessThan(early.y);
    const spark = { born: 0, life: 1000, x: 0, y: 0, vx: 0, vy: -10, ground: 10 };
    expect(pieceAt(spark, POP, 900)!.y).toBeGreaterThan(pieceAt(spark, POP, 250)!.y);
  });

  test('a burst comes all at once, past the cap, and lives out', () => {
    const flight = new AirFlight(POP, { every: 0, cap: 0 }, seeded(5));
    flight.step(0, false, () => [0, 0, 0]);
    expect(flight.alive(0)).toBe(false);
    flight.burst(10, 3, () => [0, 0, 0]);
    expect(flight.slots.filter(Boolean)).toHaveLength(3);
    expect(flight.alive(11)).toBe(true);
    expect(flight.alive(5000)).toBe(false);
  });
});

describe('smoke takes the night', () => {
  test('nothing by day, all of it once the shade is deep, and no step on the way', () => {
    const dusk = SMOKE.dusk!;
    expect(duskShade(dusk, 0.15)).toEqual({ tint: 0xffffff, alpha: 1 });
    expect(duskShade(dusk, 0.5)).toEqual({ tint: dusk.tint, alpha: dusk.alpha });
    expect(duskShade(dusk, 0.9)).toEqual(duskShade(dusk, 0.5));
    for (let d = 0; d < 0.7; d += 0.005) expect(Math.abs(duskShade(dusk, d + 0.005).alpha - duskShade(dusk, d).alpha)).toBeLessThan(0.01);
  });
});

describe('the bodies: a leaf and a butterfly', () => {
  // the game's texture key of a kit sprite is the kit's id, a colon and the sprite's name: a bare name finds no texture and nothing is ever born
  test('their refs are the texture keys of sprites of the core kit, the size and frame count the spec cuts', () => {
    const kit = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'kit', 'core', 'kit.json'), 'utf8')) as { id: string; kit: { sprites: Record<string, { w: number; h: number; frames?: number }> } };
    for (const spec of [LEAF, BUTTERFLY]) {
      const [id, name] = spec.ref.split(':');
      expect(id).toBe(kit.id);
      const sprite = kit.kit.sprites[name!]!;
      expect([sprite.w, sprite.h, sprite.frames ?? 1]).toEqual([spec.cell[0], spec.cell[1], spec.frames]);
    }
  });

  const born = (spec: typeof LEAF, seed = 3, at = 1234) => birth(seeded(seed), spec, 50, 40, at);

  test('keep the classic door\'s flight and its rate and cap, and are drawn from kit sprites, not baked glows', () => {
    expect(LEAF.ref).toBe('core/base-kit:props/air_leaf');
    expect(BUTTERFLY.ref).toBe('core/base-kit:props/air_butterfly');
    expect(LEAF.zone).toBe('grove');
    expect(BUTTERFLY.zone).toBe('meadow');
    expect(BUTTERFLY.day).toBe(true);
    expect(LEAF.day).toBe(false);
    expect(FULL.leaves).toEqual({ every: 600, cap: 10 });
    expect(FULL.butterflies).toEqual({ every: 900, cap: 6 });
    expect(LEAF.key.startsWith(AIR_PREFIX)).toBe(true);
    expect(BUTTERFLY.key.startsWith(AIR_PREFIX)).toBe(true);
  });

  test('a leaf falls, and turns through the poses of its sheet, the fourth the second turned over', () => {
    const p = born(LEAF);
    const seen = new Set<string>();
    for (let ms = 0; ms < p.life; ms += 20) {
      const at = bodyAt(p, LEAF, p.born + ms)!;
      expect(at.frame).toBeGreaterThanOrEqual(0);
      expect(at.frame).toBeLessThan(LEAF.frames);
      seen.add(`${at.frame}${at.flip ? 'f' : ''}`);
    }
    expect([...seen].sort()).toEqual(['0', '1', '1f', '2']);
    expect(bodyAt(p, LEAF, p.born + p.life - 1)!.y).toBeGreaterThan(bodyAt(p, LEAF, p.born + 1)!.y);
  });

  test('a butterfly beats its wings between full width and its narrowest, on one frame', () => {
    const p = born(BUTTERFLY, 5);
    let lo = 1;
    let hi = 0;
    for (let ms = 0; ms < 1000; ms += 5) {
      const at = bodyAt(p, BUTTERFLY, p.born + ms)!;
      expect(at.frame).toBe(0);
      lo = Math.min(lo, at.wide);
      hi = Math.max(hi, at.wide);
    }
    expect(lo).toBeGreaterThanOrEqual(BUTTERFLY.flap!.min - 1e-9);
    expect(lo).toBeLessThan(BUTTERFLY.flap!.min + 0.05);
    expect(hi).toBeGreaterThan(0.95);
    expect(hi).toBeLessThanOrEqual(1);
  });

  test('a butterfly bobs about its path by no more than its amplitude', () => {
    const p = born(BUTTERFLY, 7);
    for (let ms = 1; ms < p.life; ms += 37) {
      const at = bodyAt(p, BUTTERFLY, p.born + ms)!;
      const line = pieceAt(p, BUTTERFLY, p.born + ms)!;
      expect(Math.abs(at.y - line.y)).toBeLessThanOrEqual(BUTTERFLY.bob!.amp + 1e-9);
      expect(at.x).toBe(line.x);
    }
  });

  test('are gone when their life is over, and have no frame before they are born', () => {
    const p = born(LEAF);
    expect(bodyAt(p, LEAF, p.born + p.life)).toBeUndefined();
    expect(bodyAt(p, LEAF, p.born - 1)).toBeUndefined();
  });

  test('two pieces born at different moments do not flap or turn in step', () => {
    const a = born(BUTTERFLY, 1, 1000);
    const b = born(BUTTERFLY, 1, 1333);
    expect(bodyAt(a, BUTTERFLY, a.born + 100)!.wide).not.toBeCloseTo(bodyAt(b, BUTTERFLY, b.born + 100)!.wide, 3);
  });
});

describe('a speck of the haze', () => {
  test('is born only where both ends of its way are lit, and a turn that finds none gives none', () => {
    const shaded = (x: number): boolean => x > 100;
    const p = { born: 0, life: 5000, x: 95, y: 0, vx: 2, vy: -4, ground: 10 };
    expect(bothEndsLit(p, shaded)).toBe(false);
    expect(bothEndsLit({ ...p, vx: -2 }, shaded)).toBe(true);
    expect(bothEndsLit({ ...p, x: 101, vx: -2 }, shaded)).toBe(false);
    const none = new AirFlight(HAZE_MOTE, { every: 10, cap: 5 }, seeded(1), () => false);
    for (let t = 0; t < 200; t += 10) none.step(t, true, () => [0, 0]);
    expect(none.alive(200)).toBe(false);
  });
});

describe('the thread over an ended fire', () => {
  test('is born on the ring, holds at most six puffs that touch, and keeps its look when the fire is lit again', () => {
    const [smoke] = fireAir({ id: 'f', x: 0, y: 100, smokes: true, sparks: false, lean: 0, emberEvery: 800, popSeq: 0, popN: 0 }, { fireSmoke: 6, fireEmbers: 4 });
    const rate = { every: 650, cap: 6, look: THREAD_SMOKE };
    const flight = new AirFlight(SMOKE, rate, () => 0.5);
    for (let t = 0; t <= 8000; t += 50) flight.step(t, true, () => [smoke!.x, smoke!.y, smoke!.ground], 0);
    const alive = flight.slots.filter((p) => p && 8000 - p.born < p.life).map((p) => pieceAt(p!, p!.look!, 8000)!);
    expect(alive.length).toBeLessThanOrEqual(6);
    const ys = alive.map((p) => p.y).sort((a, b) => b - a);
    expect(ys[0]).toBeGreaterThan(100 - 5 - 7);
    for (let i = 1; i < ys.length; i++) expect(ys[i - 1]! - ys[i]!).toBeLessThan(SMOKE.glow.across * 0.6);
    rate.look = undefined as never;
    expect(flight.slots.find((p) => p)!.look).toBe(THREAD_SMOKE);
  });
});
