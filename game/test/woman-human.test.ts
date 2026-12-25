/** The human is the woman in every sheet the game can show (DECISIONS 2026-12-22), and her soles stand on one screen row whether she stands or moves. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Bundle } from '@game/kernel';
import { readPng } from '../../tools/src/pngcache';
import { app } from '../src/app';
import { type ClipSprite, type ClipVerb, DEFERRED_CLIPS, WALK_POSE_STRETCH } from '../src/clips';
import { SOLE_BELOW_BOTTOM, bottomRow } from '../src/contact';
import { bodyOf, footOrigin } from '../src/kitart';
import { castFactor } from '../src/painted-scale';

const DIR = new URL('../../content/kit/core/', import.meta.url);
type Entry = ClipSprite & { file: string; ramps?: string[] };
const kit = JSON.parse(readFileSync(new URL('kit.json', DIR), 'utf8')).kit as { sprites: Record<string, Entry> };
const HUMAN = Object.entries(kit.sprites).filter(([k]) => /^chars\/human_/.test(k));
const REF = 'core/base-kit:';

/** Sheets of the man that nothing the player can do shows today, each with its reason. */
const NOT_SHOWN: Record<string, string> = {
  w: 'the second look, whose toggle is off (ui/title.ts FEMALE_LOOK_SHOWN)',
  'reed-walker': 'a set drawn whole, only behind ?sets=1',
  'hardened-leathers': 'a set drawn whole, only behind ?sets=1',
  'digger-leathers': 'a set drawn whole, only behind ?sets=1',
};

describe('every human sheet the game can reach is the woman', () => {
  test.each(HUMAN)('%s', (key, e) => {
    const verb = e.clip?.verb as ClipVerb | undefined;
    const set = /^chars\/human_([a-z-]+)_(?:down|left|up)$/.exec(key)?.[1];
    if ((verb && DEFERRED_CLIPS.has(verb)) || (!e.clip && set && set in NOT_SHOWN)) return;
    expect(e.ramps, `${key} is still the man`).toContain('woman-top');
  });
});

describe('the walk sheet of the race\'s sprite', () => {
  test.each([['down', 'front'], ['left', 'left'], ['up', 'back']])('%s is her jog and then her stand, laid as far apart as the game lays the jog', (dir, view) => {
    const walk = kit.sprites[`chars/human_${dir}`]! as Entry & { stride: { travel_mpx: number } };
    const jog = kit.sprites[`chars/human_jog_${view}`]!;
    expect(walk.stride.travel_mpx).toBe(Math.round(jog.clip!.travel_mpx! * WALK_POSE_STRETCH));
    expect(walk.frames).toBe(jog.frames + 1);
  });
});

describe('her soles stay on one row of the screen', () => {
  const read = (key: string) => readPng(fileURLToPath(new URL(kit.sprites[key]!.file, DIR)));
  const lowest = (key: string, frame: number): number => {
    const { w, h, cols } = kit.sprites[key]! as Entry & { cols?: number };
    const p = read(key);
    const at = [(frame % (cols ?? 1e9)) * w, Math.floor(frame / (cols ?? 1e9)) * h] as const;
    return bottomRow(0, w, h, (_f, x, y) => p.data[((at[1] + y) * p.width + at[0] + x) * 4 + 3]!);
  };
  /** The sole's place under the body's point, world px, on a painted land: the origin is the game's own (`footOrigin`), the lowest frame is a planted one. */
  const sole = (key: string): number => {
    const e = kit.sprites[key]!;
    const frame = (n: number) => ({ source: { image: { key, n } }, cutX: 0, cutY: 0, cutWidth: e.w, cutHeight: e.h });
    const spr = { texture: { key: REF + key, get: (n: number) => frame(n) } } as unknown as Parameters<typeof footOrigin>[1];
    const low = Math.max(...Array.from({ length: e.frames ?? 1 }, (_, i) => lowest(key, i)));
    const row = ((e.clip?.fit_permille ?? 1000) / 1000 / e.density) * bodyOf(REF + key);
    return (low + SOLE_BELOW_BOTTOM - footOrigin(REF + key, spr) * e.h) * row;
  };

  const old = app.bundle;
  beforeEach(() => {
    app.bundle = { sprites: Object.fromEntries(HUMAN.map(([k, e]) => [REF + k, e])) } as unknown as Bundle;
    for (const [k] of HUMAN) castFactor.set(REF + k, 1);
    vi.stubGlobal('document', {
      createElement: () => {
        let shown: { key: string; n: number } | undefined;
        const c = { width: 0, height: 0, getContext: () => ctx };
        const ctx = {
          drawImage: (image: { key: string; n: number }) => void (shown = image),
          getImageData: (_x: number, _y: number, w: number, h: number) => {
            const p = read(shown!.key);
            const data = new Uint8ClampedArray(w * h * 4);
            for (let y = 0; y < h; y++) for (let x = 0; x < w * 4; x++) data[y * w * 4 + x] = p.data[y * p.width * 4 + shown!.n * w * 4 + x]!;
            return { data };
          },
        };
        return c;
      },
    });
  });
  afterEach(() => {
    app.bundle = old;
    castFactor.clear();
    vi.unstubAllGlobals();
  });

  // the foot of these three goes with the ground up or down the screen, so they have no one row: tools/test/gait-stands-where-it-stops.test.ts holds them
  const ON_THE_GROUND = new Set(['jog_front', 'jog_back', 'run_front']);
  for (const view of ['front', 'left', 'back'])
    test.each(['jog', 'run', 'slow_walk', 'sneak'].filter((verb) => !ON_THE_GROUND.has(`${verb}_${view}`)))(`${view}: the %s stands where she stands, within half an art px`, (verb) => {
      const apart = sole(`chars/human_${verb}_${view}`) - sole(`chars/human_idle_${view}`);
      expect(Math.abs(apart)).toBeLessThanOrEqual(0.5 / 4);
    });
});
