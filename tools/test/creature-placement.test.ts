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
 * Walk and run are left out: a stride moves both.
 *
 * A sheet's lead (`creature_clip.lead`, frames played once from standing into the loop) is not part of that median: it joins two
 * sheets, and its legs may stagger. Seen from the side each lead frame keeps its rear hoof between where the idle's first frame has
 * it and where the loop's first frame has it; seen from the front or back its box middle stays on the idle's.
 */
const STANDING = ['graze', 'drink', 'alert'] as const;
const BAR = 2;

interface Sheet {
  file: string;
  w: number;
  h: number;
  frames: number;
  creature_clip?: { creature: string; view: 'left' | 'front' | 'back'; verb: string; lead?: number; anchor: [number, number]; fit_permille?: number };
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

type Pixel = [number, number];

function framesOf(dir: string, s: Sheet): Pixel[][] {
  const png = readPng(join(dir, s.file));
  const perRow = png.width / s.w;
  return Array.from({ length: s.frames }, (_, i) => {
    const solid: Pixel[] = [];
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const px = ((Math.floor(i / perRow) * s.h + y) * png.width + (i % perRow) * s.w + x) * 4;
        if (png.data[px + 3]! > 0) solid.push([x, y]);
      }
    }
    return solid;
  });
}

const boxMiddle = (solid: Pixel[]) => (Math.min(...solid.map(([x]) => x)) + Math.max(...solid.map(([x]) => x))) / 2;

function hindFeet(solid: Pixel[]): number {
  const xs = solid.map(([x]) => x);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const ground = Math.max(...solid.map(([, y]) => y));
  const feet = solid.filter(([x, y]) => y >= ground - 5 && x >= right - 0.55 * (right - left)).map(([x]) => x);
  return feet.reduce((sum, x) => sum + x, 0) / feet.length;
}

/** The middle of the rearmost run of solid columns in the bottom 4 rows of a figure that faces left. */
function rearHoof(solid: Pixel[]): number {
  const ground = Math.max(...solid.map(([, y]) => y));
  const cols = new Set(solid.filter(([, y]) => y >= ground - 3).map(([x]) => x));
  const end = Math.max(...cols);
  let start = end;
  while (cols.has(start - 1)) start--;
  return (start + end) / 2;
}

/** An x of a sheet as the client places it: from the sheet's own ground point, at its own fit. */
const placed = (s: Sheet, x: number) => ((x - s.creature_clip!.anchor[0]) * (s.creature_clip!.fit_permille ?? 1000)) / 1000;

/**
 * How far, in art pixels, the worst of a sheet's lead frames stands outside its place; 0 or less is inside. `frames` are the
 * sheet's own, handed in so a test can move them.
 */
function leadOutside(s: Sheet, frames: Pixel[][], idle: { dir: string; s: Sheet }): number {
  const lead = frames.slice(0, s.creature_clip!.lead);
  const standingFrames = framesOf(idle.dir, idle.s);
  if (s.creature_clip!.view !== 'left') {
    const at = placed(idle.s, median(standingFrames.map(boxMiddle)));
    return Math.max(...lead.map((f) => Math.abs(placed(s, boxMiddle(f)) - at) - BAR));
  }
  const ends = [placed(idle.s, rearHoof(standingFrames[0]!)), placed(s, rearHoof(frames[s.creature_clip!.lead!]!))];
  return Math.max(...lead.map((f) => placed(s, rearHoof(f))).map((at) => Math.max(Math.min(...ends) - BAR - at, at - Math.max(...ends) - BAR)));
}

function place(dir: string, s: Sheet): number {
  const measure = s.creature_clip!.view === 'left' ? hindFeet : boxMiddle;
  return placed(s, median(framesOf(dir, s).slice(s.creature_clip!.lead ?? 0).map(measure)));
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

  const idleOf = (s: Sheet) => {
    const { creature, view } = s.creature_clip!;
    const idle = all.find((o) => o.s.creature_clip!.creature === creature && o.s.creature_clip!.view === view && o.s.creature_clip!.verb === 'idle');
    expect(idle, `${creature} ${view} has no idle sheet`).toBeDefined();
    return idle!;
  };

  test.each(standing.map((x) => [x.key, x] as const))('%s sits where its idle sheet sits', (_key, { dir, s }) => {
    const idle = idleOf(s);
    expect(Math.abs(place(dir, s) - place(idle.dir, idle.s)), 'art pixels off the idle sheet').toBeLessThanOrEqual(BAR);
  });

  const led = standing.filter(({ s }) => s.creature_clip!.lead);

  test.each(led.map((x) => [x.key, x] as const))('the lead of %s goes from where the idle stands to where its loop stands', (_key, { dir, s }) => {
    expect(leadOutside(s, framesOf(dir, s), idleOf(s)), 'art pixels outside its place').toBeLessThanOrEqual(0);
  });

  test.each(led.map((x) => [x.key, x] as const))('a lead frame of %s drawn 5 placed pixels aside is caught, to either side', (_key, { dir, s }) => {
    // the bar is in placed pixels, so the move is too: a sheet shown small (the hare, at 616) moves more of its own pixels. Seen from the
    // side the place of a lead frame is a band between two rear hooves, so the move is 5 placed pixels past the band's width: a crouched
    // hare lays its whole hind foot down, and its loop's rear hoof stands 2 placed pixels behind the standing one's (the hind feet match)
    const idle = idleOf(s);
    const spread = s.creature_clip!.view === 'left'
      ? Math.abs(placed(idle.s, rearHoof(framesOf(idle.dir, idle.s)[0]!)) - placed(s, rearHoof(framesOf(dir, s)[s.creature_clip!.lead!]!)))
      : 0;
    const aside = Math.ceil(((5 + spread) * 1000) / (s.creature_clip!.fit_permille ?? 1000));
    for (const dx of [-aside, aside]) {
      const frames = framesOf(dir, s).map((f, i) => (i === 1 ? f.map(([x, y]): Pixel => [x + dx, y]) : f));
      expect(leadOutside(s, frames, idleOf(s)), `moved ${dx}`).toBeGreaterThan(0);
    }
  });

  test.each(led.filter(({ s }) => s.creature_clip!.view === 'left').map((x) => [x.key, x] as const))('a lead frame of %s drawn one placed pixel past the edge of its band is caught', (_key, { dir, s }) => {
    const idle = idleOf(s);
    const frames = framesOf(dir, s);
    const ends = [placed(idle.s, rearHoof(framesOf(idle.dir, idle.s)[0]!)), placed(s, rearHoof(frames[s.creature_clip!.lead!]!))];
    const at = placed(s, rearHoof(frames[1]!));
    const fit = s.creature_clip!.fit_permille ?? 1000;
    const past = (edge: number, sign: 1 | -1) => sign * Math.ceil(((edge - at) * sign + 1) * 1000 / fit);
    for (const dx of [past(Math.max(...ends) + BAR, 1), past(Math.min(...ends) - BAR, -1)]) {
      const moved = frames.map((f, i) => (i === 1 ? f.map(([x, y]): Pixel => [x + dx, y]) : f));
      expect(leadOutside(s, moved, idle), `moved ${dx}`).toBeGreaterThan(0);
    }
  });
});
