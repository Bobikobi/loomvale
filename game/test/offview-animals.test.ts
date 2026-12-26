/**
 * Nothing is made for an animal outside the view: no grass mask while its body is outside every camera, and no new own shadow while its body and its shadow are both outside; both are
 * made on the frame it comes in. A creature that already has a mask keeps it, unpainted, until it is back.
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

/** the view, in world px: what the camera shows */
const VIEW = { x: 0, y: 0, width: 240, height: 135 };
const camera = () => ({ worldView: { ...VIEW }, scrollX: -360, scrollY: -202.5, width: 960, height: 540, zoomX: 4, zoomY: 4, zoom: 4 });
type Box = { x: number; y: number; w: number; h: number };
const meets = (b: Box, margin: number, view = VIEW): boolean => b.x + b.w >= view.x - margin && b.x <= view.x + view.width + margin && b.y + b.h >= view.y - margin && b.y <= view.y + view.height + margin;

const W = 40, H = 64, DENSITY = 4;
const frame = (name: string, h = H) => ({ name, cutWidth: W, cutHeight: h, cutX: 0, cutY: 0, source: { image: {} } });

/**
 * A cast layer with one walking sparrow, and what was made for it. With `all` the view is not asked, so a shadow is made for every caster the layer itself reaches (its canvas: the
 * view out to the next 64 px step, and 8 px more): the reference for what would be there without the new check. `h` is the sparrow's height in art px.
 */
function shadows(view = VIEW, { all = false, h = H } = {}) {
  const made: { key: string; painted: boolean }[] = [];
  const sends = { add: 0, refresh: 0 };
  vi.stubGlobal('document', {
    createElement: () => {
      let painted = false;
      const ctx = { fillRect: () => { painted = true; }, putImageData: () => { painted = true; }, clearRect() {}, createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), fillStyle: '' };
      return { width: 0, height: 0, getContext: () => ctx, get painted() { return painted; } };
    },
  });
  const chain: () => unknown = () => { const c: unknown = new Proxy(() => c, { get: (_t, k) => (k === 'then' ? undefined : c), apply: () => c }); return c; };
  const images: { key: string; visible: boolean; x: number; y: number; scale: number; width: number; height: number }[] = [];
  const sizes = new Map<string, { width: number; height: number }>();
  const add = {
    image: (_x: number, _y: number, key: string) => {
      const im = {
        key, visible: true, x: 0, y: 0, scale: 1, ...sizes.get(key)!,
        setOrigin() { return this; }, setDepth() { return this; }, setBlendMode() { return this; }, setTint() { return this; }, setAlpha() { return this; },
        setTexture(k: string) { this.key = k; Object.assign(this, sizes.get(k)); return this; },
        setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
        setScale(s: number) { this.scale = s; return this; },
        setVisible(v: boolean) { this.visible = v; return this; },
      };
      images.push(im);
      return im;
    },
    graphics: chain,
  };
  const textures = {
    exists: () => false,
    remove() {},
    addCanvas: (key: string, el: { width: number; height: number; painted: boolean; getContext: () => unknown }) => {
      sends.add++;
      made.push({ key, painted: el.painted });
      sizes.set(key, { width: el.width, height: el.height });
      return { setFilter() {}, getContext: el.getContext, refresh: () => { sends.refresh++; } };
    },
  };
  const image = { visible: true, alpha: 1, x: 120, y: 70, originX: 0.5, originY: 1, displayWidth: W / DENSITY, displayHeight: h / DENSITY, flipX: false, texture: { key: 'core/base-kit:creatures/sparrow_hop', get: () => frame('1', h), has: () => false }, frame: frame('1', h), getData: () => undefined };
  const caster = { image, layer: 'standing', mode: 'moving', enabled: true, body: false, rest: 'standing' } as unknown as Caster;
  const plane = () => ({ key: 'p', tex: chain(), depth: 0, cells: [], used: 0, contact: chain(), painted: '', keys: [], liftKey: '', at: { x: 0, y: 0 } });
  const area = { x: 0, y: 0, right: 0, bottom: 0, setTo(x: number, y: number, w: number, h: number) { Object.assign(this, { x, y, right: x + w, bottom: y + h }); return this; } };
  const cam = { ...camera(), worldView: { ...view }, scrollX: view.x + view.width / 2 - 480, scrollY: view.y + view.height / 2 - 270, width: view.width * 4, height: view.height * 4 };
  if (view !== VIEW) { cam.scrollX = view.x + view.width / 2 - cam.width / 2; cam.scrollY = view.y + view.height / 2 - cam.height / 2; }
  const l = Object.create(CastLayer.prototype) as CastLayer & Record<string, unknown>;
  Object.assign(l, {
    scene: { add, textures, cameras: { main: cam, cameras: [cam] } }, casters: [caster], sun: SUN_TODAY, density: DENSITY, densityOf: () => DENSITY, flat: false, multiply: { tint: 0xffffff, blur: 1.8 },
    planes: { under: plane(), standing: plane() }, shadows: new Map(), masks: new Map(), shadowsSun: '', owns: new Map(), ownTex: new Map(), bodies: new Map(), placedSet: new Set(), litSet: new Set(),
    draws: { under: [], standing: [] }, movedPlanes: { under: false, standing: false }, areaRect: area, ownMade: 0,
    counters: { passed: 0, nightSuns: 0, reachChecked: 0, reachWrong: 0, laid: 0 }, verify: false, fit: { caster: undefined, frame: undefined, density: 1, width: 0, height: 0, left: 0, feet: 0 },
    smallBands: { paint: (_d: unknown, w: number, h: number) => new Float32Array(w * h).fill(1) },
    solidOf: (_s: unknown, f: { name: string }) => Uint8Array.from({ length: W * h }, (_, i) => (Math.floor(i / W) < h - 3 && Math.abs((i % W) - W / 2) < 4 + Number(f.name) ? 1 : 0)),
    paint() {},
    ...(all ? { ownInViews: () => true } : {}),
  });
  return {
    made, sends, image, images,
    at: (minute: number, x: number, y: number) => { image.x = x; image.y = y; l.update(minute, cam.worldView as never); },
    /** the own shadow's box in the world, as it was last laid */
    box: (): Box => { const i = images[0]!; return { x: i.x, y: i.y, w: i.width * i.scale, h: i.height * i.scale }; },
  };
}
const body = (x: number, y: number, h = H): Box => ({ x: x - W / DENSITY / 2, y: y - h / DENSITY, w: W / DENSITY, h: h / DENSITY });

/** a step a frame, world px: a running animal makes 1.3 at 60 frames a second, so this is six times its pace */
const STEP = 8;
/** walks in from well outside each of the view's four edges to its middle */
const EDGES = (['left', 'right', 'top', 'bottom'] as const).map((edge) => {
  const [cx, cy] = [VIEW.width / 2, VIEW.height / 2 + 8];
  const from = { left: [-100, cy], right: [VIEW.width + 100, cy], top: [cx, -100], bottom: [cx, VIEW.height + 120] }[edge] as [number, number];
  const n = Math.ceil(Math.hypot(cx - from[0], cy - from[1]) / STEP);
  return { edge, at: Array.from({ length: n + 1 }, (_, i): [number, number] => [from[0] + ((cx - from[0]) * i) / n, from[1] + ((cy - from[1]) * i) / n]) };
});

describe('a new own shadow', () => {
  it('is made only while the sparrow or its shadow is in the view, at noon and at evening', () => {
    let made = 0, not = 0;
    for (const minute of [720, 1060]) {
      for (let x = -60; x <= 330; x += 15) for (let y = -60; y <= 250; y += 15) {
        const ref = shadows(VIEW, { all: true });
        ref.at(minute, x, y);
        const l = shadows();
        l.at(minute, x, y);
        // past the layer's own canvas nothing casts, with or without the check
        if (!ref.made.length) {
          expect(l.made, `past the canvas at ${minute}, ${x},${y}`).toHaveLength(0);
          continue;
        }
        const fall = ref.box();
        const seen = meets(body(x, y), 0) || meets(fall, 0);
        const far = !meets(body(x, y), 48) && !meets(fall, 48);
        if (seen) expect(l.made, `seen at ${minute}, ${x},${y}`).toHaveLength(1);
        if (far) expect(l.made, `far at ${minute}, ${x},${y}`).toHaveLength(0);
        if (seen) made++;
        if (far) not++;
      }
    }
    expect(Math.min(made, not)).toBeGreaterThan(0);
  });

  it('is made when only its shadow is in the view: a long evening shadow arrives before the body', () => {
    // a tall caster and a view that starts inside a 64 px step, so the canvas reaches past its left edge far enough for the body to be well out while the shadow is in
    const view = { x: 56, y: 0, width: 240, height: 135 }, h = 128;
    let found = 0;
    for (let x = -10; x <= 56; x += 3) for (let y = 30; y <= 130; y += 10) {
      if (meets(body(x, y, h), 16, view)) continue;
      const ref = shadows(view, { all: true, h });
      ref.at(1060, x, y);
      if (!ref.made.length || !meets(ref.box(), 0, view)) continue;
      const l = shadows(view, { h });
      l.at(1060, x, y);
      expect(l.made, `${x},${y}`).toHaveLength(1);
      expect(l.images[0]!.visible).toBe(true);
      found++;
    }
    expect(found).toBeGreaterThan(0);
  });

  it('comes in from each edge at a run and is never late, at noon and at evening', () => {
    for (const minute of [720, 1060]) for (const { edge, at } of EDGES) {
      const l = shadows();
      let seen = 0;
      for (const [i, [x, y]] of at.entries()) {
        // a new picture of the walk at every step, so each step in view owes a new shadow
        l.image.frame = frame(String(1 + i / 100));
        const ref = shadows(VIEW, { all: true });
        ref.image.frame = l.image.frame;
        ref.at(minute, x, y);
        const before = l.made.length;
        l.at(minute, x, y);
        if (!ref.made.length || (!meets(body(x, y), 0) && !meets(ref.box(), 0))) continue;
        seen++;
        expect(l.made.length, `${edge} at ${minute}, step ${i}`).toBe(before + 1);
        expect(l.images[0]!.visible, `${edge} at ${minute}, step ${i}`).toBe(true);
      }
      expect(seen).toBeGreaterThan(2);
      expect(l.made.length).toBeLessThan(at.length);
    }
  });

  it('is made on the frame the sparrow comes in, and the one left behind is not shown', () => {
    const l = shadows();
    l.at(720, 120, 70);
    expect(l.images[0]!.visible).toBe(true);
    l.image.frame = frame('2');
    l.at(720, 120, 240);
    expect(l.made).toHaveLength(1);
    expect(l.images[0]!.visible).toBe(false);
    l.at(720, 120, 130);
    expect(l.made).toHaveLength(2);
    expect(l.images[0]!.visible).toBe(true);
  });
});

/** The painted mount's creature cuts over stand-ins: two animals standing in grass, and what is made and sent for their masks. */
function masks() {
  const sends = { create: 0, refresh: 0 };
  const made: unknown[] = [];
  const sprite = (x: number) => {
    const s = {
      x, y: 70, width: 16, height: 16, displayWidth: 16, displayHeight: 16, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, flipX: false, active: true, texture: { key: 'core/base-kit:creatures/sparrow_hop' },
      filterCamera: undefined, filters: { internal: { addMask: () => { const ctrl = { autoUpdate: true, needsUpdate: false }; made.push(s); return ctrl; }, remove() {} } }, enableFilters() {},
    };
    return s;
  };
  const near = sprite(120), far = sprite(400);
  const edge = { x0: -4000, tips: new Array(10000).fill(270) };
  const textures = {
    createCanvas: (key: string) => { sends.create++; return { key, getContext: () => ({ clearRect() {}, fillRect() {}, fillStyle: '' }), refresh: () => { sends.refresh++; } }; },
    exists: () => false,
    remove() {},
  };
  const cam = camera();
  const p = Object.create(PaintedMount.prototype) as { stepCreatureCuts(): void; creatureCuts: Map<unknown, unknown> } & Record<string, unknown>;
  Object.assign(p, {
    world: { textures, cameras: { main: cam, cameras: [cam] } }, blades: { creatureEdges: () => [[near, edge], [far, edge]] }, creatureCuts: new Map(), cutStats: { uploads: 0, frames: 0 },
    origin: [0, 0], hold: new Set(['nobucket4b']), seeCam: {}, creatureCutN: 0, seeCtlFit() {}, seeCtlRelease() {}, seeTexPark() {},
  });
  return { p, near, far, sends, made };
}

describe('a grass mask', () => {
  it('comes in from each edge at a run and is never late', () => {
    for (const { edge, at } of EDGES) {
      const { p, near, sends } = masks();
      let [seen, step] = [0, 0];
      // grass that stands a px higher every other step, so each step in view owes the mask new rows
      (p.blades as { creatureEdges(): unknown }).creatureEdges = () => [[near, { x0: -4000, tips: new Array(10000).fill((near.y - 3 - (step % 2)) * 4) }]];
      for (const [i, [x, y]] of at.entries()) {
        [near.x, near.y, step] = [x, y, i];
        const before = sends.refresh;
        p.stepCreatureCuts();
        if (!meets({ x: x - 8, y: y - 16, w: 16, h: 16 }, 0)) continue;
        seen++;
        expect(sends.refresh, `${edge}, step ${i}`).toBe(before + 1);
      }
      expect(seen).toBeGreaterThan(2);
      expect(sends.refresh).toBeLessThan(at.length);
    }
  });

  it('is not made while the animal is outside the view, and is made on the step it comes in', () => {
    const { p, far, sends } = masks();
    p.stepCreatureCuts();
    expect([p.creatureCuts.size, sends.create, sends.refresh]).toEqual([1, 1, 1]);
    far.x = 230;
    p.stepCreatureCuts();
    expect([p.creatureCuts.size, sends.create, sends.refresh]).toEqual([2, 2, 2]);
  });

  it('is kept and not sent while its animal walks outside, and is sent on the step it is back', () => {
    const { p, near, sends } = masks();
    p.stepCreatureCuts();
    const kept = p.creatureCuts.get(near);
    near.x = 400;
    near.y = 72;
    p.stepCreatureCuts();
    expect(p.creatureCuts.get(near)).toBe(kept);
    expect(sends.refresh).toBe(1);
    near.x = 120;
    p.stepCreatureCuts();
    expect(sends.refresh).toBe(2);
  });
});
