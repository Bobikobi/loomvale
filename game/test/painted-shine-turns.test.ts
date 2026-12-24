import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  BlendModes: { ADD: 1, NORMAL: 0 },
  Textures: { FilterMode: { NEAREST: 1 } },
  Display: { Color: { GetColor: (r: number, g: number, b: number) => (r << 16) | (g << 8) | b } },
}));
const { PaintedShine } = await import('../src/painted-shine.js');

const SIDE = 12;
const SUN = [1, 0.95, 0.85];
/** the shear of a morning, and of one tenth of a piece later */
const MORNING = -0.4;
const LATER = 0.1;

/** a canvas that counts how it is read: `slow` is a read of one that did not ask to be read often */
function canvases() {
  const seen = { reads: 0, slow: 0, sources: 0 };
  const make = () => {
    // a canvas keeps the options of its first getContext; a later call cannot change them
    let often: boolean | undefined;
    const c = { width: 0, height: 0, getContext: (_: string, o?: { willReadFrequently?: boolean }) => {
      often ??= o?.willReadFrequently === true;
      return {
        drawImage: () => seen.sources++,
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => undefined,
        getImageData: (_x: number, _y: number, w: number, h: number) => { seen.reads++; if (!often) seen.slow++; return { data: new Uint8ClampedArray(w * h * 4).fill(200) }; },
      };
    } };
    return c;
  };
  return { seen, make };
}

function land(pieces: number) {
  const made: string[] = [];
  const held = new Set<string>();
  const image = () => { const im: Record<string, unknown> = { destroy: () => undefined }; for (const k of ['setOrigin', 'setScale', 'setBlendMode', 'setDepth', 'setData', 'setVisible', 'setAlpha', 'setTint', 'setFrame']) im[k] = () => im; return im; };
  const world = {
    noCast: new Set(),
    add: { image },
    textures: {
      exists: (k: string) => held.has(k),
      remove: (k: string) => held.delete(k),
      // as Phaser does: the texture reads its canvas back whole as it is made
      addCanvas: (k: string, c: { width: number; height: number; getContext: (t: string, o: object) => { getImageData: (x: number, y: number, w: number, h: number) => unknown } }) => { made.push(k); held.add(k); c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return { setFilter: () => undefined, add: () => undefined }; },
    },
  };
  const objects = Array.from({ length: pieces }, (_, i) => ({ i, kind: 'rock' as const, x0: i * 40, y0: 0, w: SIDE, h: SIDE, river: true }));
  const sprites = objects.map((o) => ({ visible: true, depth: 1, x: o.x0, y: 0, displayWidth: 3, displayHeight: 3, texture: { key: `piece-${o.i}` }, frame: { cutX: 0, cutY: 0, source: { image: {} } } }));
  const shine = new PaintedShine(world as never, objects, sprites as never, [0, 0], undefined);
  const step = (sl = MORNING) => shine.step(true, 0.6, SUN, sl, () => 1);
  /** the pieces cut since the last call */
  const cut = () => new Set(made.splice(0).map((k) => k.split(':')[2])).size;
  const names = () => [...new Set(made.splice(0).map((k) => k.split(':')[2]))];
  const look = (x: number) => shine.step(true, 0.6, SUN, LATER, () => 1, { x, seconds: 0, lampPool: 0 });
  return { shine, sprites, step, cut, names, look, held };
}

describe('the shine is cut in turns', () => {
  let c: ReturnType<typeof canvases>;
  beforeEach(() => { c = canvases(); vi.stubGlobal('document', { createElement: c.make }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('cuts one piece a frame when the sun moves on, and every piece within as many frames', () => {
    const l = land(8);
    for (let i = 0; i < 8; i++) { l.step(); expect(l.cut()).toBe(1); }
    l.step();
    expect(l.cut()).toBe(0);
    for (let i = 0; i < 8; i++) { l.step(LATER); expect(l.cut()).toBe(1); }
    l.step(LATER);
    expect(l.cut()).toBe(0);
  });

  it('shows the new masks of every piece in one frame, once the last of them is cut', () => {
    const l = land(3);
    for (let i = 0; i < 3; i++) l.step();
    const first = l.shine.entries.map((e) => e.now);
    expect(first.every((cut) => cut?.img)).toBe(true);
    for (let i = 0; i < 2; i++) {
      l.step(LATER);
      expect(l.shine.entries.map((e) => e.now)).toEqual(first);
      expect(l.shine.waiting).toBe(2 - i);
    }
    l.step(LATER);
    expect(l.shine.waiting).toBe(0);
    expect(l.shine.entries.every((e) => e.now!.across !== first[0]!.across && e.next === undefined)).toBe(true);
  });

  it('lets the old masks go, a piece a frame, and keeps one set a piece', () => {
    const l = land(3);
    for (let i = 0; i < 3; i++) l.step();
    const one = l.held.size;
    for (let i = 0; i < 6; i++) l.step(LATER);
    expect(l.held.size).toBe(one);
    l.shine.destroy();
    expect(l.held.size).toBe(0);
  });

  it('cuts a piece whose picture has just come before the ones the sun moved on from, the nearest to the view first', () => {
    const l = land(6);
    for (let i = 0; i < 6; i++) l.step();
    l.step(LATER);
    expect(l.shine.waiting).toBe(5);
    l.sprites[4]!.texture.key = 'another';
    l.cut();
    l.step(LATER);
    expect(l.names()).toEqual(['4']);
    l.look(l.shine.entries[3]!.at[0]);
    expect(l.names()).toEqual(['3']);
    for (let i = 0; i < 4; i++) l.step(LATER);
    expect(l.shine.waiting).toBe(0);
  });

  it('takes the masks of a piece whose picture goes away in the same frame, and cuts them again when it is back', () => {
    const l = land(2);
    l.step(); l.step(); l.cut();
    for (const s of l.sprites) s.visible = false;
    l.step();
    expect(l.held.size).toBe(0);
    expect(l.shine.entries.some((e) => e.now ?? e.next)).toBe(false);
    for (const s of l.sprites) s.visible = true;
    l.step(); l.step();
    expect(l.cut()).toBe(2);
  });

  it('never reads a canvas back that did not ask for it, and reads a piece\'s own picture once', () => {
    const l = land(2);
    for (let i = 0; i < 4; i++) l.step();
    for (let i = 0; i < 4; i++) l.step(LATER);
    expect(c.seen.reads).toBeGreaterThan(4);
    expect(c.seen.slow).toBe(0);
    expect(c.seen.sources).toBe(2);
  });
});
