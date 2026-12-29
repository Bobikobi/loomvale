/**
 * A painted land answers what the player does: every burst of the effect layer (a step, a blow, a catch, a level, a fire that goes out) is thrown by
 * the painted air, and not by the layer's own 16 px emitters, which that page hides. The page's cut lets each of them through.
 */
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import { readPng } from '../../tools/src/pngcache';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const { PaintedAir } = await import('../src/painted-air');
const { EffectLayer } = await import('../src/effect-layer');
const { BURST_FLIGHT, MOMENTS } = await import('../src/effects');
const { burstLook, flightOf, landsAt, WATER_RING_GAP_MS, WATER_RINGS } = await import('../src/painted-bursts');
const { cutFromPainted } = await import('../src/idle-air');
const { BODY, RAMPS } = await import('../src/light');
type BurstTexture = import('../src/effects').BurstTexture;
type BurstStyle = import('../src/effects').BurstStyle;

const TEXTURES: BurstTexture[] = ['fx-dust', 'fx-spark', 'fx-chip', 'fx-leaf', 'fx-dirt', 'fx-drop', 'fx-mote', 'fx-smoke', 'fx-puff', 'fx-grit'];
const STYLES = Object.keys(BURST_FLIGHT) as BurstStyle[];
const BODIES: BurstTexture[] = ['fx-chip', 'fx-leaf', 'fx-dirt', 'fx-grit'];

interface Img { wears: string; x: number; y: number; visible: boolean; alpha: number; depth: number }

function page() {
  const images: Img[] = [];
  const particles = vi.fn();
  const scene = {
    time: { now: 1000 },
    cameras: { main: { zoom: 12, worldView: { x: 0, y: 0, width: 160, height: 90, right: 160, bottom: 90 } } },
    children: { list: [] },
    textures: { exists: () => true },
    add: {
      particles,
      image: (_x: number, _y: number, wears: string) => {
        const img: Record<string, unknown> = { wears, visible: true, x: 0, y: 0, alpha: 1, depth: 0, width: 8 };
        for (const [name, field] of [['setVisible', 'visible'], ['setAlpha', 'alpha'], ['setDepth', 'depth'], ['setAngle', 'angle'], ['setFrame', 'frame'], ['setScale', 'scale'], ['setTint', 'tint'], ['setBlendMode', 'blend']] as const) {
          img[name] = (v: unknown) => ((img[field] = v), img);
        }
        img.setPosition = (x: number, y: number) => ((img.x = x), (img.y = y), img);
        images.push(img as unknown as Img);
        return img;
      },
    },
  };
  const air = new PaintedAir(scene as never, () => false);
  const layer = new EffectLayer(scene as never, 9800, 16);
  layer.thrower = (texture, style, x, y, ground, n) => air.throwBits(texture, style, x, y, ground, n);
  layer.ringer = (kind, x, y, n) => air.throwRings(kind, x, y, n);
  const step = (ms: number) => {
    scene.time.now += ms;
    // rain rests the ambient air, so every image is a thrown one
    air.step({ time: scene.time.now, view: scene.cameras.main.worldView, night: false, darkness: 0, sources: [], wet: 1 });
  };
  return { images, particles, layer, step };
}

describe('a burst on a painted land', () => {
  test.each(TEXTURES)('%s is drawn by the painted air, past the page\'s cut, and is gone after its life', (texture) => {
    const p = page();
    expect(p.layer.burst(texture, 50, 40, 4)).toBe(true);
    p.step(100);
    expect(p.images.filter((i) => i.visible && i.alpha > 0)).toHaveLength(4);
    expect(p.images.some((i) => cutFromPainted(i.wears))).toBe(false);
    expect(p.particles).not.toHaveBeenCalled();
    for (let i = 0; i < 40; i++) p.step(100);
    expect(p.images.filter((i) => i.visible)).toHaveLength(0);
  });

  test('every bit a moment throws has its look here', () => {
    for (const m of Object.values(MOMENTS)) {
      for (const part of m.parts) if (part.fx === 'burst') expect(burstLook(part.texture, part.style).spec.key).toMatch(/^fx-air-/);
    }
  });

  test('a thrown body lies on its ground row once it has come down, and a drop is gone there', () => {
    const p = page();
    p.layer.burst('fx-chip', 50, 40, 6, 'fan', 0, 47);
    p.layer.burst('fx-drop', 90, 40, 6, 'fan', 0, 42);
    for (let i = 0; i < 80; i++) {
      p.step(10);
      for (const o of p.images) if (o.visible) expect(o.y).toBeLessThanOrEqual(o.wears === 'fx-air-drop' ? 42 : 47.001);
    }
  });

  test('the step\'s puff sorts behind her feet, and the work\'s bits in front of the thing struck', () => {
    const p = page();
    p.layer.burst('fx-puff', 50, 40, 2, 'step', 0, 39.5);
    // a blow's spot is 0.6 down its tile: the tile's foot lies 0.4 under it, and the thing struck sorts by that row
    p.layer.burst('fx-chip', 50, 40 + 0.6 * 16, 2);
    p.step(50);
    expect(p.images).toHaveLength(4);
    for (const o of p.images) {
      if (o.wears === 'fx-air-puff') expect(o.depth).toBeLessThan(40);
      else expect(o.depth).toBeGreaterThan(56);
    }
  });
});

describe('the looks', () => {
  const inks = new Set(RAMPS.flat());

  test('a medium keeps to the shared ramps, and a body is a body', () => {
    for (const t of TEXTURES) {
      for (const s of STYLES) {
        const look = burstLook(t, s);
        expect(look.kind, t).toBe(BODIES.includes(t) ? 'body' : 'medium');
        if (look.kind === 'medium') for (const c of [...look.spec.glow.ink, ...(look.spec.tints ?? [])]) expect(inks.has(c), `${t} ${c.toString(16)}`).toBe(true);
      }
    }
  });

  test('every cut of a body lies inside its cell and holds a drawn piece of its kit sprite', () => {
    for (const [t, style] of BODIES.flatMap((b) => STYLES.map((st) => [b, st] as const))) {
      const look = burstLook(t, style);
      if (look.kind !== 'body') throw new Error(t);
      const whole = look.spec.key === 'fx-air-leaf'; // a drawing with its own edge, thrown one at a time
      const png = readPng(join(__dirname, '../../content/kit/core', `${look.spec.ref.split(':')[1]}.png`));
      for (const [n, [x, y, w, h]] of look.spec.cuts.entries()) {
        const shape = look.spec.shapes?.[n];
        if (shape) expect([shape.length, ...shape.map((r) => r.length)], `${t} ${n}`).toEqual([h, ...shape.map(() => w)]);
        expect(w <= look.spec.cell[0] && h <= look.spec.cell[1] && x + w <= png.width && y + h <= png.height, t).toBe(true);
        let solid = 0;
        let ink = 0;
        for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
          if (shape && shape[j - y]![i - x] !== 'x') continue;
          const at = (j * png.width + i) * 4;
          if (png.data[at + 3]! <= 127) continue;
          solid++;
          if (((png.data[at]! << 16) | (png.data[at + 1]! << 8) | png.data[at + 2]!) === BODY.ink) ink++;
        }
        expect(solid, `${t} ${x},${y}`).toBeGreaterThanOrEqual(3);
        // at this size an ink edge reads as a dark fleck and a square cut as a tile
        if (!whole) expect([solid, ink], `${t} ${x},${y}`).toEqual([shape ? [...shape.join('')].filter((c) => c === 'x').length : w * h, 0]);
        if (t === 'fx-grit') expect(solid, `${t} is no rectangle`).toBeLessThan(w * h);
      }
    }
  });

  test('a flight spans the layer\'s angles and speeds', () => {
    const f = flightOf('rise');
    expect(f.vy[0]).toBe(-16);
    expect(f.vy[1]).toBeLessThan(0);
    expect(f.vx[0]).toBeLessThan(0);
    expect(f.vx[1]).toBeGreaterThan(0);
  });

  test('a thing thrown up comes back to its ground', () => {
    const t = landsAt(6, -20, 70);
    expect(-20 * t + 35 * t * t).toBeCloseTo(6);
    expect(landsAt(6, -5, 0)).toBe(Infinity);
    expect(landsAt(0, 5, 0)).toBe(0);
  });
});

describe('rings on a painted land\'s water', () => {
  const lit = (p: ReturnType<typeof page>) => p.images.filter((i) => i.visible && i.alpha > 0) as unknown as (Img & { scale: number })[];

  test('a catch lays two, one after the other, where it was, each opening and fading, under what stands; then they are gone', () => {
    const p = page();
    p.layer.ring(50, 40, 1000);
    p.step(50);
    expect(lit(p)).toHaveLength(1);
    const first = lit(p)[0]!;
    const { scale, alpha } = first;
    p.step(WATER_RING_GAP_MS);
    expect(lit(p)).toHaveLength(2);
    expect(lit(p).every((i) => i.wears === 'fx-air-ring' && !cutFromPainted(i.wears) && i.x === 50 && i.y === 40 && i.depth === 3.5)).toBe(true);
    expect(first.scale).toBeGreaterThan(scale);
    expect(first.alpha).toBeLessThan(alpha);
    p.step(1200);
    expect(lit(p)).toHaveLength(0);
  });

  test('a fish that rises lays one; with motion off it keeps its size', () => {
    const p = page();
    p.layer.ring(50, 40, 1000, 'still');
    p.step(50);
    expect(lit(p)).toHaveLength(1);
    const { scale } = lit(p)[0]!;
    p.step(900);
    expect(lit(p)[0]!.scale).toBe(scale);
  });

  test('an animal that drinks lays one, smaller and fainter than a catch\'s', () => {
    const { drink, splash } = WATER_RINGS;
    expect(drink.size! * drink.grow!).toBeLessThan((splash.size! * splash.grow!) / 2);
    expect(Math.max(...drink.alpha)).toBeLessThan(Math.max(...splash.alpha));
  });

  test('every ring is half as high as it is wide, and none ends wider than a tile', () => {
    for (const spec of Object.values(WATER_RINGS)) {
      expect(spec.glow.ring).toBe(0.5);
      expect(spec.glow.across * spec.size! * spec.grow!).toBeLessThanOrEqual(64);
    }
  });

  test('a ring is born no brighter than 0.6 of its ink and only fades from there', () => {
    for (const spec of Object.values(WATER_RINGS)) {
      const a: readonly number[] = spec.alpha;
      expect(a[0]).toBeLessThanOrEqual(0.6);
      expect(a.every((v, i) => i === 0 || v <= a[i - 1]!)).toBe(true);
      expect(a.at(-1)).toBe(0);
    }
  });
});
