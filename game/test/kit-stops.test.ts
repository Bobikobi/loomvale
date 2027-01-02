/**
 * Every standing kit piece of the valley (trees, bushes, stones, props) stops the player where it is drawn, by the camp pieces' own rule (camp-feet.test.ts): from the south her feet end
 * just under its lowest row, from the north her soles stay behind it, from the sides she meets the drawn foot and not the crown.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Bundle, fireBurns, isKitFootProp, makeWalkable, newState, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { T } from '../src/config';
import { FIRE_LOOKS } from '../src/fires';
import { type Foot, footOf, kitFeetOf, trunkRef } from '../src/kit-feet';
import { PAINTED_TOP_ROWS, firstRow } from '../src/map-shift';
import { rowRise } from '../src/prop-depth';
import { drawingAt } from '../src/nodedrawing';
import { beforePiece, behindTrunk, footRow } from '../src/contact';
import { blockFeet } from '../src/painted-blocks';
import { mirroredAt } from '../src/plantlook';
import { ART_PX, BODY_BOX, FOOT_DRAWN, FOOT_RADIUS, FOOT_TALL, type Open, SOLE_DRAWN, Walker, canEnter, trunkDiscsOf } from '../src/walking';
import { paintedOakAt } from './helpers/painted-oaks';

const whole: Bundle = loadBundle();
/** How far the top of the drawn feet may stand under the lowest row, art px: 3 at rest, one more than a camp piece's bar (camp-feet.test.ts) so the ways behind stay open, and the half px `meet` stops short. */
const BAR = 3.5;
const feet = new Map<string, Foot | undefined>();

function read(ref: string, lying = false, rise = 0): Foot | undefined {
  const key = JSON.stringify([ref, lying, rise]);
  if (!feet.has(key)) {
    const info = whole.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const frame = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
    feet.set(key, footOf(frame, info.w, info.h, 4 / info.density, lying, rise));
  }
  return feet.get(key);
}

const started = step(whole, newState(whole, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const s = { state: started.state, tick: 0, pos: [0, 0] as [number, number] };
const FIELD: Open = () => true;

/** the props the painted land gives a foot although the map keeps their tile open */
const FOOTED: readonly string[] = JSON.parse(readFileSync(join(CONTENT_DIR, '../game/painted/valley-v1.rests.json'), 'utf8')).feet;
const pieces = [
  ...whole.map.props.filter((p) => isKitFootProp(p) || FOOTED.includes(p.id ?? '')).map((p) => ({ at: `${p.id ?? p.sprite} at ${p.x},${p.y}`, ref: p.sprite, trunk: p.sprite, facing: p.sprite, x: p.x, y: p.y, w: p.w, h: p.h, look: FIRE_LOOKS[p.sprite], b: { ...whole, instances: {}, map: { ...whole.map, props: [p] } } })),
  ...Object.entries(whole.instances).flatMap(([id, i]) => {
    const r = i.kind === 'resource' ? whole.resources[i.source] : undefined;
    if (!r) return [];
    const b = { ...whole, instances: { [id]: i }, map: { ...whole.map, props: [] } };
    // a flat thing (a flower, a tuft) has no foot and stops nobody
    const ref = drawingAt(b, id)!;
    return kitFeetOf(b, read, {}, FOOTED, paintedOakAt(b))(s).length ? [{ at: `${id} at ${i.x},${i.y}`, ref, trunk: trunkRef(r, ref, ref), facing: r.sprite, x: i.x, y: i.y, w: 1, h: 1, look: undefined, b }] : [];
  }),
].map((p) => {
  const foot = read(p.trunk)!;
  const own = read(p.ref)!;
  const flip = !p.look && mirroredAt(p.facing.split('/').pop()!, p.x, p.y - firstRow(whole.map));
  const cx = (p.x + p.w / 2) * ART_PX + (p.look?.dx ?? 0) * (ART_PX / T);
  const edge = (p.y + p.h) * ART_PX + (p.look?.dy ?? 0) * (ART_PX / T);
  const tree = Object.values<(typeof whole)['instances'][string]>(p.b.instances).some((i) => i.kind === 'resource' && whole.resources[i.source]!.solid);
  // the row it sorts by: the drawing's lower edge, a tree to fell by its drawn foot
  return { ...p, cx, flip, bottom: edge - foot.below, lowest: edge - own.below, rise: Math.max(0, foot.below - own.below), row: tree ? edge - rowRise(Object.keys(p.b.instances)[0]!, foot.below) : edge, left: cx + (flip ? -foot.right : foot.left), right: cx + (flip ? -foot.left : foot.right) };
});

/** Hold a direction from a body point until she first meets a circle; where she stands then. The foot is measured without a small plant's mark: with it she leans past and never comes to a stop there (plant-lean.test.ts). */
function meet(feet: ReturnType<ReturnType<typeof kitFeetOf>>, x: number, y: number, dir: readonly [number, number]): Walker {
  const discs = feet.map((d) => ({ ...d, lean: undefined }));
  const body = new Walker();
  [body.x, body.y] = [x, y];
  // short frames: a held key slides on round the piece within the frame that meets it
  for (let i = 0; i < 900; i++) {
    body.frame(dir, 2, 280, FIELD, discs);
    if (discs.some((d) => Math.hypot(d.x - body.x, d.y - body.y) < d.r + FOOT_RADIUS + 0.5)) return body;
  }
  throw new Error('met nothing');
}

const painted = (f: string) => JSON.parse(readFileSync(join(CONTENT_DIR, '../game/painted', f), 'utf8'));
/** The painted land's own trunks and blocks, as far as the repository holds them. */
const trunks = trunkDiscsOf([...(painted('valley-v1.woods.json').trees as { x: number; y: number; r: number }[]).map((t) => [t.x, t.y - 1, t.r] as [number, number, number]), ...blockFeet(painted('valley-v1.blocks.json'))], 1, 1 + PAINTED_TOP_ROWS);
/** Shut by a wall, the water, a drop or the next piece; all of them were so when a piece still stopped her 26 art px too far down. */
const SHUT_BEHIND = [
  'core/founder at 19,11',
  // the ruin's round of stones stands against both posts
  'core/arch-bowl-west at 21,16',
  'core/arch-bowl-east at 22,16',
  'core/base-kit:props/dead_tree at 1,26',
  'core/base-kit:props/rubble at 3,27',
  'ceosisrael/glade-figs#0 at 1,16',
  'core/berry-bushes#0 at 10,13',
  'core/berry-bushes#3 at 11,16',
  // the lake's drawn edge is under its feet since 24.12
  'core/forest-mushrooms#5 at 10,27',
  'core/moon-reeds#0 at 10,29',
  'core/oak-trees#3 at 1,18',
  'core/oak-trees#11 at 11,24',
  'core/river-fish#0 at 8,7',
  'core/river-fish#1 at 10,6',
  'core/river-fish#2 at 9,9',
  'core/river-stones#0 at 7,8',
];

/** Whether her body gets from the left of the drawn foot to its right with her soles never further south than a little before it. */
function passes(p: (typeof pieces)[number], all: readonly { x: number; y: number; r: number }[], tile: (x: number, y: number) => boolean): boolean {
  const Q = 0.25;
  const [x0, y0] = [p.left - 10, p.bottom - 104];
  const [w, h] = [Math.ceil((p.right - p.left + 20) / Q), Math.floor((p.bottom - 36 - y0) / Q)];
  const near = all.filter((d) => d.x > x0 - 60 && d.x < p.right + 70 && Math.abs(d.y - p.bottom + 60) < 120);
  const known = new Map<string, boolean>();
  const may = (x: number, y: number) => {
    const [i, j] = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
    const key = `${i},${j}`;
    if (!known.has(key)) known.set(key, tile(i, j));
    return known.get(key)!;
  };
  const free = (k: number) => {
    const [x, y] = [x0 + (k % w) * Q + 0.1, y0 + Math.floor(k / w) * Q + 0.1];
    return [-13.9, 13.8].every((a) => may(x + a, y - 7.9) && may(x + a, y + 7.8)) && !near.some((d) => (d.x - x) ** 2 + (d.y - y) ** 2 < (d.r + FOOT_RADIUS - 0.05) ** 2);
  };
  const seen = new Uint8Array(w * h);
  const todo: number[] = [];
  const reach = (k: number) => {
    if (k < 0 || k >= w * h || seen[k]) return;
    seen[k] = 1;
    if (free(k)) todo.push(k);
  };
  for (let j = 0; j < h; j++) reach(j * w);
  while (todo.length) {
    const k = todo.pop()!;
    if (k % w === w - 1) return true;
    reach(k - w);
    reach(k + w);
    reach(k + 1);
    if (k % w) reach(k - 1);
  }
  return false;
}

describe('a kit piece stops her at its drawn foot', () => {
  test.each(pieces)('$at', ({ b, bottom, left, right }) => {
    const discs = kitFeetOf(b, read, {}, FOOTED, paintedOakAt(b))(s);
    const mid = (left + right) / 2;
    for (const off of [-3, 0, 3]) {
      const south = meet(discs, mid + off, bottom + 90, [0, -1]).y + SOLE_DRAWN - FOOT_TALL - bottom;
      expect(south).toBeGreaterThanOrEqual(0 - 1e-6);
      expect(south).toBeLessThanOrEqual(BAR);
      const north = meet(discs, mid + off, bottom - 150, [0, 1]).y + SOLE_DRAWN - bottom;
      expect(north).toBeLessThan(0);
    }
    // the circles lie on the drawn foot from side to side, so from the sides her round foot meets that and nothing wider
    expect(Math.min(...discs.map((d) => d.x - d.r))).toBeCloseTo(left, 6);
    expect(Math.max(...discs.map((d) => d.x + d.r))).toBeCloseTo(right, 6);
    const row = discs[0]!.y;
    expect(Math.abs(left - meet(discs, left - 80, row, [1, 0]).x - FOOT_RADIUS)).toBeLessThan(1);
    expect(Math.abs(meet(discs, right + 80, row, [-1, 0]).x - right - FOOT_RADIUS)).toBeLessThan(1);
  });

  /** The order she is drawn in, as world.ts `sortPlayer` counts it (art px): at her stop from the south she is before the piece, whatever stands beside her. */
  test('at her stop from the south she is drawn before the piece', () => {
    const all = kitFeetOf(whole, read, {}, FOOTED, paintedOakAt(whole))(s, trunks);
    const under = pieces.flatMap((p) => [-3, 0, 3].flatMap((off) => {
      const { x, y } = meet(kitFeetOf(p.b, read, {}, FOOTED)(s), (p.left + p.right) / 2 + off, p.bottom + 90, [0, -1]);
      const cap = Math.max(y + FOOT_DRAWN, behindTrunk(x, y, all, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN) + FOOT_DRAWN - 4, beforePiece(x, y, all, BODY_BOX.w / 2, FOOT_DRAWN, SOLE_DRAWN));
      return Math.min(y + SOLE_DRAWN, cap) + 1 > p.row ? [] : [p.at];
    }));
    expect(under).toEqual([]);
  });

  /** Behind a piece her toes do not show through its ragged lower edge: from her stop there she is drawn down to the last row that covers her, and whole before it. */
  test('a foot walking out from behind a piece comes to be seen a row or two at a time, never in one jump', () => {
    const sill = { bottom: 100, left: 0, right: 60, gaps: Array.from({ length: 60 }, () => 12) };
    const rows = Array.from({ length: 30 }, (_, i) => footRow(45 + i, 80, 90, [{ y: 95, front: 100, sill }], SOLE_DRAWN) ?? 100);
    expect(rows[0]).toBe(88);
    expect(rows.at(-1)).toBe(100);
    for (let i = 1; i < 27; i++) expect(rows[i]! - rows[i - 1]!).toSatisfy((d: number) => d >= 0 && d <= 2);
    // whole from the moment one foot is seen beside it: the piece's edge 5 px from her middle
    expect(rows.slice(10).every((r) => r === 100)).toBe(true);
  });

  test('behind a piece nothing of her feet shows under its drawn edge', () => {
    for (const p of pieces) {
      const discs = kitFeetOf(p.b, read, {}, FOOTED)(s);
      // the row the piece sorts by: its drawing's lower edge, for a tree to fell its drawn foot
      const front = p.row;
      const { hem } = read(p.ref, false, p.rise)!;
      const { cx, flip } = p;
      const [left, right] = flip ? [cx - hem.right, cx - hem.left] : [cx + hem.left, cx + hem.right];
      const gaps = flip ? [...hem.gaps].reverse() : hem.gaps;
      const mid = (p.left + p.right) / 2;
      const at = (x: number, y: number, depth: number) => footRow(x, y, depth, discs, SOLE_DRAWN);
      const { y } = meet(discs, mid, p.bottom - 150, [0, 1]);
      // wherever both feet are behind the drawn edge, the cut is over every column of ground they would show through
      for (let x = left + 12; x <= right - 12; x++) {
        const highest = Math.max(...gaps.slice(Math.max(0, Math.floor(x - 12 - left)), Math.ceil(x + 12 - left)));
        expect([p.at, x, at(x, y, front - 4)]).toEqual([p.at, x, highest > 0 ? p.lowest - highest : undefined]);
      }
      // once one foot is seen beside it on either side, no toe is cut off
      expect([p.at, at(right - 5, y, front - 4), at(left + 5, y, front - 4)]).toEqual([p.at, undefined, undefined]);
      // clear of it, and before it, she is whole
      expect(at(left - 13, y, front - 4)).toBeUndefined();
      expect(at(mid, meet(discs, mid, p.bottom + 90, [0, -1]).y, front + 1)).toBeUndefined();
    }
  });

  /**
   * The way behind a piece, on the valley as it is: her body goes from one side of the drawn foot to the other without passing before it. The ways that a wall, the water or the next
   * piece shuts by itself are named; a piece that joins them has shut a path.
   */
  test('she still passes behind every piece but the ones that stand against something', () => {
    const walkable = makeWalkable(whole, true);
    const nodeAt = new Map(Object.entries(whole.instances).filter(([, i]) => i.kind === 'resource').map(([id, i]) => [`${i.x},${i.y}`, id] as [string, string]));
    const all = kitFeetOf(whole, read, {}, FOOTED, paintedOakAt(whole))(s, trunks);
    const shut = pieces.filter((p) => !passes(p, all, (x, y) => canEnter(whole, walkable, nodeAt, s, x, y, [p.x, p.y + p.h - 1], true))).map((p) => p.at);
    expect(shut).toEqual(SHUT_BEHIND);
  });
});

const BOWL = 'core/town-fire';
const APPROACHES = [
  { side: 'south', from: [17, 10], way: [0, -1], beside: [17, 9] },
  { side: 'north', from: [17, 6], way: [0, 1], beside: [17, 7] },
  { side: 'west', from: [15, 8], way: [1, 0], beside: [16, 8] },
  { side: 'east', from: [20, 8], way: [-1, 0], beside: [18, 8] },
] as const;

test.each(APPROACHES)('the town bowl stops her at its foot from the $side and she can feed it there', ({ side, from, way, beside }) => {
  const bowl = pieces.find((p) => p.b.map.props[0]?.id === BOWL)!;
  const bowlFeet = kitFeetOf(bowl.b, read, {}, FOOTED)(s);
  const discs = kitFeetOf(whole, read, {}, FOOTED, paintedOakAt(whole))(s, trunks);
  const walkable = makeWalkable(whole, true);
  const ground = bodyGroundOf(whole, walkable);
  const nodeAt = new Map<string, string>();
  const land: Open = (x, y, at) => canEnter(whole, walkable, nodeAt, s, x, y, at, true);
  const open: Open = (x, y, at) => ground.open(land, x, y, at);
  const body = new Walker();
  body.place(from);
  if (way[0] === 0) body.x = (bowl.left + bowl.right) / 2;
  // Enter the square along the north edge of row 8, level with the low foot.
  else body.y = from[1] * ART_PX + 0.125;
  let told: [number, number] = [...from];
  let metBowl = false;
  for (let i = 0; i < 900; i++) {
    const at = body.tile();
    const entered = body.frame(way, 2, 280, open, discs);
    const tiles = [at, ...entered].some(([x, y]) => ground.beside(x, y)) ? ground.told(body.x, body.y, told) : entered;
    const [tx, ty] = tiles.at(-1) ?? told;
    told = [tx, ty];
    metBowl = bowlFeet.some((d) => Math.hypot(d.x - body.x, d.y - body.y) < d.r + FOOT_RADIUS + 0.5);
    if (!body.moving || metBowl) break;
  }
  const stop = `body at ${body.x.toFixed(2)},${body.y.toFixed(2)}, told on ${told}`;
  const sole = body.y + SOLE_DRAWN;
  if (side === 'south') {
    const gap = sole - FOOT_TALL - bowl.bottom;
    expect(gap, stop).toBeGreaterThanOrEqual(0);
    expect(gap, stop).toBeLessThanOrEqual(BAR);
  } else if (side === 'north') {
    expect(sole - bowl.bottom, stop).toBeLessThan(0);
  } else {
    const gap = side === 'west' ? bowl.left - body.x : body.x - bowl.right;
    expect(Math.abs(gap - FOOT_RADIUS), stop).toBeLessThan(1);
  }
  expect(metBowl, stop).toBe(true);
  expect(new Set(bowlFeet.map((d) => d.front))).toEqual(new Set([bowl.row]));
  expect(new Set(bowlFeet.map((d) => d.sill?.bottom))).toEqual(new Set([bowl.bottom]));
  expect(told, stop).toEqual(beside);
  const state = structuredClone(s.state);
  state.player.bag['core/log'] = 1;
  delete state.player.fires[BOWL];
  const lit = step(whole, state, { t: 'feed', fire: BOWL, item: 'core/log', at: told }, s.tick);
  if (!lit.ok) throw new Error(lit.error);
  expect(fireBurns(lit.state, BOWL, s.tick)).toBe(true);
});
