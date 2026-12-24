/**
 * pnpm anim sheets: the rendered walks of every target that ships (anim.json `ships`) into content/kit/core/chars/,
 * one sheet per view: the poses of the distance-locked walk in order, then the standing pose last
 * (`chars/<sheet>_down|up|left`, 128x128 frames at density 4, `stride` in the kit entry). It also writes
 * tools/anim/feet.json, the planted feet of each sheet by pose, which the game's foot-slide test plays back.
 * The clothed-width rule (anim.json `clothed_width`) is checked on the walk's widest rows and fails the step.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { BODY_ART_PX } from '../../../game/src/contact';
import { WALK_POSE_STRETCH } from '../../../game/src/clips';
import { CONTENT_DIR } from '../load.js';
import { ANIM_DIR, CACHE_DIR, type Settings, type View } from './clip.js';
import { INK_HEX } from '../kit/ink.js';
import { CORE_PALETTE, coreRamp, hexToRgb } from '../kit/palette.js';
import { SPECK_MAX } from '../kit/holes.js';
import { refreshNormals } from '../kit/normals-cli.js';
import { type ClipMeasures, type Stride, widestRow } from './measure.js';
import type { Picture } from './snap.js';

export const SHEET_DIR = join(CONTENT_DIR, 'kit', 'core', 'chars');
export const KIT_FILE = join(CONTENT_DIR, 'kit', 'core', 'kit.json');
export const FEET_FILE = join(ANIM_DIR, 'feet.json');
/** The most ramps a kit sprite may name (schema/src/index.ts). */
export const MAX_RAMPS = 4;

/** The candidate ramps that hold a colour the pictures draw beyond the core palette, in the candidates' order, at least one. */
export function rampsUsed(pictures: readonly Picture[], candidates: readonly string[]): string[] {
  const core = new Set(CORE_PALETTE.map((h) => h.toLowerCase()));
  const left = new Set<string>();
  for (const p of pictures) {
    for (let i = 0; i < p.data.length; i += 4) {
      if ((p.data[i + 3] ?? 0) === 0) continue;
      const hex = `#${[p.data[i], p.data[i + 1], p.data[i + 2]].map((c) => (c as number).toString(16).padStart(2, '0')).join('')}`;
      if (!core.has(hex)) left.add(hex);
    }
  }
  const out: string[] = [];
  for (const id of candidates) {
    const steps = coreRamp(id)?.steps.map((h) => h.toLowerCase()) ?? [];
    if (!steps.some((h) => left.has(h))) continue;
    out.push(id);
    for (const h of steps) left.delete(h);
  }
  return out.length > 0 ? out : [candidates[0] as string];
}

/**
 * Closes the small see-through pockets a render encloses between a limb and the body (the kit check calls an enclosed
 * region of at most `SPECK_MAX` px a speck and refuses it, tools/src/kit/holes.ts): each one is filled with the ink, as a
 * pocket between an arm and a coat reads in a drawing. A larger one is an opening and stays. Returns how many it filled.
 */
export function closeSpecks(strip: Picture, frameWidth: number): number {
  const frames = strip.width / frameWidth;
  const [ir, ig, ib] = hexToRgb(INK_HEX);
  let filled = 0;
  for (let f = 0; f < frames; f += 1) {
    const at = (x: number, y: number) => (y * strip.width + f * frameWidth + x) * 4;
    const clear = (x: number, y: number) => (strip.data[at(x, y) + 3] ?? 0) < 128;
    const seen = new Uint8Array(frameWidth * strip.height);
    const flood = (sx: number, sy: number): [number, number][] => {
      const out: [number, number][] = [];
      const stack: [number, number][] = [[sx, sy]];
      seen[sy * frameWidth + sx] = 1;
      while (stack.length > 0) {
        const [x, y] = stack.pop() as [number, number];
        out.push([x, y]);
        for (let ny = Math.max(0, y - 1); ny <= Math.min(strip.height - 1, y + 1); ny += 1) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(frameWidth - 1, x + 1); nx += 1) {
            if (seen[ny * frameWidth + nx] === 0 && clear(nx, ny)) {
              seen[ny * frameWidth + nx] = 1;
              stack.push([nx, ny]);
            }
          }
        }
      }
      return out;
    };
    // the outside: every see-through region that meets the frame's edge
    for (let x = 0; x < frameWidth; x += 1) for (const y of [0, strip.height - 1]) if (seen[y * frameWidth + x] === 0 && clear(x, y)) flood(x, y);
    for (let y = 0; y < strip.height; y += 1) for (const x of [0, frameWidth - 1]) if (seen[y * frameWidth + x] === 0 && clear(x, y)) flood(x, y);
    for (let y = 0; y < strip.height; y += 1) {
      for (let x = 0; x < frameWidth; x += 1) {
        if (seen[y * frameWidth + x] !== 0 || !clear(x, y)) continue;
        const pocket = flood(x, y);
        if (pocket.length > SPECK_MAX) continue;
        for (const [px, py] of pocket) strip.data.set([ir, ig, ib, 255], at(px, py));
        filled += 1;
      }
    }
  }
  return filled;
}

export const VIEWS: readonly View[] = ['down', 'up', 'left'];

const readPng = (path: string): Picture => {
  const png = PNG.sync.read(readFileSync(path));
  return { width: png.width, height: png.height, data: new Uint8Array(png.data) };
};
const writePng = (path: string, p: Picture) => {
  const png = new PNG({ width: p.width, height: p.height });
  png.data = Buffer.from(p.data);
  writeFileSync(path, PNG.sync.write(png));
};

/** What the game needs of a stride sheet's planted feet: per view, the travel per pose, the slope and each planted run. */
export interface FeetFile {
  about: string;
  sheets: Record<string, Partial<Record<View, { poses: number; travel: number; slope: number; plants: { foot: string; poses: number[]; ys: number[]; icpt: number }[] }>>>;
  held_about: string;
  /** the front and back jogs and runs excused from the 1 px bar, by sheet: the slide measured, which no redraw may pass */
  held: Record<string, HeldSole>;
}

/** A jog or run whose planted sole holds one row while the ground passes: the longest plant, in poses of the cycle, and how far the ground slides under it; null while the clip has no `travel_mpx` to read it by. */
export interface HeldSole {
  poses: number;
  of: number;
  travel: number | null;
  slide: number | null;
}

export interface SheetsResult {
  written: string[];
  problems: string[];
  widths: Record<string, number>;
}

/** The median of a list of numbers. */
const median = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
};

/**
 * The clothed width of a sheet: the widest row of the silhouette (outline included, in frame px) in each pose of the
 * walk, and the median of those over the cycle. The standing frame, last, is not counted: the stance of one frame
 * (a foot forward, an arm out) would stand for the body. Measured in the down view, as the picks were (DECISIONS.md).
 */
export function cycleWidth(strip: Picture, frames: number, w: number): number {
  const widths: number[] = [];
  for (let i = 0; i < frames - 1; i += 1) {
    const one: Picture = { width: w, height: strip.height, data: new Uint8Array(w * strip.height * 4) };
    for (let y = 0; y < strip.height; y += 1) one.data.set(strip.data.subarray((y * strip.width + i * w) * 4, (y * strip.width + (i + 1) * w) * 4), y * w * 4);
    widths.push(widestRow(one));
  }
  return median(widths);
}

/** The cycle width of a committed sheet. */
export function sheetWidth(path: string, w: number): number {
  const strip = readPng(path);
  return cycleWidth(strip, strip.width / w, w);
}

/**
 * The head travel of a walk sheet: how far the top of the figure (its first opaque row) rises and falls across the
 * cycle's poses, the standing frame left out, in art px. The side view is the honest one (seen from the front, a lean
 * toward the camera also moves the head down the frame). The feel layer's bob is dropped for a sheet whose clip
 * carries more than the human jog it was judged on (DECISIONS 2026-10-29, 2026-10-30).
 */
export function headTravel(path: string, w: number): number {
  const strip = readPng(path);
  const poses = strip.width / w - 1;
  const tops: number[] = [];
  for (let f = 0; f < poses; f += 1) {
    let top = strip.height;
    for (let y = 0; y < strip.height && top === strip.height; y += 1) {
      for (let x = f * w; x < (f + 1) * w; x += 1) {
        if (strip.data[(y * strip.width + x) * 4 + 3]! > 0) {
          top = y;
          break;
        }
      }
    }
    tops.push(top);
  }
  return Math.max(...tops) - Math.min(...tops);
}

export const HELD_ABOUT = 'Excused by name from the 1 px bar: the front and back jogs of the three races, and the runs drawn so (hers front and back, the elf\'s and the skeleton\'s back). The planted sole stays on one row of the picture while the ground passes, so the foot slides; `slide` is how far under the longest plant, art px, read off the picture. It is a ceiling: a redraw that slides further fails tools/test/anim-sheets.test.ts. A null slide is not measured: a debt, not a pass. Retry when: a name\'s sheet is redrawn; it leaves the list with it. Read with the 1.08 by which the game lays a jog\'s poses further apart. Hers is 23.4 (23.0 before): the same drawings at the side view\'s distance, so her legs do not jump at a turn.';

/** The rows of a drawn figure's lowest part that are its sole. */
const SOLE_ROWS = 3;

/**
 * The planted feet of a side walk sheet that is drawn and not rendered, read off the picture: a pose whose lowest row is the
 * lowest of its half of the cycle (one half a foot) has a foot on the ground, at the middle of its last `SOLE_ROWS` rows; poses in a row are one plant. In sheet px,
 * the measure of the kit's own `travel_mpx` (the build carries both down to the painted size, kit/cast-scale.ts). The front and back views are not read:
 * a drawn sole holds one row there while the ground passes, so there is no sweep to measure.
 */
export function drawnFeet(path: string, w: number, travel: number): NonNullable<FeetFile['sheets'][string]['left']> {
  const strip = readPng(path);
  const poses = strip.width / w - 1;
  const solid = (f: number, x: number, y: number) => strip.data[(y * strip.width + f * w + x) * 4 + 3]! > 127;
  const across = Array.from({ length: w }, (_, x) => x);
  const lows = Array.from({ length: poses }, (_, f) => {
    let y = strip.height - 1;
    while (y > 0 && !across.some((x) => solid(f, x, y))) y -= 1;
    return y;
  });
  // the camera looks down: the far foot stands on a higher row than the near one, so each half of the cycle has its own ground
  const half = Math.ceil(poses / 2);
  const ground = lows.map((_, f) => Math.max(...(f < half ? lows.slice(0, half) : lows.slice(half))));
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const plants: { foot: string; poses: number[]; ys: number[]; icpt: number }[] = [];
  for (let f = 0; f < poses; f += 1) {
    if (lows[f] !== ground[f]) continue;
    const cols = across.filter((x) => [...Array(SOLE_ROWS).keys()].some((k) => solid(f, x, ground[f]! - k)));
    const at = (cols[0]! + cols.at(-1)!) / 2;
    const run = plants.at(-1);
    if (run && run.poses.at(-1) === f - 1 && f !== half) {
      run.poses.push(f);
      run.ys.push(at);
    } else plants.push({ foot: plants.length === 0 ? 'first' : 'second', poses: [f], ys: [at], icpt: 0 });
  }
  for (const run of plants) run.icpt = r3(run.ys.reduce((a, y, k) => a + y - travel * k, 0) / run.ys.length);
  return { poses, travel, slope: travel, plants };
}

/**
 * The front and back jogs and runs excused from the planted-foot bar, each with its measured slide: art px under its longest plant (`heldSole`), the number feet.json holds it to.
 * A name leaves in the pull request that brings its new sheet; none is added (tools/test/anim-sheets.test.ts).
 */
export const HELD_SLIDES: Readonly<Record<string, number | null>> = {
  human_jog_front: 23.4,
  human_jog_back: 23.4,
  elf_jog_front: 9.1,
  elf_jog_back: 9.6,
  skeleton_jog_front: 29.9,
  skeleton_jog_back: 29.9,
  human_run_front: 46.9,
  human_run_back: 46.9,
  elf_run_back: 82.1,
  skeleton_run_back: null, // not measured, a debt and no pass: its sole keeps its row for 3 of 4 poses and the clip has no travel_mpx
};
export const HELD_GAITS = Object.keys(HELD_SLIDES);
/** Two soles this near across the sheet in poses that follow each other are one foot, still down. */
const SAME_FOOT_PX = 4;

/**
 * The slide of a front or back jog or run, read off the picture. A sole on the cycle's lowest row is on the ground; the same sole there in
 * the next pose has not moved with the ground, so a plant of n poses slides n - 1 poses' travel. A sole that never leaves the row
 * slides the whole cycle. `travel` is the ground a pose covers in the game, art px.
 */
export function heldSole(path: string, w: number, travel: number | null): HeldSole {
  const strip = readPng(path);
  const of = strip.width / w;
  const solid = (f: number, x: number, y: number) => strip.data[(y * strip.width + f * w + x) * 4 + 3]! > 127;
  let ground = strip.height - 1;
  while (ground > 0 && !Array.from({ length: strip.width }, (_, x) => x).some((x) => solid(0, x, ground))) ground -= 1;
  // the middles of the soles on the ground in each pose; a gap of more than one column parts two soles
  const soles = Array.from({ length: of }, (_, f) => {
    const runs: [number, number][] = [];
    if (!Array.from({ length: w }, (_, x) => x).some((x) => solid(f, x, ground))) return [];
    for (let x = 0; x < w; x += 1) {
      if (![...Array(SOLE_ROWS).keys()].some((k) => solid(f, x, ground - k))) continue;
      const run = runs.at(-1);
      if (run && x - run[1] <= 2) run[1] = x;
      else runs.push([x, x]);
    }
    return runs.map(([a, b]) => (a + b) / 2);
  });
  let poses = 0;
  let round = false;
  for (let f = 0; f < of; f += 1) {
    for (const from of soles[f]!) {
      let at: number | undefined = from;
      let n = 0;
      while (at !== undefined && n < of) {
        n += 1;
        const here: number = at;
        at = soles[(f + n) % of]!.filter((x) => Math.abs(x - here) <= SAME_FOOT_PX).sort((a, b) => Math.abs(a - here) - Math.abs(b - here))[0];
      }
      poses = Math.max(poses, n);
      round ||= n === of && at !== undefined;
    }
  }
  return { poses, of, travel, slide: travel === null ? null : Math.round((round ? of : Math.max(0, poses - 1)) * travel * 10) / 10 };
}

/** The held gaits of the kit as they are drawn now, a pose's ground as the game lays it (a jog's poses stand WALK_POSE_STRETCH further apart than measured, a run's do not). */
export function heldGaits(kit: { kit: { sprites: Record<string, Record<string, unknown>> } }, w: number): FeetFile['held'] {
  return Object.fromEntries(HELD_GAITS.map((name) => {
    const clip = kit.kit.sprites[`chars/${name}`]?.clip as { verb: string; travel_mpx?: number; fit_permille?: number };
    const stretch = clip.verb === 'jog' ? WALK_POSE_STRETCH : 1;
    const travel = clip.travel_mpx === undefined ? null : Math.round((clip.travel_mpx * (clip.fit_permille ?? 1000) * BODY_ART_PX * stretch) / 1000) / 1000;
    return [name, heldSole(join(SHEET_DIR, `${name}.png`), w, travel)];
  }));
}

/** The clothed-width rule over the cycle widths: each pair's first sheet at most `max_pct` of the second's, and no sheet of `max_px` past its own width. */
export function widthProblems(widths: Record<string, number>, rule: Settings['clothed_width']): string[] {
  const out: string[] = [];
  for (const [narrow, wide] of rule.pairs) {
    const a = widths[`${narrow}_down`];
    const b = widths[`${wide}_down`];
    if (a === undefined || b === undefined) continue;
    if (a * 100 > b * rule.max_pct) out.push(`${narrow} is ${a} px wide through its walk, ${Math.round((100 * a) / b)}% of ${wide} (${b} px); the rule is at most ${rule.max_pct}%`);
  }
  for (const [name, most] of Object.entries(rule.max_px ?? {})) {
    const px = widths[name];
    if (px !== undefined && px > most) out.push(`${name} is ${px} px wide through its walk; it may not grow past ${most} px`);
  }
  return out;
}

/** Builds the sheets from the casts under tools/.cache/anim/cast/ and updates the kit and the feet file. */
export function buildSheets(settings: Settings, write = true): SheetsResult {
  const result: SheetsResult = { written: [], problems: [], widths: {} };
  const kit = JSON.parse(readFileSync(KIT_FILE, 'utf8')) as { kit: { sprites: Record<string, Record<string, unknown>> } };
  const feet: FeetFile = {
    about: 'The planted feet of every walk sheet in content/kit/core/chars, written by `pnpm anim sheets` from the render, or read off the picture for a sheet that is drawn (never by hand). The game test plays the real walker and the real pose rule against it and measures how far a planted foot is from the ground.',
    sheets: {},
    held_about: HELD_ABOUT,
    held: {},
  };
  const [fw, fh] = settings.frame.size;
  const pending: [string, Picture][] = [];
  for (const [id, target] of Object.entries(settings.targets)) {
    if (target.shipped !== undefined) {
      // another drawing holds this sheet's place: its side feet are read off the picture
      const stride = kit.kit.sprites[`chars/${target.shipped}_left`]?.stride as { travel_mpx: number };
      feet.sheets[target.shipped] = { left: drawnFeet(join(SHEET_DIR, `${target.shipped}_left.png`), fw, stride.travel_mpx / 1000) };
    }
    if (target.ships === undefined) continue;
    const { sheet } = target.ships;
    const clip = target.ships.clip ?? 'jog';
    const walk = join(CACHE_DIR, 'cast', id, clip);
    const stand = join(CACHE_DIR, 'cast', id, 'stand');
    if (!existsSync(join(walk, `${clip}.json`)) || !existsSync(join(stand, 'stand.json'))) {
      result.problems.push(`${id}: not rendered (pnpm anim render ${clip} stand --target ${id})`);
      continue;
    }
    const info = JSON.parse(readFileSync(join(walk, `${clip}.json`), 'utf8')) as { poses: number; ramps: string[] };
    const measures = JSON.parse(readFileSync(join(walk, 'measures.json'), 'utf8')) as ClipMeasures;
    if (measures.problems.length > 0) result.problems.push(`${id}: ${clip} has open problems (${measures.problems.length}), first: ${measures.problems[0]}`);
    feet.sheets[sheet] = {};
    const strips: Partial<Record<View, { strip: Picture; frames: number; travel: number; slope: number; plants: Stride['plants'] }>> = {};
    for (const view of VIEWS) {
      const m = measures.views[view];
      if (m?.stride === undefined) {
        result.problems.push(`${id}: no stride measured in the ${view} view`);
        continue;
      }
      const frames = info.poses + 1;
      const strip: Picture = { width: fw * frames, height: fh, data: new Uint8Array(fw * frames * fh * 4) };
      for (let i = 0; i < frames; i += 1) {
        const file = i < info.poses ? join(walk, 'sprites', `${clip}_${view}_${String(i).padStart(2, '0')}.png`) : join(stand, 'sprites', `stand_${view}_00.png`);
        const sprite = readPng(file);
        if (sprite.width !== fw || sprite.height !== fh) {
          result.problems.push(`${file} is ${sprite.width}x${sprite.height}, the frame is ${fw}x${fh}`);
          continue;
        }
        for (let y = 0; y < fh; y += 1) strip.data.set(sprite.data.subarray(y * fw * 4, (y + 1) * fw * 4), (y * strip.width + i * fw) * 4);
      }
      closeSpecks(strip, fw);
      strips[view] = { strip, frames, travel: m.stride.travelPerPose, slope: m.stride.slope, plants: m.stride.plants };
    }
    // the ramps the sheet names: those of the target that hold a colour it draws beyond the core palette
    const named = rampsUsed(Object.values(strips).map((v) => v.strip), info.ramps);
    if (named.length > MAX_RAMPS) result.problems.push(`${id}: the sheet draws in ${named.length} ramps (${named.join(', ')}), a sprite names at most ${MAX_RAMPS}`);
    for (const view of VIEWS) {
      const v = strips[view];
      if (v === undefined) continue;
      const name = `${sheet}_${view}`;
      pending.push([join(SHEET_DIR, `${name}.png`), v.strip]);
      result.written.push(join(SHEET_DIR, `${name}.png`));
      // `scale` is the scale audit's (#509), not the render's: a regeneration keeps what the entry declares
      const scale = kit.kit.sprites[`chars/${name}`]?.scale;
      kit.kit.sprites[`chars/${name}`] = {
        file: `chars/${name}.png`,
        w: fw,
        h: fh,
        frames: v.frames,
        density: 4,
        ramps: named,
        stride: { travel_mpx: Math.round(v.travel * 1000), anchor: [...settings.frame.anchor], ...(target.ships.bob === false ? { bob: false } : {}) },
        ...(scale === undefined ? {} : { scale }),
      };
      feet.sheets[sheet]![view] = { poses: info.poses, travel: v.travel, slope: v.slope, plants: v.plants };
      result.widths[name] = cycleWidth(v.strip, v.frames, fw);
    }
  }
  // the number written is a ceiling: a worse drawing never raises it, and one that cannot be measured never drops it
  const before = existsSync(FEET_FILE) ? (JSON.parse(readFileSync(FEET_FILE, 'utf8')) as Partial<FeetFile>).held : undefined;
  for (const [name, now] of Object.entries(heldGaits(kit, fw))) {
    const was = before?.[name];
    feet.held[name] = was !== undefined && was.slide !== null && (now.slide === null || was.slide < now.slide) ? was : now;
  }
  result.problems.push(...widthProblems(result.widths, settings.clothed_width));
  if (write && result.problems.length === 0) {
    mkdirSync(SHEET_DIR, { recursive: true });
    for (const [path, strip] of pending) writePng(path, strip);
    writeFileSync(KIT_FILE, `${JSON.stringify(kit, null, 2)}\n`);
    writeFileSync(FEET_FILE, `${JSON.stringify(feet, null, 1)}\n`);
    // every sheet written carries its normal map (tools/src/kit/normals.ts), so the depth the light reads moves with the drawing
    refreshNormals({ root: join(CONTENT_DIR, '..') });
  }
  return result;
}

/** The credit lines of the characters the game ships (CREDITS.md "Characters"): one per race, from the target's `credit`, so a model's licence is never left out. */
export function characterCredits(settings: Settings): string[] {
  const byRace = new Map<string, Set<string>>();
  for (const target of Object.values(settings.targets)) {
    const sheet = target.ships?.sheet ?? target.shipped;
    if (sheet === undefined) continue;
    const race = sheet.replace(/_w$/, '');
    if (target.credit === undefined) throw new Error(`the target of the sheet ${sheet} ships without a credit in anim.json`);
    byRace.set(race, (byRace.get(race) ?? new Set()).add(target.credit));
  }
  return [...byRace.entries()].sort(([a], [b]) => a.localeCompare(b)).flatMap(([race, credits]) => [...credits].map((c) => `- ${race[0]!.toUpperCase()}${race.slice(1)}: ${c}.`));
}
