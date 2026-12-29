/** What a room itself sounds like: its fire by distance, and a step of the wood voice each time the shown walk sets a foot down. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle } from '@game/kernel';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { sound } from '../src/audio';
import { heardBy } from '../src/audio/heard';
import { type ClipSprites, gaitPose } from '../src/clips';
import { type RoomSheet, flameLights, pictureBox } from '../src/house-room';
import { CELL, HOUSES, houseReach } from '../src/room-house';
import { BOARD_STEP, CLOTH_STEP, FIRE_VOICE, PURR, Purr, RoomSound, catAt, hearthHeard, kitCloths, roomCloths, stepLevel, walkCycle } from '../src/room-sound';
import { RoomScene } from '../src/scenes/room';
import { WorldScene } from '../src/scenes/world';
import { ART_PX } from '../src/walking';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub, apply: () => stub });
  return new Proxy({ default: stub, Scene: class {} } as Record<string | symbol, unknown>, { get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub), has: () => true });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));
vi.mock('@game/kernel', async (real) => ({ ...(await real<object>()), walkStepMs: () => 364 }));

afterEach(() => { delete app.session; vi.restoreAllMocks(); });

const sheets = Object.values(HOUSES).map((house) => ({ house, d: JSON.parse(readFileSync(join(__dirname, '../painted/rooms', `${house.sheet}.json`), 'utf8')) as RoomSheet }));
const maru = sheets.find(({ house }) => house.sheet === 'maru-house')!;
/** Where the soles are when the body stands in a cell. */
const soles = (cell: string): [number, number] => { const [x, y] = cell.split(',').map(Number) as [number, number]; return [(x + 0.5) * CELL, (y + 1) * CELL]; };

describe.each(sheets)('the fire of $house.sheet', ({ house, d }) => {
  const fire = flameLights(d)[0]!;
  const spots = [...houseReach(house)].map(soles).sort((a, b) => Math.hypot(a[0] - fire.x, a[1] - fire.y) - Math.hypot(b[0] - fire.x, b[1] - fire.y));

  test('is heard from every place one can stand, louder as one comes near, and from its own side', () => {
    expect(FIRE_VOICE[d.fire.on]).toBeDefined();
    let last = 2;
    for (const [x, y] of spots) {
      const heard = hearthHeard(d, x, y)!;
      expect(heard.level).toBeGreaterThan(0);
      expect(heard.level).toBeLessThanOrEqual(last);
      expect(Math.sign(heard.pan)).toBe(Math.sign(fire.x - x));
      last = heard.level;
    }
    const near = hearthHeard(d, ...spots[0]!)!.level;
    expect(near).toBeGreaterThan(last * 1.5);
    expect(near).toBeGreaterThan(FIRE_VOICE[d.fire.on]!.near * 0.9);
  });

  test('its cloths lie on the floor inside the room and a step on them is softer', () => {
    const cloths = roomCloths(d);
    expect(cloths.length).toBeGreaterThan(0);
    const box = pictureBox(d);
    for (const [x, y, w, h] of cloths) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(box.x + box.w);
      expect(stepLevel(cloths, x + w / 2, y + h / 2)).toBe(CLOTH_STEP);
      expect(stepLevel(cloths, x - 1, y + h / 2)).toBe(BOARD_STEP);
    }
    expect(CLOTH_STEP).toBeLessThan(BOARD_STEP);
  });
});

test("Maru's hearth is heard, and a stove's is dull, and a fire in something with no voice is silent", () => {
  expect(hearthHeard(maru.d, 60, 80)!.cutoff).toBeUndefined();
  expect(hearthHeard({ ...maru.d, fire: { ...maru.d.fire, on: 'iron_stove' } }, 60, 80)!.cutoff).toBeLessThan(1_000);
  expect(hearthHeard({ ...maru.d, fire: { ...maru.d.fire, on: 'nothing' } }, 60, 80)).toBeUndefined();
});

test('a room of kit pieces has its runner and the mat inside its door, a cellar the runner alone', () => {
  const home = kitCloths(3, 9, false);
  expect(stepLevel(home, 56, 100)).toBe(CLOTH_STEP);
  expect(stepLevel(home, 56, 140)).toBe(CLOTH_STEP);
  expect(stepLevel(home, 20, 100)).toBe(BOARD_STEP);
  expect(stepLevel(kitCloths(3, 9, true), 56, 146)).toBe(BOARD_STEP);
});

test('the fire follows the player on a beat, not every frame, and goes quiet with the visit', () => {
  const hearth = vi.spyOn(sound, 'hearth').mockImplementation(() => undefined);
  const ear = new RoomSound(maru.d, []);
  for (let t = 0; t < 400; t += 16) ear.listen(t, 60, 80);
  expect(hearth.mock.calls.length).toBeGreaterThan(2);
  expect(hearth.mock.calls.length).toBeLessThanOrEqual(4);
  ear.end();
  expect(hearth).toHaveBeenLastCalledWith(0);
  hearth.mockClear();
  new RoomSound(undefined, []).listen(0, 0, 0);
  expect(hearth).not.toHaveBeenCalled();
});

test('the cat on the counter purrs from where it lies, a while and then not, and is heard only close by', () => {
  const voice = vi.spyOn(sound, 'voice').mockImplementation(() => undefined);
  const shop = JSON.parse(readFileSync(join(__dirname, '../painted/rooms/pell-shop.json'), 'utf8')) as RoomSheet;
  const cat = catAt(shop)!;
  expect(catAt(maru.d)).toBeUndefined();
  const ear = new RoomSound(shop, []);
  for (let t = 1; t < 600_000; t += 100) ear.listen(t, cat.x - 16, cat.y);
  expect(voice.mock.calls.length).toBeGreaterThan(10);
  // ten minutes of it without a rest would be 292
  expect(voice.mock.calls.length).toBeLessThan(200);
  // while it purrs, its stretches meet: the looks come every 100 ms and lay none of them later than one look
  const purr = new Purr(() => 0);
  const begins = Array.from({ length: 200 }, (_, i) => 1 + i * 100).filter((t) => purr.due(t)).slice(0, 10);
  begins.forEach((t, i) => expect(Math.abs(t - begins[0]! - i * PURR.stretch)).toBeLessThanOrEqual(100));
  expect(voice.mock.calls[0]).toEqual(['purr', 'purr', { tiles: 1, dx: 1 }]);
  expect(heardBy('purr', { tiles: 1, dx: 1 })!.pan).toBeGreaterThan(0);
  expect(heardBy('purr', { tiles: 2 })!.gain).toBeLessThan(heardBy('purr', { tiles: 1 })!.gain);
  expect(heardBy('purr', { tiles: 3 })).toBeNull();
});

test('nothing of a room is heard on the street: a purr under way ends as she leaves', () => {
  vi.spyOn(sound, 'hearth').mockImplementation(() => undefined);
  const levels: number[][] = [];
  vi.spyOn(sound, 'voice').mockImplementation(() => {
    const told: number[] = [1];
    levels.push(told);
    return { until: Infinity, move: ({ level }) => { told.push(level); } };
  });
  const shop = JSON.parse(readFileSync(join(__dirname, '../painted/rooms/pell-shop.json'), 'utf8')) as RoomSheet;
  const cat = catAt(shop)!;
  const ear = new RoomSound(shop, []);
  for (let t = 1; levels.length < 3; t += 100) ear.listen(t, cat.x, cat.y);
  expect(levels.at(-1)).toEqual([1]);
  ear.end();
  expect(levels.slice(-2).map((told) => told.at(-1))).toEqual([0, 0]);
});

test("the room's fire is heard while the scene runs, louder as the player walks up to it", () => {
  const hearth = vi.spyOn(sound, 'hearth').mockImplementation(() => undefined);
  Object.assign(app, { session: {} });
  const none = () => undefined;
  const scene = Object.assign(Object.create(RoomScene.prototype) as object, {
    ear: new RoomSound(maru.d, []), player: { x: 60, y: 80 }, animate: none, liveHost: none, daylight: none, walk: none, updatePrompt: none,
  }) as unknown as { update(time: number, delta: number): void; player: { x: number } };
  scene.update(1000, 16);
  const far = hearth.mock.lastCall![0];
  scene.player.x = 100;
  scene.update(1200, 16);
  expect(hearth).toHaveBeenCalledTimes(2);
  expect(hearth.mock.lastCall![0]).toBeGreaterThan(far);
});

describe('the steps', () => {
  const kit = (JSON.parse(readFileSync(join(__dirname, '../../content/kit/core/kit.json'), 'utf8')) as { kit: { sprites: Record<string, object> } }).kit.sprites;
  const sprites = Object.fromEntries(Object.entries(kit).filter(([ref]) => /chars\/\w+_jog_/.test(ref)).map(([ref, info]) => [`core/base-kit:${ref}`, info])) as unknown as Bundle['sprites'];

  test.each(['core/human', 'core/elf', 'core/skeleton'])("%s: two contacts a cycle of the walk's own sheet, on the first pose and half way round", (race) => {
    for (const facing of ['left', 'right', 'up', 'down'] as const) {
      const pose = (walked: number) => gaitPose(sprites as ClipSprites, 'walk', race, facing, walked)!;
      const { key, frames } = pose(0);
      // a body drawn larger walks further on one cycle
      for (const step of [1, 0.6]) {
        const cycle = walkCycle(sprites, race, facing, key, step);
        expect(pose((cycle + 0.1) * step).frame).toBe(0);
        expect(pose((cycle - 0.1) * step).frame).toBe(frames - 1);
        expect(pose((cycle / 2 + 0.1) * step).frame).toBe(Math.floor(frames / 2));
      }
    }
    expect(walkCycle(sprites, race, 'left', 'another sheet', 1, 90)).toBe(90);
    expect(walkCycle(sprites, race, 'left', 'another sheet', 1)).toBe(2 * ART_PX);
  });

  /** The room's own walk over a stride sheet of 8 poses, 8 art px each: a cycle of 64. */
  function room() {
    const body = { walked: 0, moving: true, frame() { /* the test moves it */ } };
    const scene = Object.assign(Object.create(RoomScene.prototype) as object, {
      b: { sprites: { walk: { frames: 9, stride: { travel_mpx: 8000 } } } }, world: { playerFrame: () => ({ key: 'walk', flip: false }) }, textures: { exists: () => false },
      player: { x: 60, y: 60, texture: { key: 'walk' } }, body, facing: 'up', look: 'up', drawBody() {}, faceFrame() {}, canControl: () => false, atDoor: () => false,
      ear: new RoomSound(maru.d, roomCloths(maru.d)),
    }) as unknown as { walk(s: unknown, delta: number): void; player: { x: number; y: number } };
    const to = (walked: number) => {
      const was = body.walked;
      body.frame = () => void (body.walked = walked);
      scene.walk({ state: { player: { race: 'core/human' } } }, 16);
      return walked - was;
    };
    return { scene, body, to };
  }

  test('a walk through a room sounds at each contact, and not between them or at rest', () => {
    const boards = vi.spyOn(sound, 'boards').mockImplementation(() => undefined);
    const { scene, body, to } = room();
    to(20);
    to(31);
    expect(boards).not.toHaveBeenCalled();
    to(33);
    expect(boards.mock.calls).toEqual([[[{ contact: 1, level: BOARD_STEP }], { id: 'player', race: 'core/human' }]]);
    // on the mat inside the door
    const [x, y, w, h] = roomCloths(maru.d)[0]!;
    Object.assign(scene.player, { x: x + w / 2, y: y + h / 2 });
    to(65);
    expect(boards).toHaveBeenLastCalledWith([{ contact: 2, level: CLOTH_STEP }], { id: 'player', race: 'core/human' });
    body.moving = false;
    to(65);
    expect(boards).toHaveBeenCalledTimes(2);
  });
});

test('no whisper by the ruins and no eyes for a player in a house, nor as they step out of it', () => {
  app.ui = { blocking: false } as unknown as typeof app.ui;
  const whisper = vi.fn();
  const openEyes = vi.fn();
  const world = Object.assign(Object.create(WorldScene.prototype) as object, { eyes: new Set(), night: 1, nextEyes: 0, nextWhisper: 0, room: {}, whisper, openEyes }) as unknown as { haunt(s: unknown, time: number): void; room: object | undefined };
  const s = { pos: [0, 0] };
  world.haunt(s, 60_000);
  world.room = undefined;
  world.haunt(s, 60_016);
  expect(whisper).not.toHaveBeenCalled();
  expect(openEyes).not.toHaveBeenCalled();
  world.haunt(s, 90_000);
  expect(whisper).toHaveBeenCalledTimes(1);
  expect(openEyes).toHaveBeenCalledTimes(1);
});
