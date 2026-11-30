import { describe, expect, it } from 'vitest';
import { COUNTS, FrameCounters, LAYER_COVER, ancestry, countersWanted, coverOf, resetCounts, summaryOf, type Counts, type LayerLike, type ViewLike } from '../src/counters';

const VIEW: ViewLike = { x: 100, y: 200, right: 300, bottom: 300, width: 200, height: 100 };

const layer = (o: Partial<LayerLike> = {}): LayerLike => ({ visible: true, alpha: 1, x: 100, y: 200, displayWidth: 200, displayHeight: 100, originX: 0, originY: 0, scrollFactorX: 1, scrollFactorY: 1, ...o });

/** A scene's three parts the counters read, as plain objects. */
function fakeScene(view: ViewLike = VIEW) {
  const handlers = new Map<string, ((...a: unknown[]) => void)[]>();
  const events = {
    on: (e: string, fn: (...a: unknown[]) => void) => void handlers.set(e, [...(handlers.get(e) ?? []), fn]),
    off: (e: string, fn: (...a: unknown[]) => void) => void handlers.set(e, (handlers.get(e) ?? []).filter((f) => f !== fn)),
    once: (e: string, fn: (...a: unknown[]) => void) => void handlers.set(e, [...(handlers.get(e) ?? []), fn]),
    emit: (e: string, ...a: unknown[]) => (handlers.get(e) ?? []).forEach((f) => f(...a)),
  };
  return { events, children: { list: [] as unknown[] }, cameras: { main: { worldView: view } } };
}

const counts = (): Counts => ({ ...COUNTS, stat: { lights: { n: 0, sum: 0, max: 0 }, particles: { n: 0, sum: 0, max: 0 }, particlesInView: { n: 0, sum: 0, max: 0 }, layers: { n: 0, sum: 0, max: 0 }, cover: { n: 0, sum: 0, max: 0 }, self: { n: 0, sum: 0, max: 0 } } });

describe('coverOf', () => {
  it('is 1 for a layer that is the view, and 0 for a hidden or clear one', () => {
    expect(coverOf(layer(), VIEW)).toBe(1);
    expect(coverOf(layer({ visible: false }), VIEW)).toBe(0);
    expect(coverOf(layer({ alpha: 0 }), VIEW)).toBe(0);
    expect(coverOf(layer({ alpha: 0.01 }), VIEW)).toBe(0);
  });

  it('clips to the view: a layer wider than the view covers it once, half of it covers half', () => {
    expect(coverOf(layer({ x: -5000, y: -5000, displayWidth: 20000, displayHeight: 20000 }), VIEW)).toBe(1);
    expect(coverOf(layer({ displayWidth: 100 }), VIEW)).toBe(0.5);
    expect(coverOf(layer({ x: 1000 }), VIEW)).toBe(0);
  });

  it('reads the origin, and holds a scroll-factor-0 object to the screen while the view moves', () => {
    expect(coverOf(layer({ x: 200, y: 250, originX: 0.5, originY: 0.5 }), VIEW)).toBe(1);
    // drawn at the screen's corner whatever the camera does: the view's own corner in the world
    expect(coverOf(layer({ x: 0, y: 0, scrollFactorX: 0, scrollFactorY: 0 }), VIEW)).toBe(1);
    expect(coverOf(layer({ x: 0, y: 0, scrollFactorX: 0, scrollFactorY: 0 }), { ...VIEW, x: 5000, right: 5200 })).toBe(1);
  });
});

describe('FrameCounters', () => {
  it('counts the lights the sources give, and the layers that cover at least half the view', () => {
    const scene = fakeScene();
    const c = counts();
    const fc = new FrameCounters(scene, c);
    let lit = 3;
    fc.light('a', () => lit);
    fc.light('b', () => 1);
    const clouds = [layer({ displayWidth: 100 }), layer({ x: 200, displayWidth: 100 })];
    fc.layer('shade', [layer()]);
    fc.layer('clouds', clouds);
    fc.layer('patch', [layer({ displayWidth: 40 })]);
    fc.layer('hidden', [layer({ visible: false })]);
    fc.frame();
    expect(c.lights).toBe(4);
    // the shade (1.0) and the two clouds tiled to the whole view (1.0) count; the 0.2 patch is not "full-screen"; the hidden one draws nothing
    expect(c.layers).toBe(2);
    expect(c.cover).toBeCloseTo(2.2, 5);
    lit = 0;
    fc.frame();
    expect(c.lights).toBe(1);
    expect(fc.detail()).toEqual({ lights: { a: 0, b: 1 }, layers: { shade: 1, clouds: 1, patch: 0.2, hidden: 0 }, emitters: {} });
    expect(LAYER_COVER).toBe(0.5);
  });

  it('finds the emitters the scene adds, counts the shown ones, and the particles inside the view', () => {
    const scene = fakeScene();
    const c = counts();
    const present = { visible: true, alive: [{ x: 150, y: 250 }, { x: 0, y: 0 }] };
    scene.children.list.push(present, { notAnEmitter: true });
    const fc = new FrameCounters(scene, c);
    const later = { visible: true, alive: [{ x: 120, y: 210 }, { x: 299, y: 299 }, { x: 301, y: 250 }] };
    scene.events.emit('addedtoscene', later);
    scene.events.emit('addedtoscene', later);
    scene.events.emit('addedtoscene', { x: 1 });
    const hidden = { visible: false, alive: [{ x: 150, y: 250 }] };
    scene.events.emit('addedtoscene', hidden);
    fc.frame();
    expect(c.emitters).toBe(3);
    expect(c.particles).toBe(5);
    expect(c.particlesInView).toBe(3);
  });

  it('names the particles by the emitter\'s texture in the detail', () => {
    const scene = fakeScene();
    const fc = new FrameCounters(scene, counts());
    scene.events.emit('addedtoscene', { texture: { key: 'fx-mote' }, visible: true, alive: [{ x: 150, y: 250 }, { x: 0, y: 0 }] });
    scene.events.emit('addedtoscene', { texture: { key: 'fx-mote' }, visible: true, alive: [{ x: 160, y: 260 }] });
    scene.events.emit('addedtoscene', { texture: { key: 'fx-rain' }, visible: false, alive: [{ x: 160, y: 260 }] });
    fc.frame();
    expect(fc.detail().emitters).toEqual({ 'fx-mote': { emitters: 2, alive: 3, inView: 2 }, 'fx-rain': { emitters: 1, alive: 0, inView: 0 } });
  });

  it('does not count an emitter, or a layer, that sits in a hidden container', () => {
    const scene = fakeScene();
    const c = counts();
    const fc = new FrameCounters(scene, c);
    const veil = { visible: false, alpha: 1, parentContainer: null };
    const faded = { visible: true, alpha: 0.005, parentContainer: null };
    scene.events.emit('addedtoscene', { visible: true, parentContainer: veil, alive: [{ x: 150, y: 250 }] });
    scene.events.emit('addedtoscene', { visible: true, parentContainer: { visible: true, alpha: 1, parentContainer: null }, alive: [{ x: 160, y: 260 }] });
    scene.events.emit('addedtoscene', { visible: true, alpha: 0, parentContainer: null, alive: [{ x: 170, y: 270 }] });
    fc.layer('hidden parent', [layer({ parentContainer: veil })]);
    fc.layer('faded parent', [layer({ parentContainer: faded })]);
    fc.layer('plain', [layer()]);
    fc.frame();
    expect(c.particles).toBe(1);
    expect(c.particlesInView).toBe(1);
    expect(c.layers).toBe(1);
    expect(fc.detail().layers).toEqual({ 'hidden parent': 0, 'faded parent': 0, plain: 1 });
    expect(ancestry({ parentContainer: { visible: true, alpha: 0.5, parentContainer: { visible: true, alpha: 0.5 } } })).toBe(0.25);
  });

  it('forgets an emitter that is destroyed, runs on the scene\'s post-update, and stops with the scene', () => {
    const scene = fakeScene();
    const c = counts();
    const fc = new FrameCounters(scene, c);
    let gone: (() => void) | undefined;
    const e = { visible: true, alive: [{ x: 150, y: 250 }], once: (_: string, fn: () => void) => void (gone = fn) };
    scene.events.emit('addedtoscene', e);
    scene.events.emit('postupdate');
    expect(c.frames).toBe(1);
    expect(c.particlesInView).toBe(1);
    gone?.();
    scene.events.emit('postupdate');
    expect(c.particles).toBe(0);
    fc.stop();
    scene.events.emit('postupdate');
    expect(c.frames).toBe(2);
    expect(c.on).toBe(false);
  });

  it('keeps running totals the walks read, and starts them over on reset', () => {
    const scene = fakeScene();
    const c = counts();
    const fc = new FrameCounters(scene, c);
    let n = 0;
    fc.light('a', () => n);
    for (n = 0; n < 4; n++) fc.frame();
    const s = summaryOf(c);
    expect(s.lights).toEqual({ mean: 1.5, max: 3 });
    expect(s.self.max).toBeGreaterThanOrEqual(0);
    resetCounts(c);
    expect(summaryOf(c).lights).toEqual({ mean: 0, max: 0 });
    expect(c.frames).toBe(0);
  });
});

describe('countersWanted', () => {
  it('asks for them by ?stats=1 or ?counters=1 only', () => {
    expect(countersWanted('?stats=1')).toBe(true);
    expect(countersWanted('?debug&counters=1')).toBe(true);
    expect(countersWanted('?debug')).toBe(false);
    expect(countersWanted('?counters=off')).toBe(false);
    expect(countersWanted('')).toBe(false);
  });
});
