/**
 * Her ring, her contact patch and her shadow lie on the ground while she walks: on the row her feet stand on when she stops, in every gait, race and view. A sheet with a flight in it
 * (both feet in the air) carried them up with the lifted foot (18 screen px in one frame in a side jog), and the walk's bob carried them up with the body (up to 4 art px).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

import { readPng } from '../../tools/src/pngcache';
import { app } from '../src/app';
import type { Sun } from '../src/cast';
import { SOLE_BELOW_BOTTOM, bottomRow } from '../src/contact';
import { BASE_FRAME, standSheet } from '../src/figure-base';
import { HER_SHADOW } from '../src/her-shadow';
import { footOrigin } from '../src/kitart';
import { PaintedMount } from '../src/painted';
import { PaintedPool } from '../src/painted-pool';
import { castFactor } from '../src/painted-scale';
import { WorldScene } from '../src/scenes/world';

const ART = 4;
const KIT = new URL('../../content/kit/core/', import.meta.url);
interface Clip { verb: string; race: string; view: string; anchor: [number, number]; fit_permille?: number; take?: number }
interface Sheet { file: string; w: number; h: number; frames: number; density: number; clip?: Clip }
const kit = (JSON.parse(readFileSync(new URL('kit.json', KIT), 'utf8')) as { kit: { sprites: Record<string, Sheet> } }).kit.sprites;

interface Pic { width: number; height: number; data: Uint8Array }
/** A sheet's pixels as a texture gives them: its frames and its picture. */
interface Tex { key: string; get(f: unknown): { cutX: number; cutY: number; cutWidth: number; cutHeight: number; source: { image: Pic } }; png: Pic }
const texOf = (key: string, png: Pic): Tex => ({ key, png, get: (f) => ({ cutX: Number(f) * 128, cutY: 0, cutWidth: 128, cutHeight: 128, source: { image: png } }) });
const solesOf = (png: Pic): number[] =>
  Array.from({ length: png.width / 128 }, (_, k) => bottomRow(k, 128, 128, (f, x, y) => png.data[(y * png.width + f * 128 + x) * 4 + 3]!) + SOLE_BELOW_BOTTOM);

/** A page's canvas, as far as a sheet's rows are read through it. */
const canvas = (): unknown => {
  let from: { png: Pic; x: number } | undefined;
  const c = {
    width: 0, height: 0,
    getContext: () => ({
      drawImage: (png: Pic, x: number) => { from = { png, x }; },
      getImageData: () => {
        const data = new Uint8Array(c.width * c.height * 4);
        for (let y = 0; y < c.height; y++) data.set(from!.png.data.subarray((y * from!.png.width + from!.x) * 4, (y * from!.png.width + from!.x + c.width) * 4), y * c.width * 4);
        return { data };
      },
    }),
  };
  return c;
};

/** A picture of solid columns, one a frame, each down to its own row. */
function columns(bottoms: readonly number[]): Pic {
  const png = { width: bottoms.length * 128, height: 128, data: new Uint8Array(bottoms.length * 128 * 128 * 4) };
  bottoms.forEach((b, f) => {
    for (let y = 50; y <= b; y++) for (let x = 60; x < 68; x++) png.data[(y * png.width + f * 128 + x) * 4 + 3] = 255;
  });
  return png;
}

type Row = [number, number];
interface Mount { drawnSole(p: unknown): Row; gaitGround?(p: unknown): Row | undefined }
interface Laid { ring: number[]; cast: number[]; standing: number; ends: number[]; castEnds: number[]; castStanding: number }

/**
 * Every pose of a gait's sheet laid as the scene lays it, its bob (`bob` art px, a pose) and a leap's lift in the drawing's origin, beside the figure standing on its rest sheet: the
 * ring's and the shadow's rows, art px. The scene's own gaitBelow and the mount's own drawnSole and gaitGround give them.
 */
function lay(gait: { key: string; info: Sheet; png: Pic }, rest: { key: string; info: Sheet; png: Pic }, bob: (f: number) => number = () => 0, lift = 0): Laid {
  app.bundle = { sprites: { [gait.key]: gait.info, [rest.key]: rest.info } } as never;
  for (const k of [gait.key, rest.key]) castFactor.set(k, 1);
  const tex = { [gait.key]: texOf(gait.key, gait.png), [rest.key]: texOf(rest.key, rest.png) };
  const player = { x: 100, y: 200, originX: 0.5, originY: 0, displayWidth: 0, displayHeight: 0, scaleX: 0, flipX: false, texture: tex[gait.key]!, frame: { name: '0', cutHeight: 128 } };
  const scene = Object.assign(Object.create(WorldScene.prototype), {
    session: {}, game: { loop: { frame: 0 } }, player, lift: 0, flinch: [0, 0], textures: { get: (k: string) => tex[k] }, restStand: () => ({ key: rest.key, flip: false }), bobEnds: { running: false },
  }) as { player: typeof player; lift: number; bobEnds: { running: boolean }; gaitBelow?(): number | undefined };
  const feet = new Map([gait, rest].map((s) => [s.key, { x: 0, stand: 0, sole: new Map(solesOf(s.png).map((r, f) => [String(f), r])) }]));
  const m = Object.assign(Object.create(PaintedMount.prototype), { world: scene, feetOff: feet }) as Mount;
  const show = (s: typeof gait, f: number, off: number): void => {
    const size = (128 * ((s.info.clip!.fit_permille ?? 1000) / 1000)) / s.info.density;
    Object.assign(player, { texture: tex[s.key], displayWidth: size, displayHeight: size, scaleX: size / 128 });
    player.frame.name = String(f);
    player.originY = footOrigin(s.key, player as never) - off / ART / size;
  };
  show(rest, BASE_FRAME, 0);
  const standing = m.drawnSole(player)[1] * ART;
  const castRow = (r: number): number => {
    // the cast layer's own row: the registered ground, else the frame's bottom edge less what is empty under its lowest row
    const ground = m.gaitGround?.(player);
    return (ground ? ground[1] : player.y + ((r - SOLE_BELOW_BOTTOM) / 128 - player.originY) * player.displayHeight) * ART;
  };
  const restSole = solesOf(rest.png)[BASE_FRAME]!;
  const castStanding = castRow(restSole);
  // stopped at the top of a step: she stands on her rest sheet while what is left of the lift runs out
  scene.bobEnds.running = true;
  const [ends, castEnds] = [[-3, -2, -1], [-3, -2, -1]].map((left, i) => left.map((off) => {
    show(rest, BASE_FRAME, off);
    return i === 0 ? m.drawnSole(player)[1] * ART : castRow(restSole);
  })) as [number[], number[]];
  scene.bobEnds.running = false;
  const ring: number[] = [];
  const cast: number[] = [];
  solesOf(gait.png).forEach((r, f) => {
    show(gait, f, bob(f) - lift);
    scene.lift = lift;
    ring.push(m.drawnSole(player)[1] * ART);
    cast.push(castRow(r));
  });
  return { ring, cast, standing, ends, castEnds, castStanding };
}
const travel = (v: readonly number[]): number => Math.max(...v) - Math.min(...v);
const made = (verb: string, bottoms: readonly number[]) => ({
  key: `core/base-kit:chars/human_${verb}_left`, png: columns(bottoms),
  info: { file: '', w: 128, h: 128, frames: bottoms.length, density: 4, clip: { verb, race: 'core/human', view: 'left', anchor: [64, 107] as [number, number] } },
});

const page = globalThis as { document?: unknown };
const was = page.document;
beforeAll(() => { page.document = { createElement: canvas }; });
afterAll(() => { page.document = was; });

/** the lowest rows of a jog with a flight: the planted foot travels down the screen as she comes nearer, then both feet are up to 14 rows over it */
const FLIGHT = [119, 121, 123, 118, 111, 113, 117, 118, 119, 121, 123, 118, 111, 113, 116, 118];
const STAND = [120, 120, 119, 120];

describe('the ground under her does not move while she walks', () => {
  const bob = (f: number): number => -4 * Math.abs(Math.sin((f / 8) * Math.PI));

  test.each(['jog', 'slow_walk', 'run', 'sneak'])('%s: with a flight and a bob the ring, the patch and the shadow keep the row she stands on', (verb) => {
    const { ring, cast, standing } = lay(made(verb, FLIGHT), made('idle', STAND), bob);
    expect(travel(ring)).toBeLessThan(0.001);
    expect(travel(cast)).toBeLessThan(0.001);
    // no jump as she sets off or stops
    expect(Math.abs(ring[0]! - standing)).toBeLessThan(0.001);
  });

  test('the ground stays while the lift of the last step runs out on her rest sheet', () => {
    const { standing, ends, castStanding, castEnds } = lay(made('jog', FLIGHT), made('idle', STAND), bob);
    for (const row of ends) expect(Math.abs(row - standing)).toBeLessThan(0.001);
    for (const row of castEnds) expect(Math.abs(row - castStanding)).toBeLessThan(0.001);
  });

  test('another clip keeps the frame\'s own sole, and a leap\'s lift stays in a gait\'s row', () => {
    expect(travel(lay(made('jump', FLIGHT), made('idle', STAND)).ring)).toBeGreaterThan(5);
    const [low, high] = [lay(made('jog', FLIGHT), made('idle', STAND)), lay(made('jog', FLIGHT), made('idle', STAND), () => 0, 6)];
    expect(low.ring[0]! - high.ring[0]!).toBeCloseTo(6, 6);
  });

  test('her idle arriving in the middle of a walk moves the ground to its own row in the next frame, and a frame asks for it once', () => {
    const [gait, base, idle] = [made('jog', FLIGHT), made('hit', [110]), made('idle', STAND)];
    app.bundle = { sprites: Object.fromEntries([gait, base, idle].map((s) => [s.key, s.info])) } as never;
    for (const s of [gait, base, idle]) castFactor.set(s.key, 1);
    const tex = Object.fromEntries([gait, base, idle].map((s) => [s.key, texOf(s.key, s.png)]));
    let rest = base.key;
    let asked = 0;
    const loop = { frame: 1 };
    const scene = Object.assign(Object.create(WorldScene.prototype), {
      session: {}, game: { loop }, player: { texture: tex[gait.key] }, lift: 0, flinch: [0, 0], textures: { get: (k: string) => tex[k] }, restStand: () => { asked++; return { key: rest, flip: false }; },
    }) as { gaitBelow(): number; lift: number };
    const before = scene.gaitBelow();
    // a lift within the frame counts at once, the row is not asked for again
    scene.lift = 4;
    expect(scene.gaitBelow()).toBeLessThan(before);
    scene.lift = 0;
    expect(asked).toBe(1);
    rest = idle.key;
    loop.frame++;
    expect(scene.gaitBelow()).toBeGreaterThan(before + 1);
  });
});

describe('every gait sheet of the game', () => {
  const gaits = Object.entries(kit).filter(([, s]) => s.clip && /^(jog|slow_walk|run|sneak)$/.test(s.clip.verb));
  const read = (name: string) => ({ key: `core/base-kit:${name}`, info: kit[name]!, png: readPng(fileURLToPath(new URL(kit[name]!.file, KIT))) });

  test('there are some, of every race', () => {
    expect(gaits.length).toBeGreaterThan(20);
    expect(new Set(gaits.map(([, s]) => s.clip!.race)).size).toBeGreaterThanOrEqual(3);
  });

  test.each(gaits.map(([name]) => name))('%s keeps its ring and its shadow on the standing row under a 4 px bob', (name) => {
    const { race, view } = kit[name]!.clip!;
    // what she rests on, as figure-base.ts restSheet has it: her idle in this view, else frame 0 of her base body's sheet
    const idle = Object.entries(kit).find(([, s]) => s.clip?.verb === 'idle' && s.clip.race === race && s.clip.view === view && !s.clip.take)?.[0];
    const base = standSheet(`chars/${race.split('/')[1]}_down`, ({ left: 'left', front: 'down', back: 'up' } as const)[view as 'left' | 'front' | 'back'])!.key;
    const rest = idle ?? base;
    expect(kit[rest], `${race} ${view} has a sheet to rest on`).toBeDefined();
    const { ring, cast, standing, ends } = lay(read(name), read(rest), (k) => (k % 2 ? -4 : 0));
    expect(travel(ring)).toBeLessThanOrEqual(1);
    expect(travel(cast)).toBeLessThanOrEqual(1);
    expect(Math.abs(ring[0]! - standing)).toBeLessThanOrEqual(1);
    for (const row of ends) expect(Math.abs(row - standing)).toBeLessThanOrEqual(1);
  });
});

describe('by night, in the pool\'s own light', () => {
  /** her body 8 art px wide, its lowest foot on land row 139 - `up`, her place's row 130 */
  const tex = (up: number) => {
    const w = 8, h = 40;
    const mask = new Uint8Array(w * h).fill(1);
    return { place: `f${up},100,${100 - up}`, full: mask, raster: { x: 100, y: 100 - up, w, h, foot: 130, mask, n: new Float32Array(0), cx: 104, cy: 120, count: w * h, lying: false } };
  };
  const sun: Sun & { light: number } = { up: true, sx: 0.8, sy: 0, length: 0.8, alpha: 1, thick: HER_SHADOW.depth, soft: true, light: 0 };
  interface Pool {
    dropOf(ct: unknown, cs: { below?: number }): number;
    herShadesOf(ct: unknown, suns: unknown[], blur: number, mine: boolean, foot: undefined, round: boolean, drop: number): { key: string; sh: { y: number; h: number } }[];
  }
  const pool = (): Pool =>
    Object.assign(Object.create(PaintedPool.prototype), { boxes: [{}], herShades: new Map(), herShapes: new Map(), counters: { herReuse: 0, herCast: 0, herCastHer: 0 }, verifyKeep: false }) as Pool;

  test('her shade lies on one row, however high the feet are', () => {
    const p = pool();
    const rowsOf = [0, 3, 9].map((up) => {
      const ct = tex(up);
      const drop = p.dropOf(ct, { below: 9 });
      expect(drop).toBe(up);
      return p.herShadesOf(ct, [sun], 0, true, undefined, false, drop)[0]!.sh.y;
    });
    expect(new Set(rowsOf).size).toBe(1);
  });

  test('the torch in her hand and a light like it keep each their own shape', () => {
    const p = pool();
    const ends = (heel: boolean): number => {
      const sh = p.herShadesOf(tex(0), [heel ? { ...sun, heel } : sun], 0, true, undefined, false, 0)[0]!.sh;
      return sh.y + sh.h - 1;
    };
    const block = ends(false);
    expect(ends(true)).toBeLessThan(block);
    expect(ends(false)).toBe(block);
  });

  test('on another sheet nothing comes down', () => expect(pool().dropOf(tex(9), {})).toBe(0));
});
