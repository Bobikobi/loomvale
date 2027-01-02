/** The first thing seen after waking is the race's own standing figure, never its retired walk sheet; a room shows her on the same sheets as the valley. */
import { join } from 'node:path';
import type { Bundle, SpriteInfo } from '@game/kernel';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readPng } from '../../tools/src/pngcache';
import bundle from '../src/generated/bundle.json';
import { app } from '../src/app';
import { SAVE_KEY } from '../src/config';
import { Session } from '../src/session';
import { uiOriginals } from '../src/cast-scale-ui';
import type { ClipSprite } from '../src/clips';
import { bottomRow, topRow } from '../src/contact';
import { GROUND_HOLD_MS, WAKE_HOLD_MS, figureSheets, roomFigure } from '../src/figure-base';
import { castScaled } from '../src/painted-scale';
import { clipLay, clipSole, houseZoom, nativeStep, raceTall } from '../src/room-native';
import { BODY } from '../src/room-house';
import { WorldScene } from '../src/scenes/world';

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
const kit = 'core/base-kit:chars/';
const chars = join(__dirname, '../../content/kit/core/chars');
const player = (race: string) => ({ player: { race, look: 0, worn: {}, restored: [], bag: {}, attrs: {} } }) as unknown as Parameters<typeof figureSheets>[1];

beforeEach(() => {
  vi.stubGlobal('window', { location: { search: '' } });
  app.painted = stub as typeof app.painted;
  app.ui = { blocking: false } as typeof app.ui;
});
afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
});

/** The scene as `bind` finds it, with a loader that brings a sheet only when the test says so. */
function scene(race: string) {
  const here = new Set(Object.keys(b.sprites).filter((k) => !(b.sprites[k] as ClipSprite).clip));
  const asked: string[] = [];
  let shown = '';
  let dark = true;
  const own: Record<string, unknown> = {
    wolfState: undefined,
    b, unbind: [], look: 'down', time: { now: 100 },
    textures: { exists: (k: string) => here.has(k) },
    load: { spritesheet: (k: string) => void asked.push(k), once: () => undefined, isLoading: () => true, start: () => undefined },
    cameras: { main: { startFollow: () => undefined, fadeOut: () => (dark = true), fadeIn: () => (dark = false), resetFX: () => (dark = false) } },
    player: { setVisible: () => undefined, texture: { key: '' }, frame: { name: '0' }, flipX: false },
    showPlayer: (k: string) => void (shown = k), carryFigure: () => false, stepOutOfBlocks: () => false, placePlayer: () => undefined, refresh: () => undefined,
    room: undefined, entering: false, peek: { active: false, end: () => undefined }, wakeHeld: undefined, restLoop: undefined, hazards: [], fires: new Map(), campFireAir: new Map(),
  };
  const world = new Proxy(own, {
    get: (t, k, receiver) => (k in t ? t[k as string] : k in WorldScene.prototype ? Reflect.get(WorldScene.prototype, k, receiver) : stub),
    set: (t, k, v) => ((t[k as string] = v), true),
  }) as unknown as { bind(s: unknown): void; canControl(s: unknown): boolean; askFigure?(race: string, look: number): void; holdWake?(s: unknown): void };
  const session = { state: player(race), started: true, facing: 'down', pos: [9, 9], tick: 0, on: () => () => undefined };
  return {
    asked, here, session, land: () => figureSheets(b, session.state, '').forEach((key) => here.add(key)), control: () => world.canControl(session), ask: () => world.askFigure?.(race, 0), wake: () => world.bind(session), dark: () => dark, shown: () => shown,
    at: (ms: number) => {
      (own.time as { now: number }).now = 100 + ms;
      world.holdWake?.(session);
    },
  };
}

describe('waking', () => {
  test.each(['core/human', 'core/elf', 'core/skeleton'])('%s: the valley stays dark until she can stand and walk as herself, and the standing sheet is the first asked for', (race) => {
    const w = scene(race);
    const old = b.races[race]!.sprite;
    w.wake();
    // the old walk sheet may lie under the dark; it is never in the light
    expect(w.dark() || w.shown() !== old).toBe(true);
    const front = `${kit}${race.slice(5)}_idle_front`;
    expect(w.asked[0]).toBe(front);
    w.at(400);
    expect(w.dark()).toBe(true);
    w.here.add(front);
    w.at(416);
    // the first step would still be the old figure's
    expect(w.dark()).toBe(true);
    w.land();
    w.at(432);
    expect(w.dark()).toBe(false);
    expect(w.shown()).toBe(front);
  });

  test('nobody walks or opens a door in that dark, and the hands are hers with the light', () => {
    const w = scene('core/human');
    w.wake();
    expect(w.control()).toBe(false);
    w.land();
    w.at(16);
    expect(w.control()).toBe(true);
  });

  test('the card asks for the very sheets the waking and the walk want, the standing one first', () => {
    const w = scene('core/elf');
    w.ask();
    expect(w.asked).toEqual(figureSheets(b, player('core/elf'), ''));
    expect(w.asked[0]).toBe(`${kit}elf_idle_front`);
  });

  test('the title reads who a saved game is before Continue is pressed, and a save it cannot read names nobody', () => {
    const saved = (text: string | null) => {
      vi.stubGlobal('localStorage', { getItem: (key: string) => (key === SAVE_KEY ? text : null) });
      return Session.savedFigure();
    };
    const file = (state: string) => JSON.stringify({ v: 2, state });
    expect(saved(file(JSON.stringify({ player: { race: 'core/elf', look: 1 } })))).toEqual({ race: 'core/elf', look: 1 });
    expect(saved(file(JSON.stringify({ player: { race: 'core/elf' } })))).toEqual({ race: 'core/elf', look: 0 });
    for (const bad of [null, 'x', file('x'), file('{}'), file(JSON.stringify({ player: { race: '' } }))]) expect(saved(bad)).toBeUndefined();
  });

  test('sheets asked for on the race card are here at the waking: no dark at all', () => {
    const w = scene('core/human');
    w.land();
    w.wake();
    expect(w.dark()).toBe(false);
    expect(w.shown()).toBe(`${kit}human_idle_front`);
  });

  test('a sheet that never comes holds the dark no longer than the cap', () => {
    const w = scene('core/elf');
    w.wake();
    w.at(WAKE_HOLD_MS - 1);
    expect(w.dark()).toBe(true);
    w.at(WAKE_HOLD_MS);
    expect(w.dark()).toBe(false);
  });

  /** A streamed land whose picture under her is in or not, as `in` says; the places it was asked about. */
  const ground = (stands: boolean) => {
    const land = { in: stands, asked: [] as unknown[] };
    app.painted = new Proxy({}, { get: (_t, k) => (k === 'groundStands' ? (at: unknown) => (land.asked.push(at), land.in) : (stub as Record<string | symbol, unknown>)[k]) }) as typeof app.painted;
    return land;
  };

  test('on a slow line the dark stays until the ground she stands on is whole, and nobody walks before it', () => {
    const land = ground(false);
    const w = scene('core/human');
    w.land();
    w.wake();
    expect(w.dark()).toBe(true);
    w.at(WAKE_HOLD_MS + 500);
    expect(w.dark(), 'the sheets have their own cap, the ground a longer one').toBe(true);
    expect(w.control()).toBe(false);
    land.in = true;
    w.at(WAKE_HOLD_MS + 516);
    expect(w.dark()).toBe(false);
    expect(w.control()).toBe(true);
    expect(land.asked[0], 'asked where she stands').toEqual([9, 9]);
  });

  test('a ground that is in before she wakes adds no dark', () => {
    ground(true);
    const w = scene('core/human');
    w.land();
    w.wake();
    expect(w.dark()).toBe(false);
  });

  test('a ground that never comes holds the dark no longer than 4 s in all', () => {
    ground(false);
    const w = scene('core/human');
    w.wake();
    w.at(1000);
    w.land();
    w.at(GROUND_HOLD_MS - 1);
    expect(w.dark()).toBe(true);
    w.at(GROUND_HOLD_MS);
    expect(w.dark()).toBe(false);
    expect(GROUND_HOLD_MS).toBe(4000);
  });
});

describe('a room', () => {
  const at = { moving: false, walked: 0, now: 0 };
  test.each(['core/human', 'core/elf', 'core/skeleton'])('%s: she stands and walks on the sheets of the valley, every way round, all of them among the sheets the waking asks for first', (race) => {
    const sheets = figureSheets(b, player(race), '');
    for (const dir of ['down', 'left', 'right', 'up'] as const) {
      for (const moving of [false, true]) {
        const found = roomFigure(b, player(race), dir, '', () => true, { ...at, moving })!;
        expect(found.key).toMatch(moving ? /_jog_(front|left|back)$/ : /_(idle|hit)_(front|left|back)$/);
        expect(sheets).toContain(found.key);
      }
    }
  });

  test('while a sheet is missing nothing is claimed, so the room falls back to the walk sheet', () => {
    expect(roomFigure(b, player('core/human'), 'down', '', () => false, at)).toBeUndefined();
    expect(roomFigure(b, player('core/human'), 'down', '', () => false, { ...at, moving: true })).toBeUndefined();
  });

  test('drawn at its native size the soles stand where the walk sheet stood them, and a pose covers its native ground', () => {
    const info = uiOriginals.get(`${kit}human_idle_front`) as ClipSprite;
    const scale = info.clip!.fit_permille! / 1000 / info.density;
    // the frame's row 118 lies 6.75 units over the origin
    expect((clipSole(info.h, scale, 118) * info.h - 118) * scale).toBeCloseTo(6.75, 6);
    const key = `${kit}human_jog_left`;
    const native = (uiOriginals.get(key) as ClipSprite).clip!.travel_mpx!;
    const reduced = (b.sprites[key] as ClipSprite).clip!.travel_mpx!;
    expect(reduced).toBeLessThan(native);
    expect(nativeStep(b.sprites, uiOriginals, 'core/human', 'left')).toBeCloseTo(reduced / native, 9);
    expect(nativeStep(b.sprites, new Map(), 'core/human', 'left')).toBe(1);
  });

  test('a painted house draws the human as tall as its people and keeps every race at its height against the human, and a pose covers the ground of that size', () => {
    const zoom = houseZoom(b.sprites, uiOriginals);
    const tall = (race: string) => {
      const key = roomFigure(b, player(race), 'down', '', () => true, at)!.key;
      const info = (uiOriginals.get(key) ?? b.sprites[key]) as ClipSprite;
      const png = readPng(join(chars, `${key.slice(kit.length)}.png`));
      const alpha = (n: number, x: number, y: number): number => png.data[(y * png.width + n * info.w + x) * 4 + 3] ?? 0;
      return (bottomRow(0, info.w, info.h, alpha) - topRow(0, info.w, info.h, alpha) + 1) * clipLay(info, 117, zoom).scale;
    };
    expect(tall('core/human')).toBeCloseTo(BODY, 1);
    // the owner, 2026-12-14: the elf about 1.13 of the human, the skeleton about 0.81
    expect(tall('core/elf') / BODY).toBeCloseTo(1.13, 2);
    expect(tall('core/skeleton') / BODY).toBeCloseTo(0.81, 2);
    expect(raceTall(b.sprites, uiOriginals, 'core/elf')).toBeCloseTo(1.13, 2);
    expect(raceTall(b.sprites, uiOriginals, 'core/skeleton')).toBeCloseTo(0.81, 2);
    expect(nativeStep(b.sprites, uiOriginals, 'core/human', 'left', zoom)).toBeCloseTo(nativeStep(b.sprites, uiOriginals, 'core/human', 'left') / zoom, 9);
  });
});
