/** A storm and the night's voices: after a near blow they fall silent, one comes back and then the rest; in a pouring rain the crickets and the owl rest; a cellar has only the low roll of a near strike and no rain. */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { NaturePlayer } from '../../src/audio/nature-player';
import {
  BLOW_FIRST_MS, BLOW_SILENT_MS, NightHush, POUR_FROM, POUR_UNDER, STILL_MS, SUNRISE, WOLF_GONE_MS, thunderDelayMs, type NatureFrame, type ThunderStrike,
} from '../../src/audio/nature-schedule';
import { BLOW_NEAR, CELLAR, ThunderSound } from '../../src/audio/thunder';
import { rainAnswer } from '../../src/air';

const LOOK = 250;
const night = (tick: number, water = 3, hunter = Infinity): NatureFrame => ({
  seed: 7, tick, minute: 22 * 60, sunrise: SUNRISE, cover: 0, meadow: { distance: 0, pan: 0 }, trees: [{ x: 9, y: 5 }],
  water: { distance: water, pan: 0 }, grove: { distance: Infinity, pan: 0 }, at: [3, 5], hunter,
});
/** Who is silent. */
const said = (h: ReturnType<NightHush['look']>) => ({ frogs: h.frogs || h.wolf, crickets: h.crickets, owl: h.owl });
const all = { frogs: true, crickets: true, owl: true };
const none = { frogs: false, crickets: false, owl: false };

test('a stone hushes the frogs by its landing until they dare again', () => {
  const hush = new NightHush();
  const by = (tick: number, x: number): NatureFrame => ({
    ...night(tick), water: { distance: 3, pan: 0, spot: { x, y: 5 } },
  });
  expect(said(hush.look(by(0, 4)))).toEqual(none);
  hush.splash({ x: 5, y: 5 }, LOOK);
  expect(said(hush.look(by(LOOK, 4)))).toEqual({ ...none, frogs: true });
  expect(said(hush.look(by(2 * LOOK, 20)))).toEqual(none);
  expect(hush.look(by(LOOK + STILL_MS - 1, 4)).frogs).toBe(true);
  expect(said(hush.look(by(LOOK + STILL_MS, 4)))).toEqual(none);
});

test('without a splash, a step by the bank still hushes the frogs for the same time', () => {
  const hush = new NightHush();
  const afterStep = { ...night(LOOK), at: [4, 5] as const };
  expect(said(hush.look(night(0)))).toEqual(none);
  expect(said(hush.look(afterStep))).toEqual({ ...none, frogs: true });
  expect(hush.look({ ...afterStep, tick: LOOK + STILL_MS - 1 }).frogs).toBe(true);
  expect(said(hush.look({ ...afterStep, tick: LOOK + STILL_MS }))).toEqual(none);
});

describe('a near blow', () => {
  test('nothing changes until the blow is heard, then all are silent, then one voice, then the rest', () => {
    const hush = new NightHush();
    hush.blow(2_000);
    expect(said(hush.look(night(1_999)))).toEqual(none);
    expect(said(hush.look(night(2_000)))).toEqual(all);
    expect(said(hush.look(night(2_000 + BLOW_SILENT_MS - 1)))).toEqual(all);
    // by the water the frogs are the first to dare
    expect(said(hush.look(night(2_000 + BLOW_SILENT_MS)))).toEqual({ frogs: false, crickets: true, owl: true });
    expect(said(hush.look(night(2_000 + BLOW_SILENT_MS + BLOW_FIRST_MS)))).toEqual(none);
  });

  test('the front hushes the dry night and gives the first call to the water after rain', () => {
    const hush = new NightHush();
    expect(said(hush.look({ ...night(0), hush: 1 }, 0))).toEqual({ frogs: false, crickets: true, owl: true });
    expect(said(hush.look({ ...night(100), recovery: 1 }, 0))).toEqual({ frogs: false, crickets: true, owl: true });
    expect(said(hush.look({ ...night(200, 40), recovery: 0.5 }, 0))).toEqual({ frogs: true, crickets: false, owl: true });
    expect(said(hush.look(night(300), 0))).toEqual(none);
  });

  test('away from the water the crickets are the first', () => {
    const hush = new NightHush();
    hush.blow(0);
    hush.look(night(0, 40));
    expect(said(hush.look(night(BLOW_SILENT_MS, 40)))).toEqual({ frogs: true, crickets: false, owl: true });
  });

  test('a second blow on its way does not end the silence of the first, and starts its own', () => {
    const hush = new NightHush();
    hush.blow(0);
    hush.blow(5_000);
    expect(said(hush.look(night(100)))).toEqual(all);
    expect(said(hush.look(night(5_000 + BLOW_SILENT_MS - 1)))).toEqual(all);
  });

  test('a wolf near still holds all of them after the blow is over', () => {
    const hush = new NightHush();
    hush.blow(0);
    const after = BLOW_SILENT_MS + BLOW_FIRST_MS;
    hush.look(night(after - LOOK, 3, 2));
    expect(said(hush.look(night(after, 3, 2)))).toEqual(all);
    expect(said(hush.look(night(after + WOLF_GONE_MS)))).toEqual(none);
  });

  test('a blow that will not be heard is forgotten, one already heard is not', () => {
    const hush = new NightHush();
    hush.blow(0);
    hush.blow(60_000);
    hush.dropBlows(100);
    expect(said(hush.look(night(200)))).toEqual(all);
    expect(said(hush.look(night(60_000)))).toEqual(none);
    hush.blow(70_000);
    hush.reset();
    expect(said(hush.look(night(70_000)))).toEqual(none);
  });
});

describe('a pouring rain', () => {
  test('the crickets and the owl rest, the frogs go on, and a light rain silences nobody', () => {
    const hush = new NightHush();
    expect(said(hush.look(night(0), rainAnswer(0.35)))).toEqual(none);
    expect(said(hush.look(night(LOOK), POUR_FROM))).toEqual({ frogs: false, crickets: true, owl: true });
  });

  test('the birds of the day are silent from just before the first drop until the pour lets up', () => {
    const hush = new NightHush();
    expect(hush.look(night(0), 0).birds).toBe(false);
    expect(hush.look({ ...night(LOOK), hush: 1 }, 0).birds).toBe(true);
    expect(hush.look(night(2 * LOOK), POUR_FROM).birds).toBe(true);
    expect(hush.look(night(3 * LOOK), POUR_UNDER - 0.01).birds).toBe(false);
  });

  test('a rain that wavers about the mark does not switch them on and off', () => {
    const hush = new NightHush();
    hush.look(night(0), POUR_FROM);
    expect(hush.look(night(LOOK), (POUR_FROM + POUR_UNDER) / 2).crickets).toBe(true);
    expect(hush.look(night(2 * LOOK), POUR_UNDER - 0.01).crickets).toBe(false);
    expect(hush.look(night(3 * LOOK), (POUR_FROM + POUR_UNDER) / 2).crickets).toBe(false);
  });

  test('the full rain of a rain day is pouring, and the mark is under the full answer', () => {
    expect(POUR_UNDER).toBeLessThan(POUR_FROM);
    expect(POUR_FROM).toBeLessThan(1);
  });
});

class Param {
  value = 1;
  readonly targets: number[] = [];
  setTargetAtTime(value: number) { this.targets.push(value); }
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  cancelScheduledValues() {}
}

class Node {
  readonly outputs: Node[] = [];
  readonly gain = new Param();
  readonly pan = new Param();
  readonly frequency = new Param();
  readonly playbackRate = new Param();
  starts = 0;
  connect(to: Node) { this.outputs.push(to); return to; }
  disconnect() {}
  start() { this.starts += 1; }
  stop() {}
}

function player() {
  const made: Node[] = [];
  const make = () => { const n = new Node(); made.push(n); return n; };
  const context = {
    state: 'running', currentTime: 0, sampleRate: 8_000,
    createGain: make, createStereoPanner: make, createBiquadFilter: make, createBufferSource: make,
    createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
  };
  const out = new Node();
  const nature = new NaturePlayer(context as unknown as AudioContext, out as unknown as AudioNode);
  // the thunder alone reaches the mix through a filter of its own
  const thunder = made.find((n) => n.outputs[0]?.outputs[0] === out)!;
  return { nature, thunder, walls: thunder.outputs[0]!, calls: () => made.reduce((sum, node) => sum + node.starts, 0) };
}

const strike = (distanceMetres: number): ThunderStrike => ({ atMs: 0, soundAtMs: 0, seed: 1, distanceMetres, leadMs: 100, pan: 0 });

afterEach(() => vi.restoreAllMocks());

describe('the player', () => {
  test('after a splash, one frog calls early and the next call follows at the usual pace', () => {
    const { nature, calls } = player();
    const water = { x: 5, y: 5 };
    const update = (tick: number) => nature.update({
      ...night(tick), trees: [], water: { distance: 3, pan: 0, spot: water },
    }, 0, 0, false);
    update(0);
    nature.splash(water, LOOK);
    const returnAt = LOOK + STILL_MS;
    for (let tick = LOOK; tick < returnAt; tick += LOOK) update(tick);
    expect(calls()).toBe(0);
    for (let tick = returnAt; tick <= returnAt + 2_000; tick += LOOK) update(tick);
    expect(calls()).toBe(1);
    for (let tick = returnAt + 2_000 + LOOK; tick <= returnAt + 11_000; tick += LOOK) update(tick);
    expect(calls()).toBeGreaterThanOrEqual(2);
  });

  test('a near blow rests the crickets when its sound arrives; a far one rests nobody', () => {
    const { nature } = player();
    const near = strike(BLOW_NEAR.gone);
    const heard = near.leadMs + thunderDelayMs(near.distanceMetres);
    nature.update(night(1_000), 0, 0, false);
    nature.updateThunder(near, false);
    nature.update(night(1_000 + LOOK), 0, 0, false);
    expect(nature.cricketsRest).toBe(heard <= LOOK);
    let tick = 1_000 + LOOK;
    while (tick < 1_000 + heard) nature.update(night((tick += LOOK)), 0, 0, false);
    expect(nature.cricketsRest).toBe(true);

    const far = player().nature;
    far.update(night(1_000), 0, 0, false);
    far.updateThunder(strike(BLOW_NEAR.gone + 1), false);
    for (let t = 1_000 + LOOK; t < 20_000; t += LOOK) far.update(night(t), 0, 0, false);
    expect(far.cricketsRest).toBe(false);
  });

  test('a cellar hears the low roll of a near strike and nothing of a far one', () => {
    const struck = vi.spyOn(ThunderSound.prototype, 'strike').mockImplementation(() => {});
    const { nature, thunder, walls } = player();
    // down the stairs from the house: the walls were already on
    nature.updateThunder(undefined, true);
    nature.updateThunder(undefined, true, true);
    expect(thunder.gain.targets.at(-1)).toBe(0);
    nature.updateThunder(strike(100), true, true);
    expect(thunder.gain.targets.at(-1)).toBe(CELLAR.share);
    expect(walls.frequency.targets.at(-1)).toBe(CELLAR.cutoff);
    const gains = thunder.gain.targets.length;
    nature.updateThunder(strike(CELLAR.metres + 1), true, true);
    expect(struck).toHaveBeenCalledTimes(1);
    // the roll still sounding is not cut by a far strike that is not heard
    expect(thunder.gain.targets).toHaveLength(gains);
    nature.updateThunder(undefined, true);
    expect(thunder.gain.targets.at(-1)).toBeGreaterThan(CELLAR.share);
  });
});

describe('the sound of the game', () => {
  test('under ground no rain is heard, and it is heard again upstairs', async () => {
    vi.resetModules();
    const { RainSound } = await import('../../src/audio/rain');
    const day = vi.spyOn(RainSound.prototype, 'day').mockImplementation(() => {});
    const param = () => new Param();
    const node = (): unknown => new Proxy(new Node() as unknown as Record<string, unknown>, {
      get: (target, key) => key in target ? (typeof target[key as string] === 'function' ? (target[key as string] as () => unknown).bind(target) : target[key as string]) : typeof key === 'string' && key.startsWith('set') ? () => {} : (target[key as string] = param()),
    });
    vi.stubGlobal('AudioContext', function () {
      return {
        state: 'suspended', currentTime: 0, sampleRate: 8_000, destination: node(),
        async resume(this: { state: string }) { this.state = 'running'; },
        createGain: node, createStereoPanner: node, createBiquadFilter: node, createBufferSource: node, createOscillator: node, createDynamicsCompressor: node, createAnalyser: node,
        createPeriodicWave: () => ({}),
        createBuffer: (_c: number, length: number) => ({ length, getChannelData: () => new Float32Array(length) }),
      };
    });
    const { sound } = await import('../../src/audio');
    sound.unlock();
    await Promise.resolve();
    sound.weather(1, 0, true);
    expect(day).toHaveBeenLastCalledWith(1);
    sound.underground(true);
    sound.weather(1, 0, true);
    expect(day).toHaveBeenLastCalledWith(0);
    sound.underground(false);
    sound.weather(1, 0, true);
    expect(day).toHaveBeenLastCalledWith(1);
    vi.unstubAllGlobals();
  });
});
