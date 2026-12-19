import { type Bundle, type PublicState, type WildSense, newState, step } from '@game/kernel';
import { beforeAll, describe, expect, test } from 'vitest';

import { app } from '../../game/src/app';
import { WildLife } from '../../game/src/scenes/wildlife';
import { WILD_PIN } from '../src/pixel-compare';
import { loadBundle } from './helpers/world';

/** The pin of the wild animals (`WILD_PIN`), run on the game's own layer: two runs that waited for different times before the hour was set must draw the same animals after it. */
let b: Bundle;
let state: PublicState;
const SENSE: WildSense = { face: [0, 1], gait: 'still', asleep: false };
beforeAll(() => {
  b = loadBundle();
  app.bundle = b;
  const r = step(b, newState(b, 930), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!r.ok) throw new Error(r.error);
  state = r.state as unknown as PublicState;
});

class Spr {
  data: Record<string, unknown> = {};
  texture: { key: string };
  scaleX = 1;
  scaleY = 1;
  shown: Record<string, unknown> = {};
  constructor(key: string) { this.texture = { key }; }
  getData(k: string) { return this.data[k]; }
  setData(k: string, v: unknown) { this.data[k] = v; return this; }
  setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; }
  setTexture(k: string) { this.texture = { key: k }; return this; }
  set(k: string, v: unknown) { this.shown[k] = v; return this; }
  setOrigin(x: number, y: number) { return this.set('origin', [x, y]); }
  setDepth(d: number) { return this.set('depth', d); }
  setFrame(f: unknown) { return this.set('frame', f); }
  setFlipX(f: boolean) { return this.set('flip', f); }
  setPosition(x: number, y: number) { return this.set('at', [x, y]); }
  setVisible(v: boolean) { return this.set('visible', v); }
}

/** coarse frames: the pin does not depend on the rate, and the test stays quick */
const FRAME = 50;
const at = (x: number, y: number): PublicState => ({ ...state, player: { ...state.player, at: [x, y] } });

/** What is drawn of every animal in a run that waited `waited` ms of real time before the noon hour was set, with or without the pin. */
function run(waited: number, pin: boolean): string[] {
  const scene = { textures: { exists: () => true }, cameras: { main: { zoom: 2.28 } }, add: { sprite: (_x: number, _y: number, k: string) => new Spr(k) }, time: { now: 0 } };
  const wild = new WildLife(scene as never, b, () => undefined);
  const noon = 50_000;
  // the wake at her first place, in the laptop's time
  for (let ms = 0; ms <= waited; ms += FRAME) wild.update(at(6, 8), SENSE, Math.floor(ms), ms);
  // the hour set and held, still in the laptop's time
  for (let i = 0; i < 5; i++) wild.update(at(12, 17), SENSE, noon, waited + i * FRAME);
  // the frozen clock, with the pin at its step
  const win = { __game: { world: { wild, time: scene.time } } };
  for (let i = 0; i < 20; i++) {
    if (pin && i === 5) expect(new Function('window', `return ${WILD_PIN}`)(win)).toBeGreaterThan(5);
    scene.time.now = 1e7 + i * FRAME;
    wild.update(at(12, 17), SENSE, noon, scene.time.now);
  }
  const drawn = (wild as unknown as { drawn: Map<number, { spr: Spr }> }).drawn;
  return [...drawn].filter(([, d]) => d.spr.shown.visible).sort(([x], [y]) => x - y).map(([spot, d]) => JSON.stringify([spot, d.spr.texture.key, d.spr.shown, d.spr.scaleX, d.spr.scaleY]));
}

const WAITS = [900, 2_350, 4_100];

describe('the wild animals of a frozen run', () => {
  test('without the pin the wait before the hour shows in the picture', () => {
    expect(new Set(WAITS.map((w) => run(w, false).join('\n'))).size).toBeGreaterThan(1);
  });

  test('with the pin every animal is drawn the same whatever the wait was', () => {
    const first = run(WAITS[0]!, true);
    expect(first.length).toBeGreaterThan(20);
    for (const w of WAITS.slice(1)) expect(run(w, true)).toEqual(first);
  });

  test('a page with no wild layer is left alone, and a layer whose parts were renamed is refused', () => {
    const pin = (wild: unknown): unknown => new Function('window', `return ${WILD_PIN}`)({ __game: { world: { wild, time: { now: 0 } } } });
    expect(pin(undefined)).toBe(-1);
    expect(() => pin({ reset: () => {} })).toThrow(/WILD_PIN/);
  });
});
