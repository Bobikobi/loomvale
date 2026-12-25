/**
 * Which way a left sheet faces, measured. The game draws the right side as the left sheet flipped (game/src/clips.ts viewOf), so a left sheet
 * whose figure faces right makes the person move backwards both ways: the skeleton's side jog did from 07.12 to 22.12, and the elf's side dig too.
 *
 * The head (the top fifth of the body) of a clip's first cell (the last of a knockdown and a push, `STANDS_LAST`) is laid on the head of the same race's standing cell, the first of its left `hit`
 * clip, once as drawn and once mirrored. The heads are compared by light alone, each by its own mean and spread, so another palette or shade does
 * not count, at the best of a few small shifts. The nearer of the two must be the one as drawn: ratio = distance as drawn / distance mirrored < 1.
 *
 * Judged: every sheet with a `clip` of a race and the view left. Not judged: the carry clips (the stone covers the head), and the sheets with no
 * clip of their own (the first small figures and the clothing trials), whose heads are another drawing's and lie near neither.
 *
 * Front and back sheets are held too: the skeleton's front run showed its back from 07.12 to 23.12. A mirror does not tell a face from a nape, so
 * the head is laid on the first heads of the race's other sheets, and the mean distance to the nearest NEAREST of its own view is divided by the
 * same of the other view. One standing head a view does not do: a right sheet (the elf's back run, lighter hair) read 1.27 on it. The wrong sheet
 * read 1.39 this way and the highest right one 1.08, so VIEW_BAR stands between them. It misses a sheet whose head is about as near to both views
 * (a crouch, a head thrown back): a few in a hundred of the shipped sheets, put under the other view, would pass. The eye stays the judge there.
 */
import { join } from 'node:path';

import type { PNG } from 'pngjs';

import type { Assembled } from './assemble';
import type { Issue } from './load';
import { readPng } from './pngcache';

/** The clip whose first cell is the race's standing figure. */
const STANDING = 'hit';
/** Clips whose head is covered. */
const COVERED: ReadonlySet<string> = new Set(['carry']);
/** Clips judged by their last cell, where the person stands again: a knockdown begins lying down, and a push has a hand beside the head. */
const STANDS_LAST: ReadonlySet<string> = new Set(['down', 'push']);
const ALPHA_MIN = 127;
/** The share of the body's height that is the head. */
const HEAD = 0.2;
/** Front and back: the head's share, half the crop's width in head heights (about the crown, so shoulders and hands stay out), the heads counted a view, and the bar. */
const VIEW_HEAD = 0.24;
const VIEW_HALF = 0.55;
const NEAREST = 3;
export const VIEW_BAR = 1.2;
/** Right sheets the measure reads wrong, `<kit>:<name>`, each looked at beside the race's other sheets by the owner or the manager; none today. */
const VIEW_SEEN: ReadonlySet<string> = new Set<string>();
const N = 24;
/** What a pixel outside the figure reads as, in spreads of the head's own light. */
const EMPTY = -2;

/**
 * The head of one cell of the sheet (`cell`, the first when not named) as N x N light values about their mean, empty pixels EMPTY; undefined for an empty cell.
 * `half`: a crop of that many head heights each side of the crown's middle, not the head's own width.
 */
export function headOf(png: PNG, w: number, h: number, cell = 0, share = HEAD, half?: number): Float64Array | undefined {
  const x0 = cell * w;
  const solid = (x: number, y: number): boolean => x >= 0 && x < w && (png.data[(y * png.width + x0 + x) * 4 + 3] ?? 0) > ALPHA_MIN;
  let top = h, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { if (y < top) top = y; bottom = y; }
  if (bottom < 0) return undefined;
  const rows = Math.max(4, Math.round((bottom - top + 1) * share));
  let left = w, right = -1;
  const wide = half === undefined ? rows : Math.round(rows / 2);
  for (let y = top; y < top + wide; y++) for (let x = 0; x < w; x++) if (solid(x, y)) { left = Math.min(left, x); right = Math.max(right, x); }
  if (half !== undefined) { const middle = (left + right) / 2; left = Math.round(middle - rows * half); right = Math.round(middle + rows * half); }
  const cols = right - left + 1;
  const out = new Float64Array(N * N).fill(EMPTY);
  const seen: number[] = [];
  const light = new Float64Array(N * N).fill(NaN);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    // the cell's middle, taken from the picture's own pixel there
    const x = left + Math.floor(((i + 0.5) * cols) / N), y = top + Math.floor(((j + 0.5) * rows) / N);
    if (!solid(x, y)) continue;
    const at = (y * png.width + x0 + x) * 4;
    const v = 0.3 * png.data[at]! + 0.59 * png.data[at + 1]! + 0.11 * png.data[at + 2]!;
    light[j * N + i] = v;
    seen.push(v);
  }
  const mean = seen.reduce((a, b) => a + b, 0) / seen.length;
  const spread = Math.sqrt(seen.reduce((a, b) => a + (b - mean) ** 2, 0) / seen.length) || 1;
  for (let k = 0; k < N * N; k++) if (!Number.isNaN(light[k]!)) out[k] = (light[k]! - mean) / spread;
  return out;
}

const mirrored = (a: Float64Array): Float64Array => a.map((_, k) => a[Math.floor(k / N) * N + (N - 1 - (k % N))]!);

/** The mean difference of two heads at the best shift of up to 3 across and 2 down. */
function distance(a: Float64Array, b: Float64Array): number {
  let best = Infinity;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -3; dx <= 3; dx++) {
    let sum = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x + dx, v = y + dy;
      sum += Math.abs((u < 0 || v < 0 || u >= N || v >= N ? EMPTY : a[v * N + u]!) - b[y * N + x]!);
    }
    best = Math.min(best, sum / (N * N));
  }
  return best;
}

/** Distance as drawn over distance mirrored: under 1 the head looks the way the standing one does. */
export function facingRatio(head: Float64Array, standing: Float64Array): number {
  return distance(head, standing) / Math.max(1e-9, distance(mirrored(head), standing));
}

/** Every judged left sheet with its ratio. */
export function facings(a: Pick<Assembled, 'kits'>): { kitId: string; name: string; file: string; cell: number; ratio: number }[] {
  const all = Object.entries(a.kits).flatMap(([kitId, kit]) => Object.entries(kit.sprites)
    .filter(([, s]) => s.clip?.view === 'left')
    .map(([name, s]) => ({ kitId, name, file: s.file, clip: s.clip!, cell: STANDS_LAST.has(s.clip!.verb) ? s.frames - 1 : 0, head: (cell: number) => {
      try { return headOf(readPng(join(kit.dir, s.file)), s.w, s.h, cell); } catch { return undefined; } // a missing or unreadable picture is checkKits' to report
    } })));
  const standing = new Map<string, Float64Array>();
  // the core's own standing figure first: another kit's clip of the same race is judged by it, never the other way round
  for (const s of [...all].sort((p, q) => Number(q.kitId.startsWith('core/')) - Number(p.kitId.startsWith('core/')))) if (s.clip.verb === STANDING && !standing.has(s.clip.race)) { const h = s.head(0); if (h) standing.set(s.clip.race, h); }
  return all.flatMap((s) => {
    const ref = standing.get(s.clip.race);
    if (!ref || COVERED.has(s.clip.verb)) return [];
    const head = s.head(s.cell);
    return head ? [{ kitId: s.kitId, name: s.name, file: s.file, cell: s.cell, ratio: facingRatio(head, ref) }] : [];
  });
}

/** A front or back sheet's first head, as the view check reads it. */
export const viewHeadOf = (png: PNG, w: number, h: number): Float64Array | undefined => headOf(png, w, h, 0, VIEW_HEAD, VIEW_HALF);

export interface ViewHead { kitId: string; name: string; file: string; race: string; view: 'front' | 'back'; head: Float64Array }

/** The first heads of every judged front and back sheet. */
export function viewHeads(a: Pick<Assembled, 'kits'>): ViewHead[] {
  return Object.entries(a.kits).flatMap(([kitId, kit]) => Object.entries(kit.sprites).flatMap(([name, s]) => {
    const view = s.clip?.view;
    if (!s.clip || (view !== 'front' && view !== 'back') || COVERED.has(s.clip.verb)) return [];
    let head: Float64Array | undefined;
    try { head = viewHeadOf(readPng(join(kit.dir, s.file)), s.w, s.h); } catch { return []; } // a missing or unreadable picture is checkKits' to report
    return head ? [{ kitId, name, file: s.file, race: s.clip.race, view, head }] : [];
  }));
}

/** Mean distance to the nearest heads of its own view over that of the other view; undefined while the race has too few sheets of either. */
export function viewRatio(q: ViewHead, all: readonly ViewHead[]): number | undefined {
  // the core's own sheets are the measure where it has the race: another kit's clip is judged by them, never the other way round
  const core = all.filter((o) => o.race === q.race && o.kitId.startsWith('core/'));
  const refs = core.length ? core : all.filter((o) => o.race === q.race);
  const near = (own: boolean): number | undefined => {
    const d = refs.filter((o) => (o.view === q.view) === own && !(o.kitId === q.kitId && o.name === q.name)).map((o) => distance(q.head, o.head)).sort((x, y) => x - y);
    return d.length < NEAREST ? undefined : d.slice(0, NEAREST).reduce((u, v) => u + v, 0) / NEAREST;
  };
  const own = near(true), other = near(false);
  return own === undefined || other === undefined ? undefined : own / Math.max(1e-9, other);
}

function checkViews(a: Pick<Assembled, 'kits'>): Issue[] {
  const all = viewHeads(a);
  return all.flatMap((q) => {
    const ratio = viewRatio(q, all);
    return ratio === undefined || ratio < VIEW_BAR || VIEW_SEEN.has(`${q.kitId}:${q.name}`) ? [] : [{
      file: `${a.kits[q.kitId]!.rel}/${q.file}`,
      where: `art.facing.${q.kitId}:${q.name}`,
      message: `a ${q.view} sheet must show the figure's ${q.view}, and this head lies nearer to the race's ${q.view === 'front' ? 'back' : 'front'} heads (${ratio.toFixed(2)}, must be under ${VIEW_BAR}). Look at it beside the race's other ${q.view} sheets; if it shows the other side, take the sheet and its row out of the kit and keep the drawing in the drafts store (a gait with no sheet plays the jog's poses; another verb needs a right sheet or its code-drawn motion). If it is right (a crouch, a hood), name it in VIEW_SEEN in tools/src/facing-check.ts once it was looked at.`,
      level: 'error' as const,
    }];
  });
}

export function checkFacing(a: Pick<Assembled, 'kits'>): Issue[] {
  return [...facings(a).filter((f) => f.ratio >= 1).map((f): Issue => ({
    file: `${a.kits[f.kitId]!.rel}/${f.file}`,
    where: `art.facing.${f.kitId}:${f.name}`,
    message: `a left sheet must face left, and this head lies nearer to the mirror of the race's standing one (${f.ratio.toFixed(2)}, must be under 1): the person would move backwards. Look at it beside the standing sheet; if it faces right, mirror each cell in place, mirror the clip's points with it (anchor, hand and head to w - 1 - x, root_dx to its negative), and run "pnpm kit:normals".`,
    level: 'error',
  })), ...checkViews(a)];
}
