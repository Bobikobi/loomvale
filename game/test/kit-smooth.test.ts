import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('phaser', () => ({ Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 }, Events: { ADD: 'addtexture' } } }));

import { castFactor } from '../src/painted-scale';
import { figureSmoothNow, followKit, kitSmoothNow, smoothKit } from '../src/kit-smooth';

type Tex = { filter: number; smoothPixelArt: boolean | null; setFilter(f: number): void };
function fakeGame() {
  const tex = new Map<string, Tex>();
  const listeners: Array<(key: string) => void> = [];
  const add = (key: string) => {
    const t: Tex = { filter: 1, smoothPixelArt: null, setFilter(f) { t.filter = f; } };
    tex.set(key, t);
    for (const l of listeners) l(key);
  };
  const textures = { exists: (k: string) => tex.has(k), get: (k: string) => tex.get(k)!, getTextureKeys: () => [...tex.keys()], on: (_e: string, f: (k: string) => void) => listeners.push(f) };
  return { game: { textures } as never, tex, add };
}
const FIG = 'core/base-kit:chars/human_idle_front';
const ELDER = 'core/base-kit:chars/elder_blink';
const ROE = 'core/base-kit:creatures/roe_walk_left';
const PROP = 'core/base-kit:props/standing_stone';
const smooth = (t: Tex) => t.filter === 0 && t.smoothPixelArt === true;

describe('the kit\'s sampling follows the frame (figures smooth by default, the owner\'s pick of 16.12)', () => {
  beforeEach(() => { castFactor.clear(); for (const k of [FIG, ELDER, ROE, PROP]) castFactor.set(k, 1); });

  test('figures only: bodies, creatures, the elder; a prop stays nearest; B to D to B follows', () => {
    const { game, tex, add } = fakeGame();
    for (const k of [FIG, ELDER, ROE, PROP]) add(k);
    smoothKit(game, false, true);
    expect([FIG, ELDER, ROE].map((k) => smooth(tex.get(k)!))).toEqual([true, true, true]);
    expect(smooth(tex.get(PROP)!)).toBe(false);
    expect([figureSmoothNow(game), kitSmoothNow(game)]).toEqual([true, false]);
    smoothKit(game, false, false);
    expect([FIG, ELDER, ROE, PROP].map((k) => smooth(tex.get(k)!))).toEqual([false, false, false, false]);
    smoothKit(game, false, true);
    expect(smooth(tex.get(FIG)!)).toBe(true);
  });

  test('all: the whole kit; a texture added later follows the switch as it arrives', () => {
    const { game, tex, add } = fakeGame();
    add(FIG);
    smoothKit(game, true, true);
    add(PROP);
    expect([FIG, PROP].map((k) => smooth(tex.get(k)!))).toEqual([true, true]);
    expect(kitSmoothNow(game)).toBe(true);
  });

  test('neither, from the first call: nothing is written to any texture', () => {
    const { game, tex, add } = fakeGame();
    add(FIG);
    tex.get(FIG)!.filter = 0;
    smoothKit(game, false, false);
    expect(tex.get(FIG)!.filter).toBe(0);
  });

  test('the body-light overlay of a figure is sampled as the figure under it, at the switch and when made after it', () => {
    const { game, tex, add } = fakeGame();
    add(FIG); add(PROP);
    add(`body:${FIG}:left`);
    smoothKit(game, false, true);
    expect(smooth(tex.get(`body:${FIG}:left`)!)).toBe(true);
    add(`body:${FIG}:right`);
    followKit(game, `body:${FIG}:right`);
    expect(smooth(tex.get(`body:${FIG}:right`)!)).toBe(true);
    add(`body:${PROP}:left`);
    followKit(game, `body:${PROP}:left`);
    expect(smooth(tex.get(`body:${PROP}:left`)!)).toBe(false);
    smoothKit(game, false, false);
    expect(smooth(tex.get(`body:${FIG}:left`)!)).toBe(false);
  });

  test('the torch copy of a figure (held-torch.ts) is sampled as the figure it was made from, at the switch and when made after it', () => {
    const { game, tex, add } = fakeGame();
    add(FIG);
    add(`torch:${FIG}`);
    smoothKit(game, false, true);
    expect(smooth(tex.get(`torch:${FIG}`)!)).toBe(true);
    add(`torch:${ELDER}`);
    expect(smooth(tex.get(`torch:${ELDER}`)!)).toBe(true);
    smoothKit(game, false, false);
    expect(smooth(tex.get(`torch:${FIG}`)!)).toBe(false);
  });
});
