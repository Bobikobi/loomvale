/**
 * What a player's own picture of the painted valley holds: 10 x 5.6 tiles at 1920 x 1080 (192 screen px a tile), she in the
 * middle, held inside the land. For the counts that ask whether something an animal does is ever seen (public #2009).
 */
import { readFileSync } from 'node:fs';

import { type Bundle, type State, newState, resourceKind, resourceOf, step, walkableFor } from '@game/kernel';

import { shutTiles } from '../../../game/src/painted-wild';
import { type CrownsFile, pieceCover } from '../../src/node-crowns';
import { openPaintedScene } from '../../src/painted-store';

export type Tile = [number, number];
/** Half the picture, in tiles. */
export const HALF = { w: 5, h: 2.8125 } as const;
const CELL = 64;

/** A draw of 0..1, the same for the same seed. */
export function draws(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Valley {
  b: Bundle;
  scene: { width: number; height: number; cell: number; objects: { i: number; kind: string; x0: number; y0: number; w: number; h: number; fy: number }[] };
  shut: number[];
  start: State;
  /** a tile she can stand on */
  open: (x: number, y: number) => boolean;
  /** the trees an axe brings down */
  trees: { id: string; at: Tile }[];
  /** the middle of her picture when she stands on a tile */
  middle: (at: readonly [number, number]) => Tile;
  /** the share of a body (its feet's middle and size in px of the land) that something drawn before it covers */
  hidden: (x: number, y: number, w: number, h: number) => number;
}

export async function valley(b: Bundle): Promise<Valley> {
  const scene = JSON.parse(Buffer.from(await openPaintedScene('valley-v1')('scene.json')).toString('utf8'));
  const { width: W, height: H } = b.map;
  const shut = shutTiles(scene, 1, 1, W, H);
  const closed = new Set(shut);
  const begun = step(b, newState(b, 6), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!begun.ok) throw new Error(begun.error);
  const start = begun.state;
  const walk = walkableFor(b);
  const open = (x: number, y: number): boolean => x > 0 && y > 0 && x < W - 1 && y < H - 1 && walk(x, y, start.player) && !closed.has(y * W + x);
  const trees: Valley['trees'] = [];
  for (const [id, i] of Object.entries(b.instances) as [string, { kind: string; x: number; y: number }][]) {
    if (i.kind === 'resource' && resourceKind(resourceOf(b, id)!) === 'fell') trees.push({ id, at: [i.x, i.y] });
  }
  const file = JSON.parse(readFileSync(new URL('../../../game/painted/valley-v1.crowns.json', import.meta.url), 'utf8')) as CrownsFile;
  const covers = file.pieces.map(pieceCover);
  const [wide, high] = [scene.width / CELL, scene.height / CELL];
  const held = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  return {
    b, scene, shut, start, open, trees,
    middle: (at) => [held(at[0] + 0.5, 1 + HALF.w, 1 + wide - HALF.w), held(at[1] + 1, 1 + HALF.h, 1 + high - HALF.h)],
    hidden: (x, y, w, h) => {
      let n = 0;
      for (let i = 0; i < 25; i++) {
        const px = x + ((i % 5) / 4 - 0.5) * w;
        const py = y - 2 - (Math.floor(i / 5) / 4) * (h - 2);
        const byPiece = covers.some((c) => {
          const [cx, cy] = [Math.floor(px - CELL - c.x), Math.floor(py - CELL - c.y)];
          return c.foot + CELL > y + 2 && cx >= 0 && cy >= 0 && cx < c.w && cy < c.h && c.opaque(cx, cy);
        });
        // a tree of the kit: its crown as an ellipse over its foot, as the oak is drawn (104 px high; 100 px wide and 76 high over 28 px of trunk, read off a still)
        if (byPiece || trees.some(({ at: [tx, ty] }) => { const foot = (ty + 1) * CELL - 24; return foot > y && ((px - (tx + 0.5) * CELL) / 50) ** 2 + ((py - (foot - 66)) / 38) ** 2 < 1; })) n++;
      }
      return n / 25;
    },
  };
}

/** Whether a body whose feet are on a tile is in the picture round `mid`: its feet, and `up` tiles over them. */
export function inPicture(mid: readonly [number, number], at: readonly [number, number], up = 0.3): boolean {
  return Math.abs(at[0] + 0.5 - mid[0]) <= HALF.w && at[1] + 1 - mid[1] <= HALF.h && at[1] + 1 - up - mid[1] >= -HALF.h;
}

/** A body's size in px of the land, by its kind, for `hidden`. */
export const BODY: Record<string, readonly [number, number]> = { 'core/roe': [40, 56], 'core/hare': [18, 20], 'core/sparrow': [14, 14], 'core/crow': [18, 18] };

export function hiddenAt(v: Valley, kind: string, at: readonly [number, number]): number {
  const [w, h] = BODY[kind] ?? [16, 20];
  return v.hidden((at[0] + 0.5) * CELL, (at[1] + 1) * CELL, w, h);
}

/** Her walk between two tiles, one tile a step, the first left out; undefined when there is none. */
export function wayOf(open: Valley['open'], from: readonly [number, number], to: readonly [number, number]): Tile[] | undefined {
  const key = (x: number, y: number): number => y * 1000 + x;
  const back = new Map<number, number>([[key(from[0], from[1]), -1]]);
  let edge: Tile[] = [[from[0], from[1]]];
  const goal = key(to[0], to[1]);
  while (edge.length && !back.has(goal)) {
    const next: Tile[] = [];
    for (const [x, y] of edge) {
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) {
        const k = key(x + dx, y + dy);
        if (back.has(k) || !open(x + dx, y + dy)) continue;
        back.set(k, key(x, y));
        next.push([x + dx, y + dy]);
      }
    }
    edge = next;
  }
  if (!back.has(goal)) return undefined;
  const out: Tile[] = [];
  for (let k = goal; back.get(k) !== -1; k = back.get(k)!) out.push([k % 1000, Math.floor(k / 1000)]);
  return out.reverse();
}
