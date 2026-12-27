/**
 * The grass masks and the own shadows are sent only when their pixels change: a mask with the same rows is not sent again and the engine does not draw its filter again, and a new
 * own shadow goes to the card once, already painted.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CastLayer, type Caster } from '../src/cast-layer';
import { SUN_TODAY } from '../src/cast';
import { PaintedMount } from '../src/painted';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  const soft = (o: object): Record<string | symbol, unknown> => new Proxy(o as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
  class Image { setPosition() { return this; } setAlpha() { return this; } destroy() {} }
  const GameObjects = soft({ Image });
  return soft({ default: soft({ GameObjects }), GameObjects });
});
afterEach(() => vi.unstubAllGlobals());

interface Ctrl { autoUpdate: boolean; needsUpdate: boolean; _dynamicTexture?: { width: number; height: number } }
const sprite = (x: number, ctrls: Ctrl[]) => ({
  x, y: 70, width: 16, height: 16, displayWidth: 16, displayHeight: 16, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, flipX: false, active: true, texture: { key: 'core/base-kit:creatures/sparrow_hop' },
  filterCamera: undefined, enableFilters() {},
  filters: { internal: { addMask: () => { const c: Ctrl = { autoUpdate: true, needsUpdate: true }; ctrls.push(c); return c; }, remove() {} } },
});
function mount(extra: Record<string, unknown>) {
  const sends = { n: 0 };
  const textures = {
    createCanvas: (key: string) => ({ key, getContext: () => ({ clearRect() {}, fillRect() {}, fillStyle: '' }), refresh: () => { sends.n++; } }),
    exists: () => false,
    remove() {},
  };
  const cam = { worldView: { x: 0, y: 0, width: 240, height: 135 }, scrollX: -360, scrollY: -202.5, width: 960, height: 540, zoomX: 4, zoomY: 4, zoom: 4 };
  const p = Object.create(PaintedMount.prototype) as Record<string, unknown> & { stepCreatureCuts(): void; grassCut(f: unknown): unknown; cutStats: { uploads: number } };
  Object.assign(p, {
    world: { textures, cameras: { main: cam, cameras: [cam] } }, cutStats: { uploads: 0, frames: 0 }, origin: [0, 0], hold: new Set(['nobucket4b']), seeCam: {}, creatureCutN: 0, creatureCuts: new Map(),
    seeCtlFit() {}, seeCtlRelease() {}, seeTexPark() {}, edge: [], haloCut: undefined, ...extra,
  });
  return { p, sends };
}
/** what the engine does after it has drawn a filter */
const drawn = (ctrls: Ctrl[]) => { for (const c of ctrls) { c._dynamicTexture ??= { width: 64, height: 64 }; c.needsUpdate = false; } };

describe('her grass mask', () => {
  const rows = (top: number) => (w: number) => new Int32Array(w).fill(top);
  const build = () => {
    const ctrls: Ctrl[] = [];
    const player = sprite(120, ctrls);
    const { p, sends } = mount({});
    (p.world as Record<string, unknown>).player = player;
    return { p, sends, ctrls, player };
  };

  it('is sent once for the same rows, and its filters are drawn only when told', () => {
    const { p, sends, ctrls } = build();
    p.grassCut(rows(12));
    expect(ctrls.every((c) => c.needsUpdate)).toBe(true);
    drawn(ctrls);
    p.grassCut(rows(12));
    expect(sends.n).toBe(1);
    expect(ctrls.map((c) => [c.autoUpdate, c.needsUpdate])).toEqual([[false, false]]);
  });

  it('is sent again when a row changes, and when the engine changes the filter\'s picture', () => {
    const { p, sends, ctrls } = build();
    p.grassCut(rows(12));
    drawn(ctrls);
    p.grassCut(rows(11));
    expect([sends.n, ctrls[0]!.needsUpdate]).toEqual([2, true]);
    drawn(ctrls);
    ctrls[0]!._dynamicTexture = { width: 128, height: 128 };
    p.grassCut(rows(11));
    expect([sends.n, ctrls[0]!.needsUpdate]).toEqual([2, true]);
  });

  it('keeps the flag of a sprite that was not drawn', () => {
    const { p, ctrls } = build();
    p.grassCut(rows(12));
    p.grassCut(rows(12));
    expect(ctrls[0]!.needsUpdate).toBe(true);
  });
});

describe('an animal\'s grass mask', () => {
  it('is drawn again by the engine only when its rows change', () => {
    const ctrls: Ctrl[] = [];
    const a = sprite(120, ctrls);
    const edge = { x0: -4000, tips: new Array(10000).fill(270) };
    const { p, sends } = mount({ blades: { creatureEdges: () => [[a, edge]] } });
    p.stepCreatureCuts();
    expect([ctrls[0]!.autoUpdate, ctrls[0]!.needsUpdate]).toEqual([false, true]);
    drawn(ctrls);
    p.stepCreatureCuts();
    expect([sends.n, ctrls[0]!.needsUpdate]).toEqual([1, false]);
    a.y = 68;
    p.stepCreatureCuts();
    expect([sends.n, ctrls[0]!.needsUpdate]).toEqual([2, true]);
  });
});

describe('a new own shadow', () => {
  it('goes to the card once, with its pixels already on it', () => {
    let painted = false;
    const added: boolean[] = [];
    let refreshed = 0;
    const ctx = { fillRect: () => { painted = true; }, putImageData: () => { painted = true; }, clearRect() {}, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), fillStyle: '' };
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
    const chain: () => unknown = () => { const c: unknown = new Proxy(() => c, { get: (_t, k) => (k === 'then' ? undefined : c), apply: () => c }); return c; };
    const textures = {
      exists: () => false,
      remove() {},
      addCanvas: () => { added.push(painted); return { setFilter() {}, getContext: () => ctx, refresh: () => { refreshed++; } }; },
      addImage: () => { added.push(painted); return { setFilter() {} }; },
    };
    const l = Object.create(CastLayer.prototype) as Record<string, unknown>;
    Object.assign(l, {
      scene: {
        textures, cameras: { main: { zoom: 4 }, cameras: [{ scrollX: -360, scrollY: -202.5, width: 960, height: 540, zoomX: 4, zoomY: 4 }] },
        add: { image: () => ({ width: 8, height: 8, setOrigin() { return this; }, setDepth() { return this; }, setTexture() { return this; }, setPosition() { return this; }, setScale() { return this; }, setAlpha() { return this; }, setVisible() { return this; }, setBlendMode() { return this; }, setTint() { return this; } }), graphics: chain },
      }, sun: SUN_TODAY, density: 4, multiply: { tint: 0xffffff, blur: 1.8 }, flat: false,
      owns: new Map(), ownTex: new Map(), shadowsSun: 's', ownMade: 0, smallBands: { paint: (_d: unknown, w: number, h: number) => new Float32Array(w * h).fill(1) },
    });
    const caster = { image: { x: 120, y: 70, originX: 0.5, originY: 1, displayWidth: 10, displayHeight: 16, texture: { key: 'core/base-kit:creatures/sparrow_hop' } }, layer: 'standing' } as unknown as Caster;
    const shadow = { spans: [{ x: 0, y: 0, w: 4 }], minX: 0, maxX: 3, height: 1, contact: [], base: 0 };
    (l as unknown as { placeOwn(...a: unknown[]): void }).placeOwn.call(l, caster, shadow, 'k', 120, 70, 0.3);
    expect(added).toEqual([true]);
    expect(refreshed).toBe(0);
  });
});
