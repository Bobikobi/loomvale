import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT } from '../src/load.js';
import { readPng } from '../src/pngcache.js';

/**
 * A creature that starts to graze, drink or stand on guard stays where it stood (public #1027): all sheets of a view hang on one
 * ground point, so a sheet drawn off the middle of its idle sheet makes the animal jump sideways on screen. The roe's front graze
 * and drink shipped 9 art pixels to the left (#1103): the cutter had aligned them by their bottom rows, which hold one hoof of a
 * standing roe and two of a head-down one.
 *
 * Measured as the client places a sheet (`creatureX`: from its own ground point, at its own fit), against the idle sheet of the same
 * creature and view, as the median over a sheet's frames:
 *   front, back  the middle of the figure's box;
 *   left         the hind feet (the rear 55% of the box, bottom 6 rows): a lowered head moves the box, not the feet.
 * Walk is left out: a stride moves both.
 */
const STANDING = ['graze', 'drink', 'alert'] as const;
const BAR = 2;

interface Sheet {
  file: string;
  w: number;
  h: number;
  frames: number;
  creature_clip?: { creature: string; view: 'left' | 'front' | 'back'; verb: string; anchor: [number, number]; fit_permille?: number };
}

function sheets(): { dir: string; key: string; s: Sheet }[] {
  const root = join(REPO_ROOT, 'content', 'kit');
  return readdirSync(root).flatMap((name) => {
    const file = join(root, name, 'kit.json');
    if (!existsSync(file)) return [];
    const all = (JSON.parse(readFileSync(file, 'utf8')) as { kit: { sprites: Record<string, Sheet> } }).kit.sprites;
    return Object.entries(all).filter(([, s]) => s.creature_clip).map(([key, s]) => ({ dir: join(root, name), key, s }));
  });
}

const median = (v: number[]) => {
  const a = [...v].sort((p, q) => p - q);
  return (a[(a.length - 1) >> 1]! + a[a.length >> 1]!) / 2;
};

function place(dir: string, s: Sheet): number {
  const png = readPng(join(dir, s.file));
  const perRow = png.width / s.w;
  const at: number[] = [];
  for (let i = 0; i < s.frames; i++) {
    const solid: [number, number][] = [];
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const px = ((Math.floor(i / perRow) * s.h + y) * png.width + (i % perRow) * s.w + x) * 4;
        if (png.data[px + 3]! > 0) solid.push([x, y]);
      }
    }
    const xs = solid.map(([x]) => x);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    if (s.creature_clip!.view !== 'left') {
      at.push((left + right) / 2);
      continue;
    }
    const ground = Math.max(...solid.map(([, y]) => y));
    const feet = solid.filter(([x, y]) => y >= ground - 5 && x >= right - 0.55 * (right - left)).map(([x]) => x);
    at.push(feet.reduce((sum, x) => sum + x, 0) / feet.length);
  }
  const { anchor, fit_permille = 1000 } = s.creature_clip!;
  return ((median(at) - anchor[0]) * fit_permille) / 1000;
}

describe('a creature that stops to eat or look up stays where it stood', () => {
  const all = sheets();
  const standing = all.filter(({ s }) => (STANDING as readonly string[]).includes(s.creature_clip!.verb));

  test('there are such sheets to measure', () => {
    expect(standing.length).toBeGreaterThan(0);
  });

  test('a ground point moved under unchanged pixels moves the measure with it', () => {
    const { dir, s } = standing[0]!;
    const clip = s.creature_clip!;
    const moved: Sheet = { ...s, creature_clip: { ...clip, anchor: [clip.anchor[0] - 9, clip.anchor[1]] } };
    expect(place(dir, moved) - place(dir, s)).toBeCloseTo((9 * (clip.fit_permille ?? 1000)) / 1000, 6);
  });

  test.each(standing.map((x) => [x.key, x] as const))('%s sits where its idle sheet sits', (_key, { dir, s }) => {
    const { creature, view } = s.creature_clip!;
    const idle = all.find((o) => o.s.creature_clip!.creature === creature && o.s.creature_clip!.view === view && o.s.creature_clip!.verb === 'idle');
    expect(idle, `${creature} ${view} has no idle sheet`).toBeDefined();
    expect(Math.abs(place(dir, s) - place(idle!.dir, idle!.s)), 'art pixels off the idle sheet').toBeLessThanOrEqual(BAR);
  });
});
