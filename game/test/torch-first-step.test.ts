/** By torch she is lit as a body on every frame she shows: the light maps of the sheets she stands and walks on are here before the first step, fetched a few steps a frame. */
import type { Bundle, SpriteInfo } from '@game/kernel';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import bundle from '../src/generated/bundle.json';
import { app } from '../src/app';
import { type ClipSprite, type ClipSprites, gaitPose, gaitSheets } from '../src/clips';
import { figureSheets, restSheet, walkLookSheet } from '../src/figure-base';
import { castScaled } from '../src/painted-scale';
import { WorldScene } from '../src/scenes/world';
import { poseSheet } from '../src/walking';

// everything of Phaser's, and every helper of the scene the test does not name, is a stand-in that takes any call
const { stub } = vi.hoisted(() => {
  const any: unknown = new Proxy(class {}, {
    get: (target, key) => (key === 'then' || key === Symbol.iterator ? undefined : key === 'prototype' ? target.prototype : key === Symbol.toPrimitive ? () => 0 : any),
    apply: () => any,
    set: () => true,
  });
  return { stub: any };
});
vi.mock('phaser', () => new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? stub)), has: () => true }));

const b = { ...bundle, sprites: castScaled({ ...bundle.sprites } as unknown as Record<string, SpriteInfo>) } as unknown as Bundle;
const sprites = b.sprites as unknown as Record<string, ClipSprite & { normal?: true }>;
const DIRS = ['down', 'left', 'right', 'up'] as const;
type Dir = (typeof DIRS)[number];
const RACES = ['core/human', 'core/elf', 'core/skeleton'];
const FRAME_MS = 16;

let frame = 0;
let clock = 0;
/** the pictures on the line: each lands `line(url)` frames after it is asked for */
let coming: { at: number; land: () => void }[] = [];
let line: (url: string) => number = () => 3;

beforeEach(() => {
  frame = clock = 0;
  coming = [];
  line = () => 3;
  vi.stubGlobal('window', { location: { search: '' } });
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
  const canvas = () => ({ width: 0, height: 0, getContext: () => ({ drawImage: () => undefined, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) }) });
  vi.stubGlobal('document', { createElement: canvas });
  vi.stubGlobal('Image', class {
    onload?: () => void;
    width = 0;
    height = 0;
    set src(url: string) {
      const info = Object.values(sprites).find((s) => s.url.replace(/\.png$/, '_n.png') === url)!;
      this.width = (info.w * info.frames) / 2;
      this.height = info.h / 2;
      coming.push({ at: frame + line(url), land: () => this.onload?.() });
    }
  });
  // a quarter of a millisecond passes at each look at the clock, so a frame's share is the same on every machine
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 0.25));
  app.painted = stub as typeof app.painted;
  app.ui = { blocking: false } as typeof app.ui;
});
afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The scene woken by night with every sheet here, one frame at a time in the order of `update`: the sheet is shown, then the maps are asked for, then the pool lights her. */
function night(race: string, look = 0) {
  const uploads: number[] = [];
  const given: number[] = [];
  const lit = new Set<string>();
  const time = { now: 0 };
  const player = {
    texture: { key: '' }, frame: { name: '0' }, flipX: false, scaleX: 1, scaleY: 1,
    setVisible: () => undefined, setFlipX: () => undefined, setScale: () => undefined, getData: () => 1, setData: () => undefined,
    setTexture: (key: string) => void (player.texture = { key }),
  };
  const own: Record<string, unknown> = {
    b, unbind: [], look: 'down', time, player, night: 1, normals: undefined, wild: undefined, people: [], torchHeld: false, heldBack: new Map(),
    textures: {
      exists: () => true,
      get: (key: string) => ({
        getSourceImage: () => ({ width: sprites[key]!.w * sprites[key]!.frames, height: sprites[key]!.h }),
        setDataSource: (img: { width: number; height: number }) => {
          lit.add(key);
          given[frame] = (given[frame] ?? 0) + 1;
          uploads[frame] = (uploads[frame] ?? 0) + img.width * img.height * 4;
        },
      }),
    },
    kitCasters: () => [], standOnFeet: () => undefined, sortPlayer: () => undefined, carryFigure: () => false, stepOutOfBlocks: () => false, placePlayer: () => undefined, refresh: () => undefined,
    loadClips: () => undefined, room: undefined, entering: false, peek: { active: false, end: () => undefined }, wakeHeld: undefined, restLoop: undefined, hazards: [], fires: new Map(), campFireAir: new Map(),
  };
  const world = new Proxy(own, {
    get: (t, k) => (k in t ? t[k as string] : k in WorldScene.prototype ? (WorldScene.prototype as unknown as Record<string | symbol, unknown>)[k] : stub),
    set: (t, k, v) => ((t[k as string] = v), true),
  }) as unknown as { bind(s: unknown): void; showPlayer(k: string, frame: number, flip: boolean): void; askNormals(): unknown };
  const session = { state: { player: { race, look, worn: {}, restored: [], bag: {}, attrs: {} } }, started: true, facing: 'down', pos: [9, 9], tick: 0, on: () => () => undefined };
  const state = session.state as unknown as Parameters<typeof figureSheets>[1];
  const stand = (dir: Dir) => restSheet(b, state, dir, '', () => true)?.key ?? '';
  world.bind(session);
  return {
    uploads, given, state, stand,
    walk: (gait: 'walk' | 'slow_walk' | 'run' | 'sneak', dir: Dir) => gaitPose(b.sprites as unknown as ClipSprites, gait, race, dir, 0)!.key,
    /** `n` frames of one sheet asked for: what was on the screen in each, and whether the pool had its map */
    show(key: string, n = 1): { key: string; lit: boolean }[] {
      return Array.from({ length: n }, () => {
        frame++;
        time.now = frame * FRAME_MS;
        for (const p of coming.filter((c) => c.at <= frame)) p.land();
        coming = coming.filter((c) => c.at > frame);
        world.showPlayer(key, 0, false);
        world.askNormals();
        return { key: player.texture.key, lit: lit.has(player.texture.key) };
      });
    },
  };
}
const unlit = (frames: { key: string; lit: boolean }[]) => frames.filter((f) => !f.lit).map((f) => f.key);

describe('by torch, after waking', () => {
  test.each(RACES)('%s: every sheet of her stands and gaits she can show has a light map', (race) => {
    const w = night(race);
    const all = [...figureSheets(b, w.state, ''), ...gaitSheets(b.sprites as unknown as ClipSprites, race).map(([k]) => k), ...DIRS.flatMap((d) => (['walk', 'slow_walk', 'run', 'sneak'] as const).map((g) => w.walk(g, d)))];
    expect(all.filter((k) => !sprites[k]!.normal)).toEqual([]);
  });

  test.each(RACES)('%s: the first step any way round, half a second after the light, shows no frame without its map, nor does the stop', (race) => {
    for (const gait of ['slow_walk', 'walk'] as const) for (const dir of DIRS) {
      frame = 0;
      coming = [];
      const w = night(race);
      w.show(w.stand('down'), 30);
      expect(unlit([...w.show(w.walk(gait, dir), 8), ...w.show(w.stand(dir), 8)])).toEqual([]);
    }
  });

  test.each(RACES)('%s: two seconds after the light every gait and every stop is lit from its first frame', (race) => {
    const w = night(race);
    w.show(w.stand('down'), 120);
    const seen = DIRS.flatMap((dir) => (['walk', 'slow_walk', 'run', 'sneak'] as const).flatMap((gait) => [...w.show(w.walk(gait, dir), 2), ...w.show(w.stand(dir), 2)]));
    expect(unlit(seen)).toEqual([]);
  });

  test.each(RACES)('%s: the waking gives the card one map a frame at most', (race) => {
    const w = night(race);
    w.show(w.stand('down'), 120);
    const kb = Array.from(w.uploads, (n) => Math.round((n ?? 0) / 1024));
    console.log(`[uploads] ${race}: ${kb.filter((n) => n > 0).length} maps in ${kb.length} frames, KB a frame ${kb.join(' ')}`);
    expect(Math.max(...Array.from(w.given, (n) => n ?? 0))).toBe(1);
  });

  test('a step on a sheet still being read: that map is the only one of its frame', () => {
    for (let wait = 1; wait < 40; wait++) {
      frame = 0;
      coming = [];
      const w = night('core/human');
      w.show(w.stand('down'), wait);
      w.show(w.walk('run', 'left'), 30);
      expect(Math.max(...Array.from(w.given, (n) => n ?? 0)), `a step after ${wait} frames`).toBe(1);
    }
  });

  test.each(['core/human', 'core/elf'])('%s in the other look: the first step on its own walk sheets is lit, every way round', (race) => {
    for (const dir of DIRS) {
      frame = 0;
      coming = [];
      const w = night(race, 1);
      const sheet = (d: Dir) => poseSheet(b.sprites, walkLookSheet(b, w.state, ''), 'walk', d).key;
      expect(sheet(dir)).toContain('_w_');
      w.show(sheet('down'), 30);
      expect(unlit(w.show(sheet(dir), 8))).toEqual([]);
    }
  });

  test('a walk whose map is late on the line keeps the lit stand, a tenth of a second at most', () => {
    const w = night('core/human');
    const stand = w.stand('down');
    // the calm walk is the one she sets off in, so its maps are asked for before the normal pace's
    const walk = w.walk('slow_walk', 'left');
    line = (url) => (url.includes('_slow_walk_') ? 34 : 3);
    w.show(stand, 30);
    const late = w.show(walk, 12);
    expect(unlit(late)).toEqual([]);
    expect(late[0]!.key).toBe(stand);
    expect(late.at(-1)!.key).toBe(walk);
  });

  test('a map that never comes does not hold her on the stand', () => {
    const w = night('core/human');
    line = (url) => (url.includes('_jog_') ? 1e6 : 3);
    w.show(w.stand('down'), 30);
    const walk = w.walk('walk', 'left');
    const shown = w.show(walk, 20).map((f) => f.key);
    expect(shown.indexOf(walk)).toBeGreaterThan(0);
    expect(shown.indexOf(walk) * FRAME_MS).toBeLessThanOrEqual(112);
    // and not a second time for the same sheet
    w.show(w.stand('down'), 2);
    expect(w.show(walk)[0]!.key).toBe(walk);
  });
});
