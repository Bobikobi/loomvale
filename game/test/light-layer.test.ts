import { describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({ BlendModes: { NORMAL: 0, MULTIPLY: 'MULTIPLY', ADD: 'ADD', ERASE: 'ERASE' }, Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 } } }));

import { LightLayer, NIGHT_THICK } from '../src/light-layer';
import { planeTint } from '../src/cast-layer';
import { HEAD_GLOW, headGlowEnd, headGlowPct, poolColour, tableOf, type LightKey } from '../src/light';
import { SQUASH } from '../src/ring';

/** a render texture that keeps the commands since its last clear/fill (what it holds), and counts its renders */
class Rec {
  visible = false;
  x = 0;
  y = 0;
  w = 0;
  h = 0;
  cmds: string[] = [];
  held: string[] = [];
  renders = 0;
  setOrigin() { return this; }
  setDepth() { return this; }
  setBlendMode() { return this; }
  setScale() { return this; }
  setVisible(v: boolean) { this.visible = v; return this; }
  crop: number[] | undefined;
  setCrop(...c: number[]) { this.crop = c; return this; }
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  resize(w: number, h: number) { this.w = w; this.h = h; this.cmds = []; this.held = []; return this; }
  clear() { this.cmds = []; return this; }
  fill(c: number, a: number) { this.cmds = [`fill ${c} ${a}`]; return this; }
  stamp(k: string, _f: unknown, x: number, y: number, o: unknown) { this.cmds.push(`${k} ${x} ${y} ${JSON.stringify(o)}`); return this; }
  render() { this.held = [...this.cmds]; this.renders += 1; return this; }
}
function scene() {
  const rts: Rec[] = [];
  return {
    rts,
    textures: { exists: () => true, createCanvas: () => undefined },
    add: { renderTexture: () => { const r = new Rec(); rts.push(r); return r; } },
  };
}
const keys = tableOf([
  { at: '05:00', tint: '#1a1c3c', pct: 92 }, { at: '08:00', tint: '#e8a83a', pct: 0 }, { at: '18:00', tint: '#e8a83a', pct: 0 }, { at: '22:00', tint: '#0a0a1c', pct: 92 },
] as never) as LightKey[];
// the table above is read as the game's own keys are: the test only needs a night that darkens past the floor


/** The layer in a night dark enough for the readable ring, over a view with a fire and a lamp in it. */
function night() {
  const sc = scene();
  const layer = new LightLayer(sc as never, keys, { floor: 0.2 }, { shade: 1, pools: 2 });
  const fire = layer.add({ kind: 'fire', x: 200, y: 150 });
  fire.phase = 1;
  layer.add({ kind: 'lamp', x: 420, y: 90, head: { x: 420, y: 70 } });
  const [shade, pools] = sc.rts as [Rec, Rec];
  const view = (x = 100, y = 50) => ({ x, y, width: 844, height: 390, right: x + 844, bottom: y + 390 }) as never;
  return { layer, fire, shade, pools, view };
}
const counts = (n: { shade: Rec; pools: Rec }) => [n.shade.renders, n.pools.renders];

describe('the light layer redraws each texture on its own inputs', () => {
  test('the standing lamp uses the same falloff for shade relief and warm light', () => {
    const n = night();
    n.layer.update(1340, n.view(), undefined, 0, false);
    expect(n.shade.held.filter((cmd) => cmd.startsWith('light-lamp-falloff'))).toEqual([
      'light-lamp-falloff 1296 232 {"alpha":1,"scale":1,"blendMode":"ERASE"}',
    ]);
    expect(n.pools.held.filter((cmd) => cmd.startsWith('light-lamp-falloff'))).toEqual([
      `light-lamp-falloff 1296 232 {"tint":${0x3c3518},"blendMode":0}`,
    ]);
    expect(n.pools.held.filter((cmd) => cmd.startsWith('light-head-'))).toHaveLength(HEAD_GLOW.steps.length);
  });

  test('a painted lamp head glows as one smooth stamp in its own layer, at the centre the steps show; the classic head keeps its steps in the pools (night-pool-smooth)', () => {
    const sc = scene();
    const layer = new LightLayer(sc as never, keys, { floor: 0.2 }, { shade: 1, pools: 2 });
    layer.add({ kind: 'lamp', x: 420, y: 90, head: { x: 420, y: 70 }, ground: false });
    const [, pools, heads] = sc.rts as [Rec, Rec, Rec];
    const view = { x: 100, y: 50, width: 844, height: 390, right: 944, bottom: 440 } as never;
    layer.update(1340, view, undefined, 0, false);
    expect(heads.visible).toBe(true);
    const smooth = heads.held.filter((cmd) => cmd.startsWith('light-head-smooth'));
    expect(smooth).toHaveLength(1);
    expect(headGlowPct(0)).toBe(HEAD_GLOW.steps[0]!.pct);
    expect(smooth[0]).toContain(`"tint":${poolColour({ edge: 1, tint: HEAD_GLOW.tint, pct: headGlowPct(0) }, 1)}`);
    expect(pools.held.filter((cmd) => cmd.startsWith('light-head-'))).toEqual([]);
    // a classic head: no smooth layer at all
    const csc = scene();
    const classic = new LightLayer(csc as never, keys, { floor: 0.2 }, { shade: 1, pools: 2 });
    classic.add({ kind: 'lamp', x: 420, y: 90, head: { x: 420, y: 70 } });
    classic.update(1340, view, undefined, 0, false);
    const [, cpools, cheads] = csc.rts as [Rec, Rec, Rec];
    expect(cheads.visible).toBe(false);
    expect(cheads.renders).toBe(0);
    expect(cpools.held.filter((cmd) => cmd.startsWith('light-head-'))).toHaveLength(HEAD_GLOW.steps.length);
  });

  test('a frame that would draw the same leaves both textures as they are', () => {
    const n = night();
    n.layer.update(1340, n.view(), { x: 300, y: 200 }, 0, false);
    expect(counts(n)).toEqual([1, 1]);
    for (let i = 1; i < 30; i++) n.layer.update(1340, n.view(), { x: 300, y: 200 }, i * 16.7, false);
    expect(counts(n)).toEqual([1, 1]);
  });

  test('the ring moving with the player redraws the shade and leaves the pools', () => {
    const n = night();
    n.layer.update(1340, n.view(), { x: 300, y: 200 }, 0, false);
    const held = n.pools.held.join(';');
    for (let i = 1; i <= 20; i++) n.layer.update(1340, n.view(), { x: 300 + i * 2, y: 200 }, i * 16.7, false);
    expect(counts(n)).toEqual([21, 1]);
    expect(n.pools.held.join(';')).toBe(held);
  });

  test("the hour's shade changing redraws the shade and leaves the pools", () => {
    const n = night();
    n.layer.update(1290, n.view(), { x: 300, y: 200 }, 0, false);
    n.layer.update(1320, n.view(), { x: 300, y: 200 }, 16.7, false);
    expect(n.shade.renders).toBe(2);
    expect(n.pools.renders).toBe(1);
  });

  test('a light changing, or the view stepping, redraws both', () => {
    const n = night();
    n.layer.update(1340, n.view(), { x: 300, y: 200 }, 0, false);
    n.fire.strength = 0.5;
    n.layer.update(1340, n.view(), { x: 300, y: 200 }, 16.7, false);
    expect(counts(n)).toEqual([2, 2]);
    n.layer.update(1340, n.view(160, 50), { x: 300, y: 200 }, 33.4, false);
    expect(counts(n)).toEqual([3, 3]);
  });

  test('the layers are as drawn again after hide', () => {
    const n = night();
    n.layer.update(1340, n.view(), { x: 300, y: 200 }, 0, false);
    n.layer.hide();
    n.layer.update(1340, n.view(), { x: 300, y: 200 }, 16.7, false);
    expect(counts(n)).toEqual([2, 2]);
  });
});

describe('a shadow in a pool by night takes the pool\'s light away (track #1204 contact)', () => {
  // the painted land's night tint (painted.ts shadowTintOf): the flat ground's light over that light and the pool's
  const flat = [0.05, 0.06, 0.1];
  const tintOf = (add: readonly number[]) => flat.map((b, c) => b / (b + add[c]!));
  const pack = (t: number[]) => (Math.round(t[0]! * 255) << 16) | (Math.round(t[1]! * 255) << 8) | Math.round(t[2]! * 255);

  test('a body in a lit lamp pool at 22:30 gets the light the pool adds at its feet', () => {
    const n = night();
    const sun = n.layer.nightSun(420 + 12, 90 + 4, 1350, 0.3);
    expect(sun?.add).toBeDefined();
    for (const c of sun!.add!) expect(c).toBeGreaterThan(0);
    // nearer the lamp the pool adds more
    const near = n.layer.nightSun(420 + 6, 90 + 2, 1350, 0.3)!;
    expect(near.add![0]).toBeGreaterThanOrEqual(sun!.add![0]);
  });

  test('the plane is tinted from that light by night, below white in every channel; by day it keeps the day\'s tint', () => {
    const n = night();
    const add = n.layer.nightSun(420 + 12, 90 + 4, 1350, 0.3)!.add;
    const tint = planeTint(false, 0xffffff, add, (a) => pack(tintOf(a)));
    for (const c of [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255]) expect(c).toBeLessThan(255);
    expect(planeTint(true, 0xa0a4ab, add, (a) => pack(tintOf(a)))).toBe(0xa0a4ab);
    // outside every pool nothing casts, and the plane keeps the day's tint
    expect(n.layer.nightSun(900, 900, 1350, 0.3)).toBeUndefined();
    expect(planeTint(false, 0xffffff, undefined, (a) => pack(tintOf(a)))).toBe(0xffffff);
  });
});

test('a night sun lays the footprint across the ground, so a light level with a post casts a band, not a ruled line', () => {
  const n = night();
  const s = n.layer.nightSun(420 + 12, 90, 1350, 0.3);
  expect(s?.thick).toBe(NIGHT_THICK);
  // the pool's contact is the ground's at the feet: the cast lays none of its own (cast.ts Sun.soft)
  expect(s?.soft).toBe(true);
});

describe('the night sun\'s gate is the pool\'s reach at the camera\'s slant (track #1204)', () => {
  test('a lamp casts on feet 0.9 of its radius down x SQUASH or 0.9 across, and not on feet 0.6 of it straight down on screen', () => {
    const n = night();
    // the lamp at (420, 90), its pool 1.5 tiles across: 24 world px
    expect(n.layer.nightSun(420, 90 + 0.9 * 24 * SQUASH, 1350, 0.3)).toBeDefined();
    expect(n.layer.nightSun(420 + 0.9 * 24, 90, 1350, 0.3)).toBeDefined();
    expect(n.layer.nightSun(420, 90 + 0.6 * 24, 1350, 0.3)).toBeUndefined();
  });
});

describe('on a painted land the added light is drawn only where light lies (speed, public #1397)', () => {
  const view = { x: 100, y: 50, width: 844, height: 390, right: 944, bottom: 440 } as never;
  function painted(whole = false) {
    const sc = scene();
    const layer = new LightLayer(sc as never, keys, { floor: 0.2 }, { shade: 1, pools: 2 });
    layer.whole = whole;
    const [, pools, heads] = sc.rts as [Rec, Rec, Rec];
    return { layer, pools, heads };
  }
  /** every stamp the heads' picture holds, as the texels it can touch: one smooth glow is drawn about its texel */
  const inside = (heads: Rec) => {
    const [x, y, w, h] = heads.crop as [number, number, number, number];
    const reach = Math.ceil(headGlowEnd()) + 2;
    for (const cmd of heads.held) {
      const [, sx, sy] = cmd.split(' ').map(Number) as [number, number, number];
      expect(x).toBeLessThanOrEqual(Math.max(0, sx - reach));
      expect(y).toBeLessThanOrEqual(Math.max(0, sy - reach));
      expect(x + w).toBeGreaterThanOrEqual(Math.min(heads.w, sx + reach + 1));
      expect(y + h).toBeGreaterThanOrEqual(Math.min(heads.h, sy + reach + 1));
    }
  };

  test('a camp fire and lamps whose ground the night pool lights lay nothing in the pools, so that picture is neither made nor drawn', () => {
    const n = painted();
    n.layer.add({ kind: 'fire', x: 200, y: 150, ground: false });
    n.layer.add({ kind: 'lamp', x: 420, y: 90, head: { x: 420, y: 70 }, ground: false });
    n.layer.update(1340, view, undefined, 0, false);
    expect([n.pools.visible, n.pools.renders]).toEqual([false, 0]);
    expect(n.heads.visible).toBe(true);
    // a light with ground of its own comes into it: the picture is made and shown again
    n.layer.add({ kind: 'fire', x: 300, y: 200 });
    n.layer.update(1340, view, undefined, 16.7, false);
    expect([n.pools.visible, n.pools.renders]).toEqual([true, 1]);
  });

  test('the old way laid nothing in it either: only the clear', () => {
    const n = painted(true);
    n.layer.add({ kind: 'fire', x: 200, y: 150, ground: false });
    n.layer.add({ kind: 'lamp', x: 420, y: 90, head: { x: 420, y: 70 }, ground: false });
    n.layer.update(1340, view, undefined, 0, false);
    expect([n.pools.visible, n.pools.renders, n.pools.held]).toEqual([true, 1, []]);
    expect(n.heads.crop).toEqual([0, 0, n.heads.w, n.heads.h]);
  });

  test('the heads are drawn in the box round their glows, whole glows, at the edge of the view too', () => {
    const n = painted();
    n.layer.add({ kind: 'lamp', x: 420, y: 90, head: { x: 420, y: 70 }, ground: false });
    n.layer.update(1340, view, undefined, 0, false);
    expect(n.heads.held).toHaveLength(1);
    inside(n.heads);
    const [, , w, h] = n.heads.crop as [number, number, number, number];
    expect((w * h) / (n.heads.w * n.heads.h)).toBeLessThan(0.001);
    for (const [x, y] of [[98, 60], [940, 430], [600, 44]] as const) n.layer.add({ kind: 'lamp', x, y: y + 20, head: { x, y }, ground: false });
    n.layer.update(1340, view, undefined, 16.7, false);
    expect(n.heads.held).toHaveLength(4);
    inside(n.heads);
  });
});
