/**
 * The person's night lift by a twin (body-twins.ts, light.ts twinLift; #1618, BODY_NIGHT, the manager's ruling of 21.12). A twin is a thing of no list the world keeps: the scene's
 * children hold one layer a person (no texture), and the sprite lives inside it, so the cast layer, the pool's casters, the shadows, the see-through masks and the picking, which
 * all read `scene.children.list` for sprites and images with a texture, never see it.
 */
import { describe, expect, test, vi } from 'vitest';

import { BodyTwins, TWIN_STEP, twinAlphaOf, type TwinSource } from '../src/body-twins';

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, GameObjects: {} } }));

function sprite(): Record<string, unknown> {
  const s: Record<string, unknown> = { texture: { key: 'a' }, frame: { name: 0 }, alpha: 1, lighting: false, blend: 0 };
  const chain = (k: string) => (...a: unknown[]) => { s[k] = a.length === 1 ? a[0] : a; return s; };
  for (const [m, k] of [['setPosition', 'pos'], ['setOrigin', 'origin'], ['setScale', 'scale'], ['setAngle', 'angle'], ['setFlip', 'flip'], ['setBlendMode', 'blend'], ['setLighting', 'lighting'], ['setAlpha', 'alpha'], ['setTint', 'tintTopLeft']] as const) s[m] = chain(k);
  s.setTexture = (key: string, f: string | number) => { s.texture = { key }; s.frame = { name: f }; return s; };
  return s;
}

function fake(): { scene: never; children: unknown[]; made: Record<string, unknown>[]; layers: Record<string, unknown>[] } {
  const children: unknown[] = [];
  const made: Record<string, unknown>[] = [];
  const layers: Record<string, unknown>[] = [];
  const scene = {
    textures: { exists: () => true },
    children: { list: children },
    make: { sprite: (_c: unknown, add: boolean) => { const s = sprite(); made.push(s); if (add !== false) children.push(s); return s; } },
    add: {
      layer: (list: unknown[]) => {
        const l: Record<string, unknown> = { list, depth: 0, visible: true, setDepth(d: number) { l.depth = d; return l; }, setVisible(v: boolean) { l.visible = v; return l; }, destroy() { const i = children.indexOf(l); if (i >= 0) children.splice(i, 1); } };
        layers.push(l);
        children.push(l);
        return l;
      },
    },
  };
  return { scene: scene as never, children, made, layers };
}

const person = (o: Partial<TwinSource> = {}): TwinSource => ({ texture: { key: 'core/elder' }, frame: { name: 3 }, x: 10, y: 20, originX: 0.5, originY: 1, scaleX: 0.25, scaleY: 0.25, angle: 0, flipX: true, flipY: false, depth: 7, visible: true, active: true, alpha: 1, ...o });

describe('a twin copies its person and adds its lift', () => {
  test('its alpha is the lift less 1 times the person\'s own alpha; none under a lift of 1', () => {
    expect(twinAlphaOf(1.3, 1)).toBeCloseTo(0.3, 6);
    expect(twinAlphaOf(1.3, 0.5)).toBeCloseTo(0.15, 6);
    expect(twinAlphaOf(1, 1)).toBe(0);
  });
  test('made loose, added ADD-blended and lit, in step with the person: frame, place, flip, depth just over it', () => {
    const f = fake();
    const t = new BodyTwins(f.scene);
    const p = person();
    t.update(new Map([[p, 1.3]]));
    expect(t.count).toBe(1);
    const spr = f.made[0]!;
    expect(spr.lighting).toBe(true);
    expect(spr.blend).toBe(1);
    expect(spr.alpha).toBeCloseTo(0.3, 6);
    expect(spr.flip).toEqual([true, false]);
    expect(f.layers[0]!.depth).toBeCloseTo(7 + TWIN_STEP, 9);
    p.frame = { name: 4 };
    p.x = 12;
    t.update(new Map([[p, 1.3]]));
    expect((spr.frame as { name: number }).name).toBe(4);
    expect(spr.pos).toEqual([12, 20]);
  });
  test('none while the lift is 1 (BODY_NIGHT off, or day), and a person gone loses its twin', () => {
    const f = fake();
    const t = new BodyTwins(f.scene);
    const p = person();
    t.update(new Map([[p, 1]]));
    expect(t.count).toBe(0);
    expect(f.children.length).toBe(0);
    t.update(new Map([[p, 1.3]]));
    expect(f.children.length).toBe(1);
    t.update(new Map([[p, 1]]));
    expect(t.count).toBe(0);
    expect(f.children.length).toBe(0);
    t.update(new Map([[p, 1.3]]));
    t.update(new Map());
    expect(t.count).toBe(0);
  });
  test('it wears its person\'s tint, and none once the person\'s is gone', () => {
    const f = fake();
    const t = new BodyTwins(f.scene);
    const p = person({ tintTopLeft: 0x998877 });
    t.update(new Map([[p, 1.3]]));
    expect(f.made[0]!.tintTopLeft).toBe(0x998877);
    p.tintTopLeft = 0xffffff;
    t.update(new Map([[p, 1.3]]));
    expect(f.made[0]!.tintTopLeft).toBe(0xffffff);
  });
  test('hidden while its person is', () => {
    const f = fake();
    const t = new BodyTwins(f.scene);
    const p = person({ visible: false });
    t.update(new Map([[p, 1.3]]));
    expect(f.layers[0]!.visible).toBe(false);
  });
});

describe('a twin is in no list the world reads', () => {
  const setup = () => {
    const f = fake();
    const t = new BodyTwins(f.scene);
    t.update(new Map([[person(), 1.3], [person({ texture: { key: 'core/trader' } }), 1.3]]));
    return { f, t };
  };
  test('the cast layer takes only what is added to it (cast.add), and the twin is never passed to it: it is no child of the scene', () => {
    const { f, t } = setup();
    for (const s of t.sprites()) expect(f.children).not.toContain(s);
  });
  test('the pool\'s casters read the scene\'s children for sprites with a texture: the one new child is a layer with none', () => {
    const { f } = setup();
    expect(f.children.length).toBe(2);
    for (const c of f.children as { texture?: unknown }[]) expect(c.texture).toBeUndefined();
  });
  test('the shadows (her-shadow, the contacts) read the pool\'s casters and the cast layer: neither lists a twin', () => {
    const { f, t } = setup();
    const listed = (f.children as { list?: unknown[] }[]).flatMap((c) => c.list ?? []);
    expect(listed.length).toBe(t.count);
    for (const s of t.sprites()) expect(f.children.some((c) => c === s)).toBe(false);
  });
  test('the see-through masks and the foot rows (painted.ts, painted-occlude) read the children by texture key: a layer has none, so a twin is never cut or reordered', () => {
    const { f } = setup();
    for (const c of f.children as { texture?: { key?: string } }[]) expect(c.texture?.key).toBeUndefined();
  });
  test('the picking (target-ring, the pointer) reads the children for plants and interactive objects: the twin is made with no input and stands inside the layer', () => {
    const { f, t } = setup();
    for (const s of t.sprites()) expect((s as { input?: unknown }).input).toBeUndefined();
    expect(f.children.every((c) => !t.sprites().includes(c as never))).toBe(true);
  });
});
