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
import { AirFlight, BODY_MAX_SHARE, BUTTERFLY_REST_DARKNESS, FIREFLY_DARKNESS, FLY_MAX_SHARE, birth, BUTTERFLY, bodyAt, LEAF, CAMP_EMBER, CAMP_SMOKE, campAir, CHIMNEY_SMOKE, chimneyAir, smokeChimney, duskShade, EMBER, fireAir, FLY, pieceAt, pieceColumn, POP, rise, SMOKE, type FireNow, flyInto } from '../src/air-core';
import { ambientOf } from '../src/ambient';
import { seeded } from '../src/flicker';
import { AIR_PREFIX } from '../src/idle-air';
import { RAMPS } from '../src/light';

const FULL = ambientOf({ motion: true, motionFull: true });

describe('opacity across a life', () => {
  test('keys are spread evenly and clamped at the ends', () => {
    expect(air.across([1, 0.5, 0], 0)).toBe(1);
    expect(air.across([1, 0.5, 0], 0.5)).toBe(0.5);
    expect(air.across([1, 0.5, 0], 0.75)).toBe(0.25);
    expect(air.across([1, 0.5, 0], 2)).toBe(0);
    expect(air.across([0.4], 0.3)).toBe(0.4);
  });
});

describe('the kinds', () => {
  test('wear the smooth air prefix and take their colours from the shared ramps', () => {
    const steps = new Set(RAMPS.flat());
    for (const spec of [FLY, SMOKE, CAMP_SMOKE, CHIMNEY_SMOKE, EMBER, CAMP_EMBER, POP]) {
      expect(spec.key.startsWith(AIR_PREFIX)).toBe(true);
      const { ink, heart, sheen } = spec.glow;
      for (const c of [...ink, ...(heart ? [heart.ink] : []), ...[sheen, spec.dusk?.tint].filter((c) => c !== undefined), ...(spec.tints ?? [])]) expect(steps.has(c)).toBe(true);
    }
  });

  test('hold the widest glow of a firefly to four percent of the figure\'s height', () => {
    // the widest a glow gets: its baked width, times its size at birth, times how many times that it is at the end of its life
    const widest = FLY.glow.across * (FLY.size ?? 1) * Math.max(1, FLY.grow ?? 1);
    expect(widest).toBeLessThanOrEqual(FIGURE_ART_H * FLY_MAX_SHARE);
    expect(FLY.glow.across).toBe(2);
    expect(FLY_MAX_SHARE).toBe(0.04);
    expect(FLY.glow.heart!.across * PAINTED_SCREEN_PX_PER_ART_PX).toBeCloseTo(1, 5);
    expect(FLY.glow.add).toBe(true);
    expect(FLY.lit).toBe(true);
  });

  test('every flying body of the air is held to a share of the player\'s drawn height, read from contact.ts (the owner, 19.12: "a giant butterfly"; fireflies and birds are not bodies of the air and are outside it)', () => {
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

  test('only fireflies and sparks from a fire may give light', () => {
    // the kinds that may give light: the night's firefly and a fire's own sparks
    const LIGHT = new Set<unknown>([FLY, EMBER, CAMP_EMBER, POP]);
    const specs = Object.values(air).filter((v): v is AirSpec => typeof v === 'object' && v !== null && 'glow' in v && 'life' in v);
    expect(specs.length).toBeGreaterThanOrEqual(7);
    for (const spec of specs) {
      if (LIGHT.has(spec)) continue;
      expect(spec.glow.add, spec.key).toBe(false);
      expect(spec.lit, spec.key).toBe(false);
      expect(spec.glow.heart, spec.key).toBeUndefined();
    }
  });

  test('no firefly is born while the hour is light: they begin at the darkness of 0.77, which is 20:33 in the evening, never in daylight', () => {
    // the air gives fireflies from FIREFLY_DARKNESS on; walk the whole day by the game's own darkness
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
});

describe('a piece', () => {
  test('keeps its ground row, under where it was born, for its whole life', () => {
    const rng = seeded(1);
    const p = birth(rng, SMOKE, 100, 50, 0);
    expect(p.ground - p.y).toBeGreaterThanOrEqual(SMOKE.lift[0]);
    expect(p.ground - p.y).toBeLessThanOrEqual(SMOKE.lift[1]);
  });

  test('moves by fractions of a pixel and ends with its life', () => {
    const p = { born: 0, life: 4000, x: 10, y: 20, vx: 1, vy: -2, ground: 30 };
    const spec = { ...FLY, alpha: [0, 1, 0.2, 1, 0] };
    expect(pieceAt(p, spec, 100)).toMatchObject({ x: 10.1, y: 19.8 });
    expect(pieceAt(p, spec, 2000)?.alpha).toBeCloseTo(0.2);
    expect(pieceAt(p, spec, 4000)).toBeUndefined();
  });
});

describe('firefly flight', () => {
  const sample = () => ({ x: 0, y: 0, ground: 0, alpha: 0 });

  test('curves smoothly and rises on brief, unsynchronised flashes with dark ends', () => {
    const beats = new Set<number>();
    for (let seed = 0; seed < 12; seed++) {
      const p = birth(seeded(seed), FLY, 100, 50, 0);
      const out = sample();
      air.flyInto(out, p, 0);
      const starts: number[] = [];
      let lit = 0, vx = 0, vy = 0, slow = Infinity, fast = 0;
      for (let t = 16; t < p.life; t += 16) {
        const { x, y, alpha, ground } = out;
        air.flyInto(out, p, t);
        const dx = (out.x - x) / 0.016, dy = (out.y - y) / 0.016;
        const speed = Math.hypot(dx, dy);
        slow = Math.min(slow, speed);
        fast = Math.max(fast, speed);
        expect(speed).toBeLessThan(13);
        if (t > 16) expect(Math.hypot(dx - vx, dy - vy)).toBeLessThan(1);
        if (alpha > 0.1 && out.alpha > 0.1) expect(out.ground - out.y).toBeGreaterThanOrEqual(ground - y - 0.02);
        if (!alpha && out.alpha) starts.push(t);
        if (out.alpha) lit += 16;
        if (t < 500 || t > p.life - 500) expect(out.alpha).toBe(0);
        vx = dx;
        vy = dy;
      }
      expect(slow).toBeLessThan(3);
      expect(fast).toBeGreaterThan(4);
      expect(starts.length).toBeGreaterThanOrEqual(3);
      expect(starts.length).toBeLessThanOrEqual(5);
      for (let i = 1; i < starts.length; i++) {
        expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(4000 - 16);
        expect(starts[i]! - starts[i - 1]!).toBeLessThanOrEqual(6000 + 16);
      }
      expect(lit / p.life).toBeGreaterThan(0.1);
      expect(lit / p.life).toBeLessThan(0.3);
      beats.add(starts[0]!);
    }
    expect(beats.size).toBeGreaterThan(8);
  });

  test('a nearby low fly can answer once with a weak flash after a delay', () => {
    const caller = birth(seeded(2), FLY, 40, 30, 0);
    const responder = birth(seeded(3), FLY, 43, 30, 0);
    Object.assign(caller.fly!, { first: 1800, phase: 0, startSin: 0, startCos: 1 });
    Object.assign(responder.fly!, { first: 700, beat: 5000 });
    responder.y = 27;
    const out = sample();
    air.flyInto(out, caller, 2000, undefined, undefined, [caller, responder]);
    expect(responder.fly!.reply).toBe(3000);
    air.flyInto(out, responder, 2900);
    expect(out.alpha).toBe(0);
    air.flyInto(out, responder, 3200);
    expect(out.alpha).toBeCloseTo(0.3);
  });

  test('a passing body dims a flash and the fly veers smoothly away', () => {
    const p = birth(seeded(3), FLY, 100, 50, 0);
    const untouched = birth(seeded(3), FLY, 100, 50, 0);
    const base = sample(), moved = sample();
    const flash = p.fly!.first + 200;
    air.flyInto(base, untouched, flash);
    expect(base.alpha).toBeGreaterThan(0.9);
    air.flyInto(moved, p, flash, undefined, { x: base.x - 2, y: base.ground });
    expect(moved.alpha).toBe(0);
    expect(moved.x).toBeCloseTo(base.x);
    air.flyInto(base, untouched, flash + 900);
    air.flyInto(moved, p, flash + 900);
    expect(moved.x - base.x).toBeGreaterThan(1);
    air.flyInto(base, untouched, flash + 2000);
    air.flyInto(moved, p, flash + 2000);
    expect(moved.x).toBeCloseTo(base.x);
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
    const flight = new AirFlight(FLY, FULL.flies, seeded(3));
    flight.step(0, true, () => [0, 0]);
    flight.step(1000, false, () => [0, 0]);
    expect(flight.slots.filter(Boolean)).toHaveLength(1);
    flight.step(FLY.life[1] + 1, false, () => [0, 0]);
    // a place that gives none (a source outside the view) takes its turn and puts nothing in the air
    const none = new AirFlight(FLY, FULL.flies, seeded(3));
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

  test('a chimney stands over its own row', () => {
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

describe('what a firefly looks like beside a leaf', () => {
  test('its lit stroke climbs, at least two world px, and never falls', () => {
    for (let seed = 0; seed < 12; seed++) {
      const p = birth(seeded(seed), FLY, 100, 50, 0), out = { x: 0, y: 0, ground: 0, alpha: 0 };
      const at = (t: number): number => { air.flyInto(out, p, t); return out.ground - out.y; };
      const from = at(p.fly!.first + 100), to = at(p.fly!.first + 1000);
      expect(to - from).toBeGreaterThan(2);
    }
  });
  test('a leaf is seen by the ground\'s light: as drawn at noon, dark by night', () => {
    expect(air.hourTint([1.1, 1, 1])).toBe(0xffffff);
    const night = air.hourTint([0.2, 0.25, 0.3]);
    expect([night >> 16, (night >> 8) & 255, night & 255]).toEqual([51, 64, 77]);
  });
});

describe('fireflies and the wind', () => {
  // the share of a night's moments in which one firefly is alight, over 300 of them
  const alight = (strength: number): number => {
    let seed = 7, lit = 0, asked = 0;
    const rng = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const out = { x: 0, y: 0, ground: 0, alpha: 0 };
    for (let i = 0; i < 300; i++) {
      const p = birth(rng, FLY, 0, 0, 0);
      for (let t = 0; t < p.life; t += 100, asked++) {
        flyInto(out, p, t, { x: 0, y: 0, strength });
        if (out.alpha > 0.3) lit++;
      }
    }
    return lit / asked;
  };
  test('an ordinary valley night keeps nearly all, a windy one some, a storm none', () => {
    const calm = alight(0);
    expect(alight(0.63) / calm).toBeGreaterThan(0.9);
    expect(alight(1.2) / calm).toBeGreaterThan(0.1);
    expect(alight(1.2) / calm).toBeLessThan(0.7);
    expect(alight(1.5)).toBe(0);
  });
});
