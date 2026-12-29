/**
 * The night's sun is looked up for a caster only when the caster can be seen to matter (speed mend, track #1204 / FPS plan rank 3): a plain caster outside the canvas
 * casts nothing and feeds neither the plane's alpha nor its tint, so the update passes it over before the lookup and the key; one the night pool lays, one with a body
 * light and one with lights of its own still get their sun, since they feed the plane or the body overlay from outside the view too.
 */
import { describe, expect, it, vi } from 'vitest';
import { CastLayer, type Caster } from '../src/cast-layer';
import { SUN_TODAY } from '../src/cast';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const chain = (): unknown => {
  const c: unknown = new Proxy(() => c, { get: (_t, k) => (k === 'then' ? undefined : c), apply: () => c });
  return c;
};

/** A layer at midnight with a canvas 0..512 square; `night` returns no sun so a caster that gets one stops there, which is all the count needs. */
function layer(casters: Caster[], pooled: Set<unknown> = new Set(), withNight = true) {
  const l = Object.create(CastLayer.prototype) as Record<string, unknown>;
  const plane = () => ({ key: 'p', tex: chain(), depth: 0, cells: [], used: 0, contact: chain(), painted: '', keys: [], liftKey: '', at: { x: 0, y: 0 } });
  const night = vi.fn(() => undefined);
  const area = { x: 0, y: 0, right: 0, bottom: 0, setTo(x: number, y: number, w: number, h: number) { Object.assign(this, { x, y, right: x + w, bottom: y + h }); return this; } };
  Object.assign(l, {
    scene: { cameras: { main: { worldView: { x: 0, y: 0, width: 400, height: 300 } } } },
    sun: SUN_TODAY,
    density: 1,
    densityOf: () => 1,
    planes: { under: plane(), standing: plane() },
    casters,
    shadows: new Map(),
    shadowsSun: '',
    owns: new Map(),
    ownTex: new Map(),
    bodies: new Map(),
    placedSet: new Set(),
    litSet: new Set(),
    draws: { under: [], standing: [] },
    movedPlanes: { under: false, standing: false },
    areaRect: area,
    counters: { passed: 0, nightSuns: 0, reachChecked: 0, reachWrong: 0 },
    verify: false,
    fit: { caster: undefined, frame: undefined, box: new Float64Array(5) },
    night: withNight ? night : undefined,
    pooled: (img: unknown) => pooled.has(img),
    paint: () => undefined,
  });
  return { l: l as unknown as CastLayer & { counters: { passed: number; nightSuns: number; reachChecked: number; reachWrong: number }; verify: boolean }, night };
}

function caster(x: number, y: number, extra: Partial<Caster> = {}): Caster {
  const frame = { cutWidth: 16, cutHeight: 16, name: '0' };
  const image = { visible: true, alpha: 1, x, y, originX: 0.5, originY: 1, flipX: false, texture: { key: 'k', get: () => frame, has: () => false }, frame, getData: () => undefined };
  return { image, layer: 'standing', mode: 'static', enabled: true, body: false, rest: 'standing', ...extra } as unknown as Caster;
}

describe('the night sun is looked up only for a caster that can matter', () => {
  it('borrows one fit for the last successful reach, including fractional feet', () => {
    const first = caster(100, 100, { share: 0.5, rise: 1.25 });
    const second = caster(200, 200, { restAt: [205.5, 210.5] });
    const { l } = layer([]);
    const reach = l as unknown as {
      reaches(c: Caster, img: Caster['image'], area: object): boolean;
      fit: { caster: Caster; box: Float64Array };
    };
    const area = { x: 0, y: 0, right: 400, bottom: 300 };
    expect(reach.reaches(first, first.image, area)).toBe(true);
    const fit = reach.fit.box;
    expect(Array.from(fit)).toEqual([2, 8, 8, 96, 98.75]);
    expect(reach.reaches(second, second.image, area)).toBe(true);
    expect(reach.fit.box).toBe(fit);
    expect(reach.fit.caster).toBe(second);
    expect(Array.from(fit)).toEqual([1, 16, 16, 197.5, 210.5]);
  });

  it('passes a plain caster outside the canvas over before its sun', () => {
    const far = caster(5000, 5000);
    const { l, night } = layer([far]);
    l.update(0);
    expect(night).not.toHaveBeenCalled();
    expect(l.counters).toMatchObject({ passed: 1, nightSuns: 0 });
  });

  it('lays a body\'s shadow higher by its rise, in the reach test and in its check alike', () => {
    const c = caster(100, 100, { mode: 'moving', rise: 1.5 });
    const { l } = layer([c]);
    l.verify = true;
    l.update(0);
    expect((l as unknown as { fit: { box: Float64Array } }).fit.box[4]).toBe(98.5);
    expect(l.counters).toMatchObject({ reachChecked: 1, reachWrong: 0 });
  });

  it('still asks for the sun of a caster in view', () => {
    const near = caster(100, 100);
    const { l, night } = layer([near]);
    l.update(0);
    expect(night).toHaveBeenCalledTimes(1);
    expect(l.counters).toMatchObject({ passed: 0, nightSuns: 1 });
  });

  it('still asks for the sun of a pooled caster outside the canvas: it feeds the plane\'s alpha and tint', () => {
    const far = caster(5000, 5000);
    const { l, night } = layer([far], new Set([far.image]));
    l.update(0);
    expect(night).toHaveBeenCalledTimes(1);
  });

  it('still asks for the sun of a body outside the canvas and of a caster with lights of its own', () => {
    const body = caster(5000, 5000, { body: true });
    const own = caster(6000, 5000, { suns: () => [] });
    const { l, night } = layer([body, own]);
    l.update(0);
    // the body is asked for its sun; the one with its own lights is asked for its own, then gets no sun from the layer
    expect(night).toHaveBeenCalledTimes(1);
    expect(l.counters.passed).toBe(0);
  });

  it('counts and checks the same passes with the proof switch on, and makes no lookup where the scene has no night sun', () => {
    const far = caster(5000, 5000);
    const near = caster(100, 100);
    const { l, night } = layer([far, near]);
    l.verify = true;
    l.update(0);
    expect(l.counters).toMatchObject({ passed: 1, nightSuns: 1, reachChecked: 2, reachWrong: 0 });
    expect(night).toHaveBeenCalledTimes(1);
    const bare = layer([caster(100, 100)], new Set(), false);
    bare.l.update(0);
    expect(bare.l.counters).toMatchObject({ passed: 0, nightSuns: 0 });
  });

  it('passes a caster outside the canvas over by day too, and keeps one inside', () => {
    const far = caster(5000, 5000);
    const { l } = layer([far]);
    // noon: the sun is up, so no night callback is involved
    l.update(12 * 60);
    expect(l.counters.passed).toBe(1);
  });
});
