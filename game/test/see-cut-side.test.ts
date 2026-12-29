/**
 * The pieces cut from the painting along a square side (see-cut-side.ts): the list against the land's own pixels, and the see-through window while the figure walks past each of them.
 * Bad cases: scene 944,1480, a bush's straight left side from the face to the thigh, and 1196,1376, a stump's plants across the legs: less than half of the body is covered, so the rule of see-hidden.ts alone leaves them whole. A piece's line may lie inside its box: its picture was cut again wider, its straight side stayed.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readLayer } from '../../tools/src/painted-plate';
import { readPng } from '../../tools/src/pngcache';
import { BODY_ART_PX } from '../src/contact';
import type { Pieces } from '../src/painted-pieces';
import { silhouettePoints } from '../src/painted-silhouette';
import type { StreamUnitMeta } from '../src/painted-stream';
import { boxReaches, pointBox } from '../src/see-box';
import { CUT_SIDES, cutSideCrosses, cutSidesOf, cutWindow, drawnBody } from '../src/see-cut-side';
import { HiddenBody } from '../src/see-hidden';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const LAND = join(GAME, 'public', 'painted', 'valley-v1');
const read = <T>(...p: string[]): T => JSON.parse(readFileSync(join(...p), 'utf8')) as T;

interface Piece { x0: number; y0: number; w: number; h: number; fy: number }
const scene = read<{ objects: Piece[]; tiles: { units: StreamUnitMeta[]; pieces: [number, number, number][] } }>(LAND, 'scene.json');
const pieces = read<Pieces>(GAME, 'painted', 'valley-v1.pieces.json');
const sides = cutSidesOf(pieces);

/** the first frame of the human's sheet at the size a painted land draws it, sampled as the window samples it (painted.ts figScale) */
const sheet = readPng(join(CONTENT_DIR, 'kit/core/chars/human_down.png'));
const POINTS = silhouettePoints(sheet.data, sheet.width, { x: 0, y: 0, w: 128, h: 128 }, 3, BODY_ART_PX);
/** the easing of the window: this long from shut to open (painted.ts SEE_LOCAL.perMs), and a frame */
const EASE = 150, FRAME = 1000 / 60;
/** as many covered points as open a window at all (painted.ts SEE_THROUGH) */
const COVER = 2;

let solid: (i: number, px: number, py: number) => boolean;
beforeAll(async () => {
  const sheets = await Promise.all(scene.tiles.units.map((u) => readLayer(async (file) => readFileSync(join(LAND, file)), u.layers.find((l) => l.name === 'objects')!, true)));
  solid = (i, px, py) => {
    const o = scene.objects[i]!;
    const [u, sx, sy] = scene.tiles.pieces[i]!;
    const s = sheets[u];
    const [x, y] = [Math.floor(px) - o.x0, Math.floor(py) - o.y0];
    return !!s && x >= 0 && y >= 0 && x < o.w && y < o.h && s.data[((sy + y) * s.width + sx + x) * 4 + 3]! >= 128;
  };
}, 120_000);

/** One frame of the window in piece `i`, the figure's soles at scene (x, y): what covers the body, and the rule of stepSeeThrough. */
function wants(i: number, x: number, y: number, body: HiddenBody, open: boolean, listed = true): boolean {
  const pts = POINTS.map(([dx, up]): [number, number] => [x + dx, y - up]);
  let n = 0;
  scene.objects.forEach((o, j) => {
    if (o.fy <= y || o.x0 > x + 40 || o.x0 + o.w < x - 40 || o.y0 > y || o.y0 + o.h < y - 60) return;
    pts.forEach(([px, py], k) => {
      if (!solid(j, px, py)) return;
      body.mark(k);
      if (j === i) n++;
    });
  });
  const o = scene.objects[i]!;
  const cut = listed ? sides.get(i) : undefined;
  const drawn = drawnBody(x, y, 1, 1);
  const touches = boxReaches(pointBox(pts), o.x0, o.y0, o.w, o.h, 1) || (!!cut && boxReaches(drawn, o.x0, o.y0, o.w, o.h, 1));
  const want = o.fy > y && touches && ((n >= COVER && body.now) || (!!cut && cutWindow(cut, open, drawn, o.x0, o.y0, o.w, 1)));
  body.settle(pts.map(([, py], k) => [POINTS[k]![0], y - py]));
  return want;
}
/** A walk along one row past piece `i`: how often its window opens, and how often it turns back before it is shut. */
function walk(i: number, y: number, step: number, listed = true): { opens: number; turns: number } {
  const o = scene.objects[i]!;
  const body = new HiddenBody();
  let k = 0, was = false, opens = 0, turns = 0;
  const [from, to] = step > 0 ? [o.x0 - 40, o.x0 + o.w + 40] : [o.x0 + o.w + 40, o.x0 - 40];
  for (let x = from; step > 0 ? x <= to : x >= to; x += step) {
    const want = wants(i, x, y, body, k > 0, listed);
    if (want && !was) { if (k > 0) turns++; else opens++; }
    k = want ? Math.min(1, k + FRAME / EASE) : Math.max(0, k - FRAME / EASE);
    was = want;
  }
  return { opens, turns };
}
const at = (x: number, y: number, listed = true): string[] => [...sides.keys()].filter((i) => {
  const body = new HiddenBody();
  wants(i, x, y, body, false, listed);
  return wants(i, x, y, body, false, listed);
}).map((i) => pieces.pieces[String(i)]!);

describe('a piece cut along a square side', () => {
  test('every line on the list is in the land, solid from its first row to its last on the edge of the piece', () => {
    expect([...sides.keys()].map((i) => pieces.pieces[String(i)]).sort()).toEqual(Object.keys(CUT_SIDES).sort());
    for (const [i, list] of sides) for (const [side, top, bottom, inset = 0] of list) {
      const o = scene.objects[i]!;
      const x = side === 'left' ? o.x0 + inset : o.x0 + o.w - 1 - inset;
      for (let r = top; r <= bottom; r++) expect(solid(i, x, o.y0 + r), `${pieces.pieces[String(i)]} ${side} row ${r}: cut again? take its line off the list`).toBe(true);
    }
  });

  test('944,1480: the bush opens', () => {
    expect(at(944, 1480)).toEqual(['6800b6377f8e']);
  });

  test('1196,1376: the stump opens; without the list it stays whole; from the row she sorts by the line is missed', () => {
    expect(at(1196, 1376)).toEqual(['ae0c9a7838a0']);
    expect(at(1196, 1376, false)).toEqual([]);
    // the bad case: eight px up, as the oak's trunk beside the stump lifts her row, fewer than 12 rows of the line are left on her
    const [i, line] = [...sides].find(([k]) => pieces.pieces[String(k)] === 'ae0c9a7838a0')!;
    const o = scene.objects[i]!;
    expect(cutSideCrosses(line, drawnBody(1196, 1376, 1, 1), o.x0, o.y0, o.w, 1)).toBe(true);
    expect(cutSideCrosses(line, drawnBody(1196, 1368, 1, 1), o.x0, o.y0, o.w, 1)).toBe(false);
  });

  test('tile 6,12, where a small crown covers the legs (DECISIONS 2026-12-22): no piece of the list is near, so it stays as that rule leaves it', () => {
    for (let x = 5 * 64; x <= 6 * 64; x += 4) for (let y = 11 * 64; y <= 12 * 64; y += 4) expect(at(x, y), `${x},${y}`).toEqual([]);
  });

  test('no window without the line on the body: beside it, below it and for a land without a pieces file', () => {
    const box = drawnBody(100, 100, 1, 1);
    const line = [['left', 0, 40]] as const;
    expect(cutSideCrosses(line, box, 100, 55, 30, 1)).toBe(true);
    expect(cutSideCrosses(line, box, 130, 55, 30, 1)).toBe(false);
    expect(cutSideCrosses(line, box, 100, 92, 30, 1)).toBe(false);
    // a line nine px inside the box counts where it is drawn, on either side
    expect(cutSideCrosses([['left', 0, 40, 9]], box, 91, 55, 30, 1)).toBe(true);
    expect(cutSideCrosses([['left', 0, 40, 9]], box, 102, 55, 30, 1)).toBe(false);
    expect(cutSideCrosses([['right', 0, 40, 9]], box, 79, 55, 30, 1)).toBe(true);
    expect(cutSideCrosses([['right', 0, 40]], box, 82, 55, 30, 1)).toBe(false);
    expect(cutSidesOf(undefined).size).toBe(0);
  });

  test('walking past, both ways, slowly, at a walk and at a run, the window opens once and shuts once', () => {
    const bad: string[] = [];
    let walks = 0, more = 0;
    for (const [i] of sides) {
      const o = scene.objects[i]!;
      for (let y = o.y0 + 8; y < o.fy; y += 2) for (const step of [0.5, 1.5, 3]) for (const way of [1, -1]) {
        walks++;
        const [now, before] = [walk(i, y, step * way), walk(i, y, step * way, false)];
        if (now.opens > before.opens) more++;
        if (now.opens + now.turns > Math.max(1, before.opens + before.turns)) bad.push(`${pieces.pieces[String(i)]} row ${y} step ${step * way}: opens ${now.opens}, turns ${now.turns} (before ${before.opens}, ${before.turns})`);
      }
    }
    console.log(`see-cut-side: ${walks} walks, a window more than before in ${more}, more than one opening in ${bad.length}\n${bad.slice(0, 40).join('\n')}`);
    expect(bad).toEqual([]);
  }, 300_000);
});
