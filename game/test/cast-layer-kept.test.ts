/**
 * A standing caster's draw is worked out again only when one of its numbers moved (speed sweep, the shadows' step 2). Held here against the rule as it was: a key of every caster's
 * frame, side, light, rest and place, built anew each frame, and a plane painted when that key changed. Over a walk with everything that moves a shadow in it, the planes are
 * painted on the same frames and with the same draws.
 */
import { describe, expect, it, vi } from 'vitest';
import { CastLayer, type Caster } from '../src/cast-layer';
import { SUN_TODAY, footRows, sunAt, sunKey, type Shadow, type Sun } from '../src/cast';
import { daySun } from '../src/day-light';
import { PaintedMount } from '../src/painted';
import { wearsBodyLight } from '../src/light';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const chain = (): unknown => {
  const c: unknown = new Proxy(() => c, { get: (_t, k) => (k === 'then' ? undefined : c), apply: () => c });
  return c;
};

type Name = 'under' | 'standing';
interface Drawn { x: number; y: number; drop: number; shadow: Shadow }
interface Rig {
  casters: Caster[];
  multiply: { tint: number; blur: number } | undefined;
  flat: boolean;
  night: (x: number, y: number) => Sun | undefined;
  counters: { laid: number };
  view: { x: number; y: number; width: number; height: number };
  /** what was painted since it was last emptied */
  paints: { name: Name; draws: Drawn[] }[];
  update(minute: number): void;
  hide(): void;
  shadowFor(maskKey: string, frame: unknown, density: number, flip: boolean, sun: Sun, own: string, rest: string): Shadow | null;
  shadows: Map<string, Shadow>;
}

const DENSITY = 4;
const VIEW = { width: 240, height: 135 };

/** A light a little east of the middle: its sun turns with the place, and it moves when `at` does. */
const lamp = { at: 150 };
const nightSun = (x: number, y: number): Sun | undefined => (Math.hypot(x - lamp.at, y - 80) > 150 ? undefined : { up: true, sx: (x - lamp.at) / 100, sy: (y - 80) / 100, length: 1, alpha: 0.3 });

function rig(casters: Caster[]): Rig {
  const l = Object.create(CastLayer.prototype) as Rig & Record<string, unknown>;
  const plane = (name: Name) => ({ name, key: 'p', tex: chain(), depth: 0, cells: [], used: 0, contact: chain(), painted: '', keys: [], liftKey: '', at: { x: 0, y: 0 } });
  const area = { x: 0, y: 0, right: 0, bottom: 0, setTo(x: number, y: number, w: number, h: number) { Object.assign(this, { x, y, right: x + w, bottom: y + h }); return this; } };
  const view = { x: 0, y: 0, ...VIEW };
  const paints: Rig['paints'] = [];
  Object.assign(l, {
    scene: { cameras: { main: { worldView: view } } }, view, paints, casters,
    sun: SUN_TODAY, density: DENSITY, densityOf: () => DENSITY, flat: false, multiply: { tint: 0xffffff, blur: 1.8 },
    planes: { under: plane('under'), standing: plane('standing') },
    shadows: new Map(), masks: new Map(), shadowsSun: '', owns: new Map(), ownTex: new Map(), bodies: new Map(), placedSet: new Set(), litSet: new Set(),
    draws: { under: [], standing: [] }, movedPlanes: { under: false, standing: false }, areaRect: area,
    counters: { passed: 0, nightSuns: 0, reachChecked: 0, reachWrong: 0, laid: 0 }, verify: false,
    fit: { caster: undefined, frame: undefined, box: new Float64Array(5) },
    night: nightSun,
    // a silhouette by the frame's own number, with clear rows under its feet
    solidOf: (_s: unknown, f: { cutWidth: number; cutHeight: number; name: string }) => Uint8Array.from({ length: f.cutWidth * f.cutHeight }, (_, i) => {
      const [x, y] = [i % f.cutWidth, Math.floor(i / f.cutWidth)];
      return f.name !== 'empty' && y < f.cutHeight - 3 && Math.abs(x - f.cutWidth / 2) < 4 + ((y + Number(f.name) * 5) % 9) ? 1 : 0;
    }),
    paint: (p: { name: Name }, draws: readonly Drawn[]) => paints.push({ name: p.name, draws: draws.map((d) => ({ x: d.x, y: d.y, drop: d.drop, shadow: d.shadow })) }),
  });
  return l;
}

const frames = ['0', '1', '2', 'empty'].map((name) => ({ name, cutWidth: 40, cutHeight: 64, cutX: 0, cutY: 0, source: { image: {} } }));
function land(): Caster[] {
  let seed = 11;
  const r = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  return Array.from({ length: 70 }, (_, i) => {
    const image = {
      visible: true, alpha: 1, x: r(600) + r(4) / 4, y: r(400) + r(4) / 4, originX: 0.5, originY: 1, flipX: r(3) === 0,
      texture: { key: `t${i % 5}`, get: () => frames[0], has: () => false }, frame: frames[i % 23 === 0 ? 3 : i % 3], getData: () => undefined,
    };
    return { image, layer: i % 6 === 0 ? 'under' : 'standing', mode: 'static', enabled: true, body: false, rest: i % 9 === 0 ? 'lying' : i % 11 === 0 ? 'sunk' : 'standing' } as unknown as Caster;
  });
}

/** The rule as it was: every caster in reach gives its key and its draw anew. */
function oldRule(l: Rig, minute: number): Record<Name, { sig: string; draws: Drawn[] }> {
  const day = daySun(sunAt(SUN_TODAY, minute), 0);
  const shear = day.up ? sunKey(day) : 'night';
  const SNAP = 64;
  const [ox, oy] = [Math.floor(l.view.x / SNAP) * SNAP, Math.floor(l.view.y / SNAP) * SNAP];
  const [ww, wh] = [(Math.ceil(VIEW.width / SNAP) + 1) * SNAP, (Math.ceil(VIEW.height / SNAP) + 1) * SNAP];
  const head = `${shear}|${ox},${oy},${ww},${wh}|${l.multiply?.blur ?? 0}${l.flat ? '|flat' : ''}`;
  const out: Record<Name, { sig: string; draws: Drawn[] }> = { under: { sig: head, draws: [] }, standing: { sig: head, draws: [] } };
  for (const c of l.casters) {
    const img = c.image;
    if (!c.enabled || !img.visible || img.alpha <= 0.01) continue;
    const f = img.frame as unknown as (typeof frames)[number];
    const [w, h] = [f.cutWidth / DENSITY, f.cutHeight / DENSITY];
    const feet = c.ground?.[1] ?? (l.multiply ? img.y + (1 - img.originY) * h : img.y) + (c.lift ?? 0);
    const left = img.x - w / 2;
    if (!(left + w >= ox - 8 && left <= ox + ww + 8 && feet >= oy - 8 && feet - h <= oy + wh + 8)) continue;
    const sun = day.up ? day : nightSun(...((c.ground ?? [img.x, img.y]) as [number, number]));
    if (!sun) continue;
    const own = day.up ? '' : `@${sunKey(sun)}`;
    const rest = l.flat ? 'standing' : c.rest;
    const maskKey = `${img.texture.key}#${f.name}`;
    const shadow = l.shadowFor(maskKey, f, DENSITY, img.flipX, sun, `${own}${shear}`, rest);
    if (!shadow || (shadow.spans.length === 0 && shadow.contact.length === 0)) continue;
    const x = Math.round((left - ox) * DENSITY);
    const y = footRows(Math.round((feet - oy) * DENSITY), shadow).shadow;
    const drop = l.multiply && rest === 'standing' ? Math.trunc(h * DENSITY * 0.03) : 0;
    out[c.layer].draws.push({ x, y, drop, shadow });
    out[c.layer].sig += `|${maskKey}${img.flipX ? '~' : ''}${own}${rest === 'standing' ? '' : `:${rest}`}@${x},${y}+${drop}`;
  }
  return out;
}

describe('where a caster\'s night light is looked up', () => {
  it('hers at her place, whether a gait\'s ground is set or not, so her shadow does not turn as she starts or stops', () => {
    const [her] = land();
    const asked: [number, number][] = [];
    Object.assign(her!, { enabled: true, suns: (x: number, y: number) => { asked.push([x, y]); return []; } });
    Object.assign(her!.image, { x: 100, y: 60, visible: true, alpha: 1 });
    const l = rig([her!]);
    l.update(1400);
    her!.ground = [100, 74];
    l.update(1400);
    expect(asked).toEqual([[100, 60], [100, 60]]);
  });
});

describe('a standing caster\'s draw is kept while its numbers stand', () => {
  it('paints the same planes on the same frames with the same draws as a key built anew each frame, over a walk by day and by night', () => {
    const now = rig(land());
    const ref = rig(land());
    const last: Record<Name, string> = { under: '', standing: '' };
    /** how many shadows each plane held at its last paint: a plane with none then and none now is empty and is left alone */
    const held: Record<Name, number> = { under: 0, standing: 0 };
    const seen = { painted: 0, left: 0, draws: 0, bare: 0 };
    let seed = 5;
    const r = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    /** one thing that moves a shadow, done to both lands alike */
    const both = (fn: (l: Rig) => void): void => [now, ref].forEach(fn);
    for (let step = 0; step < 900; step++) {
      const minute = step < 450 ? 600 + Math.floor(step / 20) * 5 : 1400 + Math.floor((step - 450) / 60);
      both((l) => Object.assign(l.view, { x: 20 + Math.min(step, 700) * 0.4, y: 10 + (step % 300) * 0.3 }));
      const [what, who, by] = [r(40), r(70), r(9) - 4];
      both((l) => {
        const c = l.casters[who % l.casters.length]!;
        const img = c.image as unknown as { x: number; y: number; flipX: boolean; visible: boolean; alpha: number; frame: unknown; texture: { key: string } };
        if (what === 0 || what > 33) img.x += by / 8; // half a pixel of the layer at the least
        else if (what === 1) img.y += by;
        else if (what === 2) img.flipX = !img.flipX;
        else if (what === 3) img.visible = !img.visible;
        else if (what === 4) img.frame = frames[who % 4 === 3 ? 0 : (who + step) % 4];
        else if (what === 5) img.texture = { ...img.texture, key: `t${(who + step) % 5}` };
        else if (what === 6) c.enabled = !c.enabled;
        else if (what === 7) c.lift = by;
        else if (what === 8) img.alpha = img.alpha === 1 ? 0 : 1;
        else if (what === 9 && who < 12) l.multiply = { tint: 0xffffff, blur: 1 + (who % 3) };
        else if (what === 10 && who < 8) l.flat = !l.flat;
        else if (what === 11 && who < 8) l.multiply = l.multiply ? undefined : { tint: 0xffffff, blur: 1.8 };
        else if (what === 12) c.ground = c.ground ? undefined : [img.x, img.y + by];
        else if (what === 13 && who < 6) l.casters.splice(who, 1);
      });
      if (what === 14) lamp.at += by;
      if (what === 15 && who < 10) {
        now.hide();
        last.under = last.standing = '';
      }
      now.paints.length = 0;
      now.update(minute);
      const want = oldRule(ref, minute);
      for (const name of ['under', 'standing'] as const) {
        const painted = now.paints.filter((p) => p.name === name);
        const bare = want[name].draws.length === 0 && held[name] === 0;
        if (bare && want[name].sig !== last[name]) seen.bare++;
        expect(painted.length, `step ${step}, ${name}`).toBe(want[name].sig !== last[name] && !bare ? 1 : 0);
        if (painted[0]) {
          expect(painted[0].draws, `step ${step}, ${name}`).toEqual(want[name].draws);
          held[name] = painted[0].draws.length;
        }
        seen[painted[0] ? 'painted' : 'left']++;
        seen.draws += want[name].draws.length;
        last[name] = want[name].sig;
      }
    }
    // the walk must hold both kinds of frame, and the draws made must be a small part of the draws laid
    expect(seen.painted).toBeGreaterThan(100);
    expect(seen.left).toBeGreaterThan(400);
    // and frames where a new sun, view or light met an empty plane
    expect(seen.bare).toBeGreaterThan(0);
    expect(now.counters.laid).toBeLessThan(seen.draws / 4);
  });

  it('a paint that throws is tried again on the next frame', () => {
    const l = rig(land()) as Rig & { paint: unknown };
    const paint = l.paint;
    l.paint = () => { throw new Error('lost'); };
    expect(() => l.update(600)).toThrow('lost');
    l.paint = paint;
    l.update(600);
    expect(l.paints.map((p) => p.name)).toEqual(['under', 'standing']);
    l.update(600);
    expect(l.paints).toHaveLength(2);
  });

  it('an empty plane is left alone: not painted at a new sun, not lifted by a drifting cloud, and painted once as its last shadow leaves', () => {
    const standing = land().filter((c) => c.layer === 'standing');
    const l = rig(standing) as Rig & { relift: unknown; multiply: { tint: number; blur: number; lift?: { key(): string } } };
    const lifted: Name[] = [];
    l.relift = (p: { name: Name }) => lifted.push(p.name);
    let cloud = 0;
    l.multiply = { tint: 0xffffff, blur: 1.8, lift: { key: () => `c${cloud}` } };
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1e6);
    try {
      // the plane under things has never held a shadow: the first frame does not paint it, and a new sun does not either
      l.update(600);
      l.update(700);
      expect(l.paints.map((p) => p.name)).toEqual(['standing', 'standing']);
      // a cloud drifts: the plane with shadows is cut again, the empty one is not
      cloud++;
      l.update(700);
      expect(lifted).toEqual(['standing']);
      // the last shadows leave the standing plane: it is painted once, empty, and then left alone through a new sun and a drift
      l.paints.length = 0;
      for (const c of standing) (c.image as unknown as { visible: boolean }).visible = false;
      l.update(700);
      expect(l.paints.map((p) => [p.name, p.draws.length])).toEqual([['standing', 0]]);
      const told = (): number => (l as unknown as { version: number }).version;
      let v = told();
      cloud++;
      l.update(760);
      // the readers of the shadows' copies are still told, once a plane, as a paint would have told them: the copies hold the walls' shade too
      expect(told()).toBe(v + 2);
      l.update(820);
      expect(told()).toBe(v + 4);
      expect(l.paints).toHaveLength(1);
      expect(lifted).toEqual(['standing']);
      // a drift under the same sun tells them too, and a frame with nothing new does not
      v = told();
      cloud++;
      l.update(820);
      expect(told()).toBe(v + 2);
      l.update(820);
      expect(told()).toBe(v + 2);
      expect(l.paints).toHaveLength(1);
      expect(lifted).toEqual(['standing']);
      // a shadow comes back: painted again
      for (const c of standing) (c.image as unknown as { visible: boolean }).visible = true;
      l.update(820);
      expect(l.paints.map((p) => p.name)).toEqual(['standing', 'standing']);
      expect(l.paints[1]!.draws.length).toBeGreaterThan(0);
    } finally {
      clock.mockRestore();
    }
  });

  it('a caster taken out leaves no shadow behind, and only the planes that showed it are painted again', () => {
    const l = rig(land()) as Rig & { remove(image: unknown): void };
    l.update(600);
    const gone = l.casters.find((c) => c.layer === 'standing' && c.laid)!;
    const before = l.paints.find((p) => p.name === 'standing')!.draws.length;
    l.paints.length = 0;
    l.remove(gone.image);
    l.remove(gone.image);
    expect(l.casters).not.toContain(gone);
    l.update(600);
    expect(l.paints.map((p) => [p.name, p.draws.length])).toEqual([['standing', before - 1]]);
    l.update(600);
    expect(l.paints).toHaveLength(1);
  });

  it('a picture shown at a share of its size casts at that share, from the same foot', () => {
    const one = land().find((c) => c.layer === 'standing' && c.rest === 'standing')!;
    Object.assign(one.image, { x: 120, y: 80 });
    const [whole, small] = [rig([{ ...one }]), rig([{ ...one, share: 0.5 }])];
    const box = (l: Rig): { w: number; foot: number } => {
      l.update(600);
      const d = l.paints.flatMap((p) => p.draws)[0]!;
      const low = Math.max(...d.shadow.spans.map((s) => s.y));
      const row = d.shadow.spans.filter((s) => s.y === low);
      return { w: Math.max(...row.map((s) => s.x + s.w)) - Math.min(...row.map((s) => s.x)), foot: d.y };
    };
    const [a, b] = [box(whole), box(small)];
    expect(b.w).toBeLessThan(a.w * 0.7);
    expect(b.w).toBeGreaterThan(a.w * 0.3);
    expect(Math.abs(a.foot - b.foot)).toBeLessThanOrEqual(3);
  });
});

/** STYLE 4's body light is a flat copy of a person that takes no light: right in the pixel world, a daylight edge round a night-dark body on a painted land (Maru at 22:00) */
describe('a townsperson\'s body light', () => {
  it.each([['noon', 720, 0], ['17:00', 1020, 1], ['22:00, in reach of the rig\'s lamp', 1320, 1]] as const)('at %s: laid in the pixel world as the sun or lamp stands, never made on a painted land', (_name, minute, laid) => {
    const made: string[] = [];
    const px = { data: new Uint8ClampedArray(40 * 64 * 4).fill(255), width: 40, height: 64 };
    const ctx = { drawImage: () => undefined, createImageData: () => ({ data: new Uint8ClampedArray(40 * 64 * 4) }), getImageData: () => px };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    try {
      for (const painted of [false, true]) {
        made.length = 0;
        const texture = { key: 'core/base-kit:chars/maru_idle_front', get: () => frames[0], has: () => false, getSourceImage: () => ({ width: 40, height: 64 }), getFrameNames: () => ['0'] };
        const image = { visible: true, alpha: 1, x: 60, y: 60, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, angle: 0, depth: 60, flipX: false, isTinted: false, texture, frame: frames[0], getData: () => undefined };
        const l = rig([{ image, layer: 'standing', mode: 'rest', enabled: true, body: wearsBodyLight(true, painted), rest: 'standing' } as unknown as Caster]);
        // the painted land's shadow tint and blur, which the pixel world has none of
        if (!painted) l.multiply = undefined;
        Object.assign(l, {
          bodyTex: new Set(),
          scene: { cameras: { main: { worldView: l.view } }, game: chain(), add: { image: () => chain() }, textures: { get: () => texture, exists: () => false, createCanvas: (key: string) => (made.push(key), chain()) } },
        });
        l.update(minute);
        expect(made.filter((k) => k.startsWith('body:'))).toHaveLength(painted ? 0 : laid);
        // its shadow is laid all the same
        expect(l.paints.flatMap((p) => p.draws)).toHaveLength(1);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

it('keeps each multipart tree shadow for the full step over 100 refreshes', () => {
  const casters = land().slice(0, 16);
  const layer = rig(casters);
  const objects = casters.map((caster, i) => {
    const x = 400 + 24 * i;
    const image = caster.image;
    Object.assign(caster, { mode: 'drawn', layer: 'standing', rest: 'standing' });
    Object.assign(image, {
      visible: true, flipX: false, frame: frames[0],
      setScale() { return this; },
      setPosition(x: number, y: number) { Object.assign(this, { x, y }); return this; },
      setAngle() { return this; },
    });
    return { i, kind: 'oak', x0: x, y0: 240, fx: x + 12, fy: 302, w: 40, h: 64 };
  });
  const trees = objects.slice(0, 12).map((trunk, i) => ({
    trunk, parts: i < 4 ? [trunk, objects[i + 12]!] : [trunk], box: trunk,
  }));
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    x0: 0, y0: 0, sprites: casters.map((c) => c.image), spriteObj: objects,
    world: { cast: { of: (image: Caster['image']) => casters.find((c) => c.image === image) } },
    paintedTrees: new Map(trees.map((tree, i) => [`${i},0`, tree])),
    felled: new Set(), alteredTrees: new Map(), fallBoxes: [], meshes: new Map(), seatsOfPiece: new Map(),
  }) as unknown as Pick<PaintedMount, 'growTree'>;

  const generated = new Set<Shadow>();
  for (let refresh = 0; refresh < 100; refresh++) {
    const size = 23 / 32 + (refresh - 50) / 10_000;
    trees.forEach((_, i) => mount.growTree(i, 0, size, 0.65, false));
    layer.update(720);
    for (const caster of casters) if (caster.grownShadow) generated.add(caster.grownShadow.shadow);
  }
  expect(layer.counters.laid).toBe(32);
  expect(generated.size).toBe(32);
  expect(layer.paints.filter((p) => p.name === 'standing')).toHaveLength(2);

  const shadow = layer.paints.at(-1)!.draws[0]!.shadow;
  layer.view.x = 64;
  layer.update(720);
  expect(layer.paints.at(-1)!.draws[0]!.shadow).toBe(shadow);
  layer.view.x = 0;
  layer.update(720);
  expect(layer.paints.at(-1)!.draws[0]!.shadow).toBe(shadow);
});
