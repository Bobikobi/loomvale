/**
 * A figure that passes behind something lying on the ground is covered by it, and one standing past its foot line is not (the owner 12.12). The rule, column by column, is the piece's foot line
 * (painted-heights.ts) against her drawn feet (painted-depth.ts `inFront`); here the scene's own depth step (painted.ts stepLow) answers it for every lying piece of the valley.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';

import { T } from '../src/config';
import { PaintedMount, type PaintedObject } from '../src/painted';
import { isMassPiece } from '../src/painted-cover';
import { footRowAt, heightOf, inFrontOfLine, parseHeights, type PieceHeight } from '../src/painted-heights';
import { parsePieces } from '../src/painted-pieces';
import { parseRests, restOf } from '../src/painted-rests';
import { FEET_TIE } from '../src/prop-depth';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const ART = 4;
/** her body's reach to each side, art px (painted.ts LOW_REACH) */
const REACH = 16;
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const scene = read('public/painted/valley-v1/scene.json') as { width: number; height: number; objects: PaintedObject[] };
const pieces = parsePieces(read('painted/valley-v1.pieces.json'), 'valley-v1')!;
const heights = parseHeights(read('painted/valley-v1.heights.json'), 'valley-v1')!;
const rests = parseRests(read('painted/valley-v1.rests.json'), 'valley-v1')!;
const stands = (read('painted/valley-v1.stand.json') as { pieces: Record<string, unknown> }).pieces;

const lying = scene.objects.filter((o) => ['lying', 'embedded'].includes(restOf(rests, pieces, o.i)) && !isMassPiece(o, scene) && !stands[pieces.pieces[String(o.i)]!] && heightOf(heights, pieces, o.i)!.foot_line.length > 0);

/** The scene's depth step over one piece: the figure's feet on land row `Y`, her middle on column `X`; true when the piece is drawn over her. */
function rig(o: PaintedObject, others: PaintedObject[] = []): (X: number, Y: number) => boolean {
  const spr = { depth: (o.fy + 1) / ART + T };
  const player = { texture: {}, frame: {}, visible: true, depth: 0 };
  let at: [number, number] = [0, 0];
  const self = Object.assign(Object.create(PaintedMount.prototype) as object, {
    hold: new Set<string>(), world: { player }, lowDone: false, lowList: [], lowPieces: 0, y0: 1, origin: [T, T], scene, sprites: [spr, ...others.map((n) => ({ depth: (n.fy + 1) / ART + T }))], spriteObj: [o, ...others], rests, pictureIds: pieces, heights,
    figScale: () => 67 / 52,
    soleOf: () => [T + at[0] / ART, 0],
    sortFoot: () => T + at[1] / ART,
    setPieceDepth: (s: { depth: number }, d: number) => { s.depth = d; },
  }) as unknown as { stepLow(): void };
  return (X, Y) => {
    at = [X, Y];
    player.depth = T + Y / ART + FEET_TIE;
    self.stepLow();
    return spr.depth > player.depth;
  };
}

/** The foot rows of the line under a body whose middle is on land column `X`. */
function under(o: PaintedObject, h: PieceHeight, X: number): number[] {
  const rows: number[] = [];
  for (let x = Math.max(0, X - o.x0 - REACH); x < Math.min(o.w, X - o.x0 + REACH); x++) {
    const f = footRowAt(h, x);
    if (f !== undefined) rows.push(o.y0 + f);
  }
  return rows;
}

describe('the lying pieces of the valley', () => {
  test('cover a figure that stands behind their foot line, and not one that stands past it, wherever her columns are', () => {
    const wrong: string[] = [];
    let asked = 0;
    for (const o of lying) {
      const h = heightOf(heights, pieces, o.i)!;
      const over = rig(o);
      for (let X = o.x0 - REACH + 2; X < o.x0 + o.w + REACH - 2; X += 4) {
        const rows = under(o, h, X);
        if (rows.length === 0) continue;
        const [top, bottom] = [Math.min(...rows), Math.max(...rows)];
        asked += 2;
        // two rows behind every column under her, and on the last one: all of them are past her feet, or none is
        if (!over(X, top - 2)) wrong.push(`${o.i} at ${X},${top - 2}: behind it, and it does not cover her`);
        if (over(X, bottom)) wrong.push(`${o.i} at ${X},${bottom}: past its foot, and it covers her`);
      }
    }
    expect(lying.length).toBeGreaterThan(40);
    expect(asked).toBeGreaterThan(500);
    expect(wrong).toEqual([]);
  });
});

describe('a lying piece with something behind it', () => {
  test('stays over the figure where going under her would put it under that neighbour', () => {
    // piece 335, a log at a slant: she stands just past the line under its higher end, far above the piece's own foot row
    const o = lying.find((n) => n.i === 335)!;
    const h = heightOf(heights, pieces, o.i)!;
    const X = o.x0 + 20;
    const Y = Math.max(...under(o, h, X));
    const depth = (row: number) => (row + 1) / ART + T;
    // a small thing behind the log, inside its box, whose foot is south of her own (a column where the line runs lower)
    const n = { ...o, i: -1, x0: o.x0 + o.w - 8, w: 8, fy: Y + 6 };
    expect(n.fy).toBeLessThan(Math.min(...under(o, h, n.x0 + REACH)));
    expect(rig(o)(X, Y)).toBe(false);
    expect(rig(o, [n])(X, Y)).toBe(true);
    expect(depth(n.fy)).toBeLessThan(depth(o.fy));
  });
});

describe('which side of a foot line a body stands', () => {
  // a line falling from row 10 at column 0 to row 30 at column 20: a log at a slant
  const h: PieceHeight = { foot_line: [[[0, 10], [20, 30]]], height_max: 8 };

  test('most of the columns under her decide, and an even count stays behind', () => {
    expect(inFrontOfLine(h, 0, 9, 18)).toBe(true);
    expect(inFrontOfLine(h, 12, 21, 18)).toBe(false);
    expect(inFrontOfLine(h, 8, 10, 18)).toBe(false);
  });

  test('a body that covers no column of the line is not past it', () => {
    expect(inFrontOfLine(h, 25, 40, 99)).toBe(false);
  });
});
