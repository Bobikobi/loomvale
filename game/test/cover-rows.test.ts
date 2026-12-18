import { describe, expect, test } from 'vitest';

import { type Cover, type CoverHost, type CoverSprite, CoverRows } from '../src/cover-rows';
import { type CasterView, CasterKeys, casterKey } from '../src/pool-casters';

/** a small seeded generator: the same scenes each run */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface Frame {
  name: string;
  w: number;
  h: number;
  alpha: Uint8Array;
}

interface Sprite extends CoverSprite {
  frame: Frame;
  data: Map<string, unknown> & { get(k: string): unknown };
  rectOf?: unknown;
  cut?: { made: number; w: number; h: number; data: Uint8Array };
}

const NORMAL = 0;
const ADD = 1;

function host(): CoverHost<Sprite> {
  return {
    normalBlend: NORMAL,
    airPrefix: 'air:',
    flameKey: 'flame',
    rectOf: (o) => o.rectOf,
    cutOf: (o) => (o.cut ? { pixels: () => o.cut! } : undefined),
    alphaOf: (fr) => (fr.w > 0 ? { alpha: fr.alpha, w: fr.w, h: fr.h } : undefined),
  };
}

/** the loop world.ts `coversOf` had before the rows, over the same host, as the reference */
function reference(h: CoverHost<Sprite>, p: object, pb: { x: number; y: number; right: number; bottom: number }, near: readonly Sprite[], lo: number, hi: number): Cover[] {
  const out: Cover[] = [];
  for (const o of near) {
    const d = o.depth;
    if ((d <= lo && o.data?.get('laidOn') !== p) || d >= hi || !o.visible || !o.active || h.rectOf(o) === p) continue;
    if (o.alpha < 0.5 || o.blendMode !== h.normalBlend || o.rotation !== 0 || o.texture.key.startsWith(h.airPrefix)) continue;
    if (o.texture.key === h.flameKey) continue;
    const bw = Math.abs(o.displayWidth);
    const bh = Math.abs(o.displayHeight);
    const bx = o.x - o.originX * bw;
    const by = o.y - o.originY * bh;
    if (bx + bw <= pb.x || bx >= pb.right || by + bh <= pb.y || by >= pb.bottom) continue;
    const ob = { x: bx, y: by, width: bw, height: bh };
    const fr = o.frame;
    const cut = h.cutOf(o);
    if (cut) {
      const px = cut.pixels();
      out.push({ key: `${o.texture.key}#${px.made}@${Math.round(ob.x * 4)},${Math.round(ob.y * 4)}`, view: { bx: ob.x, by: ob.y, bw: ob.width, bh: ob.height, cutX: 0, cutY: 0, cutW: px.w, cutH: px.h, flipX: false }, alpha: px.data, aw: px.w, ah: px.h, step: 4 });
      continue;
    }
    const a = h.alphaOf(fr);
    if (!a) continue;
    out.push({
      key: `${o.texture.key}#${fr.name}#${o.flipX ? 1 : 0}@${Math.round(ob.x * 4)},${Math.round(ob.y * 4)},${Math.round(ob.width * 4)},${Math.round(ob.height * 4)}`,
      view: { bx: ob.x, by: ob.y, bw: ob.width, bh: ob.height, cutX: 0, cutY: 0, cutW: a.w, cutH: a.h, flipX: o.flipX },
      alpha: a.alpha,
      aw: a.w,
      ah: a.h,
    });
  }
  return out;
}

function scene(r: () => number, n: number): { sprites: Sprite[]; frames: Frame[] } {
  const frames: Frame[] = [0, 1, 2, 3].map((i) => ({ name: `f${i}`, w: i === 3 ? 0 : 4 + i, h: 5, alpha: new Uint8Array(20) }));
  const sprites: Sprite[] = [];
  for (let i = 0; i < n; i++) {
    const data = new Map<string, unknown>() as Sprite['data'];
    sprites.push({
      x: r() * 200,
      y: r() * 200,
      depth: Math.floor(r() * 300),
      alpha: r() < 0.1 ? 0.3 : 1,
      visible: r() > 0.1,
      active: r() > 0.05,
      blendMode: r() < 0.1 ? ADD : NORMAL,
      rotation: r() < 0.05 ? 0.5 : 0,
      flipX: r() < 0.5,
      displayWidth: (r() < 0.2 ? -1 : 1) * (8 + r() * 40),
      displayHeight: 8 + r() * 40,
      originX: 0.5,
      originY: r() < 0.5 ? 1 : 0.5,
      texture: { key: r() < 0.08 ? 'air:mote' : r() < 0.05 ? 'flame' : `tex${i % 7}` },
      frame: frames[Math.floor(r() * 4)]!,
      data,
    });
  }
  return { sprites, frames };
}

describe('cover rows hold the loop they replaced', () => {
  test('the same covers, in the same order, over many passes of a changing scene', () => {
    const r = rng(7);
    const h = host();
    const rows = new CoverRows<Sprite>(h);
    const { sprites, frames } = scene(r, 120);
    const bodies = sprites.slice(0, 12);
    const near = sprites.slice(12);
    // a few of them lie on a body's picture, are rectangles of a piece, or are windows drawn again
    near[3]!.data.set('laidOn', bodies[1]);
    near[4]!.rectOf = bodies[2];
    near[5]!.cut = { made: 1, w: 3, h: 3, data: new Uint8Array(36) };
    near[6]!.cut = { made: 1, w: 3, h: 3, data: new Uint8Array(36) };
    let pass = 0;
    for (let frame = 0; frame < 60; frame++) {
      pass++;
      for (const b of bodies) {
        const pb = { x: b.x - 20, y: b.y - 30, right: b.x + 30, bottom: b.y + 10 };
        const got: Cover[] = [];
        rows.over(b, pb, near, b.depth, b.depth + 128, pass, got);
        expect(got).toEqual(reference(h, b, pb, near, b.depth, b.depth + 128));
      }
      // some things change, most do not
      for (const o of near) {
        const k = r();
        if (k < 0.04) o.x += r() * 6 - 3;
        else if (k < 0.06) o.flipX = !o.flipX;
        else if (k < 0.08) o.frame = frames[Math.floor(r() * 4)]!;
        else if (k < 0.1) o.visible = !o.visible;
        else if (k < 0.11) o.depth = Math.floor(r() * 300);
        else if (k < 0.12) o.displayHeight += 1;
        else if (k < 0.13) o.texture = { key: `tex${Math.floor(r() * 7)}` };
      }
      near[5]!.cut!.made++;
      if (frame % 3 === 0) near[6]!.cut!.made++;
    }
    // a sprite that stood still kept its cover: the rows built fewer than they read
    expect(rows.stat.kept).toBeGreaterThan(0);
  });

  test('a sprite that stands still gives the same cover object each pass', () => {
    const h = host();
    const rows = new CoverRows<Sprite>(h);
    const { sprites } = scene(rng(3), 1);
    const o = sprites[0]!;
    Object.assign(o, { visible: true, active: true, alpha: 1, blendMode: NORMAL, rotation: 0, depth: 50, x: 10, y: 10, displayWidth: 10, displayHeight: 10, texture: { key: 'a' } });
    o.frame = { name: 'x', w: 2, h: 2, alpha: new Uint8Array(4) };
    const body = {};
    const pb = { x: 0, y: 0, right: 100, bottom: 100 };
    const one: Cover[] = [];
    rows.over(body, pb, [o], 10, 99, 1, one);
    const two: Cover[] = [];
    rows.over(body, pb, [o], 10, 99, 2, two);
    expect(one).toHaveLength(1);
    expect(two[0]).toBe(one[0]);
    // it moved by a hair that the quarter-pixel key hides: still a new cover, as the view differs
    o.x += 0.01;
    const three: Cover[] = [];
    rows.over(body, pb, [o], 10, 99, 3, three);
    expect(three[0]).not.toBe(one[0]);
    expect(three[0]!.key).toBe(one[0]!.key);
    expect(three[0]!.view.bx).toBeCloseTo(one[0]!.view.bx + 0.01, 6);
  });

  test('a destroyed sprite in the list is passed over and never measured', () => {
    const rows = new CoverRows<Sprite>(host());
    const { sprites } = scene(rng(5), 1);
    const o = sprites[0]!;
    o.active = false;
    Object.defineProperty(o, 'displayWidth', {
      get() {
        throw new Error('measured a destroyed sprite');
      },
    });
    const got: Cover[] = [];
    expect(() => rows.over({}, { x: 0, y: 0, right: 500, bottom: 500 }, [o], -1, 1e9, 1, got)).not.toThrow();
    expect(got).toEqual([]);
  });
});

describe('the body key kept', () => {
  test('equals casterKey after every change, and is the same string while nothing changed', () => {
    const r = rng(11);
    const keys = new CasterKeys();
    const owner = {};
    const view: CasterView = { bx: 10.3, by: 20.7, bw: 8, bh: 12, cutX: 0, cutY: 0, cutW: 16, cutH: 24, flipX: false, footY: 31.2 };
    const covers = [{ key: 'a@1' }, { key: 'b@2' }];
    const first = keys.of(owner, 'f#1#0', view, covers, 4, 100, 200);
    expect(first).toBe(casterKey('f#1#0', view, covers, 4, 100, 200));
    expect(keys.of(owner, 'f#1#0', view, [{ key: 'a@1' }, { key: 'b@2' }], 4, 100, 200)).toBe(first);
    for (let i = 0; i < 400; i++) {
      const v: CasterView = { ...view };
      let frame = 'f#1#0';
      let cs = covers;
      let ox = 100;
      const k = r();
      if (k < 0.15) v.bx += r() * 2;
      else if (k < 0.3) v.footY += r() * 2;
      else if (k < 0.4) v.groundX = r() < 0.5 ? undefined : r() * 50;
      else if (k < 0.5) frame = 'f#2#1';
      else if (k < 0.65) cs = covers.slice(0, Math.floor(r() * 3)).concat(r() < 0.5 ? [{ key: 'c@3' }] : []);
      else if (k < 0.7) ox = 99;
      const want = casterKey(frame, v, cs, 4, ox, 200);
      expect(keys.of(owner, frame, v, cs, 4, ox, 200)).toBe(want);
      expect(keys.of(owner, frame, v, cs, 4, ox, 200)).toBe(want);
    }
  });
});
