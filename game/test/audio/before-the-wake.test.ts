/** No sound file is on the first download: none is asked for while the title is up, also with the sound unlocked and a storm over a burning fire. They are asked for once the player has woken. */
import type { Bundle } from '@game/kernel';
import { afterEach, expect, test, vi } from 'vitest';
import bundle from '../../src/generated/bundle.json';
import { app } from '../../src/app';
import { sound } from '../../src/audio';
import { BOWL_FLAMES } from '../../src/bowl-flames';
import { Session } from '../../src/session';
import { WorldScene } from '../../src/scenes/world';
import { T } from '../../src/config';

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

const b = bundle as unknown as Bundle;

afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
});

/** The audio's own seconds: past the 8 s in which no rain is asked for, and going on with the frames, since a fire is asked for after 8 s of being heard. */
const clock = { now: 20 };

/** An audio context that runs, as after the first tap on the title. */
function running(): unknown {
  const param = () => new Proxy({ value: 0 }, { get: (t, k) => (k === 'value' ? t.value : () => undefined) });
  const node = (): unknown => {
    const params = new Map<string | symbol, unknown>();
    const calls: Record<string, unknown> = {
      connect: (to: unknown) => to, disconnect: () => undefined, start: () => undefined, stop: () => undefined, addEventListener: () => undefined, setPeriodicWave: () => undefined, getFloatTimeDomainData: () => undefined,
    };
    return new Proxy(calls, { get: (t, k) => (k in t ? t[k as string] : (params.get(k) ?? params.set(k, param()).get(k))) });
  };
  const base: Record<string, unknown> = {
    state: 'running', get currentTime() { return clock.now; }, sampleRate: 100, destination: node(),
    createBuffer: (_channels: number, length: number) => ({ length, duration: length / 100, getChannelData: () => new Float32Array(length) }),
    decodeAudioData: () => new Promise(() => undefined), addEventListener: () => undefined, removeEventListener: () => undefined, resume: () => Promise.resolve(), suspend: () => Promise.resolve(),
  };
  return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : String(k).startsWith('create') ? node : undefined) });
}

test('no recording is asked for before the wake, and the fire, the rain and the thunder are after it', () => {
  const asked: string[] = [];
  vi.stubGlobal('AudioContext', function Running() { return running(); });
  vi.stubGlobal('fetch', (file: string) => { asked.push(file); return new Promise(() => undefined); });
  const session = Session.fresh(b, 7);
  const bowl = b.map.props.find((p) => p.sprite in BOWL_FLAMES)!;
  const x = bowl.x + bowl.w / 2;
  const y = bowl.y + bowl.h / 2;
  // the frame and what it hears are the scene's own; the storm is at its height, and she stands by a fire that burns at every hour
  const own: Record<string, unknown> = {
    wolves: { placePredators: stub },
    b, session, built: true, followEaseUntil: 0, worldAir: { swayFog: stub, bakeNextCloud: stub, drawMist: stub, stepClassicSunDust: stub }, cloudDay: -1, stream: undefined, chunks: undefined, wild: undefined, room: undefined, telegraph: undefined, refreshIn: 0, trees: undefined,
    time: { now: 0 }, player: { x: x * T, y: (y + 0.5) * T }, body: { x: x * 64, y: y * 64 }, fires: new Map(), fireAnswers: false, crackleGain: () => 1, threats: () => [], hearingSpot: () => [x, y], holdWake: () => true,
    air: { now: { charge: 1, cloud: 1, rain: 1 }, windStrength: 0 }, rainNow: 1, rainHeard: -1, rainHeardAt: 0, rainStrength: 0, thunders: 0,
    crackleAt: 0, heardCamp: { level: 0, pan: 0 }, campLit: new Set(), bowls: b.map.props.filter((p) => p.sprite in BOWL_FLAMES).map((p) => ({ post: { x: p.x * T, y: p.y * T }, flame: { x: p.x * T, y: p.y * T } })), smallCracks: new WeakMap(), fireSoundAir: new WeakMap(), rainOnFires: () => 1, fireInView: () => false, smallFireCrack: () => undefined,
    // of what moves in a frame only the fires are asked here: their sound goes out with them
    animate(this: { breatheFires(time: number): void }, time: number) { this.breatheFires(time); },
  };
  const real = ['update', 'hearPlace', 'breatheFires', 'fireAir'];
  const world = new Proxy(own, {
    get: (t, k) => (k in t ? t[k as string] : real.includes(String(k)) ? (WorldScene.prototype as unknown as Record<string | symbol, unknown>)[k] : stub),
    set: (t, k, v) => ((t[k as string] = v), true),
  }) as unknown as WorldScene;
  app.ui = { blocking: false } as typeof app.ui;
  sound.unlock();
  const frames = () => {
    for (let i = 0; i < 30; i += 1) {
      own.refreshIn = 0;
      clock.now += 0.5;
      world.update(i * 16, 16);
    }
  };

  expect(session.started).toBe(false);
  frames();
  expect(asked).toEqual([]);

  // the same frames once she has woken: what held them back was the title and no other thing
  session.state.player.race = 'core/human';
  expect(session.started).toBe(true);
  frames();
  expect(asked).toContain('sounds/fire-synced.wav');
  expect(asked.some((file) => file.startsWith('sounds/rain-'))).toBe(true);
  expect(asked.some((file) => file.startsWith('sounds/thunder-'))).toBe(true);

  // on the painted land the wind's bed takes the gust at her place and the day's own strength, two numbers (beds.ts windBedOf)
  const weather = vi.spyOn(sound, 'weather');
  app.painted = new Proxy({ gustAtPlayer: () => 0.8, hold: new Set() }, { get: (t, k) => (k in t ? t[k as keyof typeof t] : stub) }) as unknown as typeof app.painted;
  own.air = { now: { charge: 1, cloud: 1, rain: 1 }, windStrength: 2.5 };
  frames();
  expect(weather).toHaveBeenLastCalledWith(expect.anything(), 0.8, false, expect.anything(), 2.5);
  weather.mockRestore();
});
