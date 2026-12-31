/** A drawn wolf at night is a body of the pool like the wild animals: lit by its own relief, with a shade on the ground under it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type Phaser from 'phaser';
import type { Bundle } from '@game/kernel';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { loadBundle } from '../../tools/test/helpers/world';
import { app } from '../src/app';
import { creatureSheets, type CreatureSprites } from '../src/clips';
import { offTheGround } from '../src/idle-air';
import { NormalMaps } from '../src/normal-maps';
import type { PoolCaster, PoolLight } from '../src/painted-pool';
import { WorldScene } from '../src/scenes/world';

vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const WOLF = 'core/base-kit:creatures/wolf_bite_left';
const LANTERN: PoolLight = { x: 200, y: 200, kind: 'lantern', seed: 1, share: 1 };

let b: Bundle;
let sheets: string[];
beforeAll(() => {
  b = loadBundle();
  sheets = creatureSheets(b.sprites as CreatureSprites, 'core/wolf');
});
beforeEach(() => {
  app.bundle = b as typeof app.bundle;
  app.painted = { baseMode: true, hold: new Set(), woodsCasters: () => undefined, riseOn: () => 0 } as unknown as typeof app.painted;
});
afterEach(() => {
  delete app.painted;
  delete (app as Partial<typeof app>).bundle;
});

/** The scene with one wolf whose drawn box is lifted `lift` over its foot, and what it asked of the maps. */
function scene(at: { x: number; y: number }, chase: string | null, lift = 0) {
  const waits = new Set<string>();
  const asked: string[][] = [];
  const spr = {
    x: at.x, y: at.y - lift, visible: true, active: true, alpha: 1, depth: at.y, flipX: false, lighting: false, displayHeight: 24,
    isCropped: false, _crop: { height: 0 }, texture: { key: WOLF }, frame: { name: '6', cutX: 0, cutY: 0, cutWidth: 160, cutHeight: 128 },
    getBounds: () => ({ x: at.x - 15, y: at.y - lift - 17, right: at.x + 15, bottom: at.y - lift + 7, width: 30, height: 24 }),
  };
  const wolf = { creature: 'core/wolf', rule: { id: 'core/bank-wolf' }, art: { foot: at, sunk: 0 }, spr };
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, hazards: [wolf], wolfSheets: new Map(), player: { active: false }, kitCasters: () => [], townCasters: () => [], plateCasters: () => [], coversOf: () => [],
    session: { state: { player: { chase: chase === null ? null : { hazard: chase } } } }, cameras: { main: { worldView: { x: 100, y: 100, right: 340, bottom: 300 } } },
    normals: { of: (key: string) => (waits.has(key) ? undefined : { rows: 1 }), here: (key: string) => !waits.has(key), also: (keys: string[]) => { asked.push([...keys]); for (const k of keys) waits.add(k); } },
  }) as unknown as { normals: NormalMaps; askWolves(n: NormalMaps): void; poolCasters(lights: readonly PoolLight[]): PoolCaster[] };
  return { ask: () => world.askWolves(world.normals), casters: (l: PoolLight = LANTERN) => world.poolCasters([l]), waits, asked, wolf, spr };
}

test('every sheet of the wolf is asked for once, when it first comes into view or begins to hunt', () => {
  const far = scene({ x: 900, y: 900 }, null);
  far.ask();
  expect(far.asked).toEqual([]);
  for (const s of [scene({ x: 210, y: 200 }, null), scene({ x: 900, y: 900 }, 'core/bank-wolf')]) {
    s.ask();
    s.ask();
    expect(s.asked).toEqual([sheets]);
  }
  expect(sheets).toContain(WOLF);
  expect(sheets.length).toBe(7);
  expect(sheets.every((k) => (b.sprites[k] as { normal?: boolean }).normal)).toBe(true);
});

test('it is a body of the pool once all its maps are here, hunting or not, and only where a light reaches it', () => {
  for (const chase of [null, 'core/bank-wolf']) {
    const s = scene({ x: 210, y: 200 }, chase);
    expect(s.casters()).toEqual([]);
    s.ask();
    s.waits.delete(WOLF);
    // the sheet it shows is here and another is not: it would be lit in one pose and not in the next
    expect(s.casters()).toEqual([]);
    s.waits.clear();
    expect(s.casters()).toHaveLength(1);
    expect(s.casters()[0]).toMatchObject({ her: false, view: { footY: 200, sole: 0 } });
    expect(s.casters({ ...LANTERN, x: 2000 })).toEqual([]);
    s.spr.visible = false;
    expect(s.casters()).toEqual([]);
  }
});

test('in its leap the shade stays on the ground under it', () => {
  const s = scene({ x: 210, y: 200 }, 'core/bank-wolf', 3);
  s.ask();
  s.waits.clear();
  offTheGround.add(s.spr);
  const [body] = s.casters();
  expect(body!.view).toMatchObject({ footY: 200, groundX: 210, by: 180 });
  expect(body!.view.sole).toBeUndefined();
});

test('crouching, only the rows that show are lit, and its ground stays where it was', () => {
  const s = scene({ x: 210, y: 200 }, 'core/bank-wolf');
  s.ask();
  s.waits.clear();
  const [up] = s.casters();
  // the picture goes down by its lowest rows, and those rows are cut off
  Object.assign(s.spr, { y: 200.5, isCropped: true, _crop: { height: 96 } });
  s.wolf.art.sunk = 0.5;
  const [low] = s.casters();
  expect(up!.view).toMatchObject({ footY: 200, cutH: 128, bh: 24 });
  expect(low!.view).toMatchObject({ footY: 200, cutH: 96, bh: 18, sole: up!.view.sole });
  expect(low!.key).not.toBe(up!.key);
});

test('maps asked for beside a list that waits go after it, each once', () => {
  const sprites = Object.fromEntries(['a', 'b', 'c'].map((k) => [k, { url: k, normal: true as const }]));
  const n = new NormalMaps({ exists: () => false } as unknown as Phaser.Textures.TextureManager, { ...sprites, plain: { url: 'plain' } });
  n.ahead(['a']);
  n.also(['b', 'a', 'plain', 'b']);
  expect(['a', 'b', 'c', 'plain'].map((k) => n.awaited(k))).toEqual([true, true, false, false]);
  expect((n as unknown as { waiting: string[] }).waiting).toEqual(['a', 'b']);
  // a new game's own list takes the place of what waits: the wolf's sheets can be asked for again, or it would wait for good
  n.ahead(['c']);
  n.also(['b']);
  expect((n as unknown as { waiting: string[] }).waiting).toEqual(['c', 'b']);
  expect(n.here('b')).toBe(false);
});

test('a new game asks for the wolf\'s maps again', () => {
  const world = readFileSync(join(__dirname, '../src/scenes/world.ts'), 'utf8');
  expect(world).toMatch(/\.ahead\(litSheets\([^]{0,220}?this\.wolfSheets\.clear\(\);/);
});
