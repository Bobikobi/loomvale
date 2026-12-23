/**
 * Every standing kit piece of the valley (trees, bushes, stones, props) stops the player where it is drawn, by the camp pieces' own rule (camp-feet.test.ts): from the south her feet end
 * just under its lowest row, from the north her soles stay behind it, from the sides she meets the drawn foot and not the crown.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Bundle, isKitFootProp, makeWalkable, newState, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { drawingAt } from '../src/nodedrawing';
import { beforePiece, behindTrunk, footRow } from '../src/contact';
import { blockFeet } from '../src/painted-blocks';
import { mirroredAt } from '../src/plantlook';
import { ART_PX, BODY_BOX, FOOT_DRAWN, FOOT_RADIUS, FOOT_TALL, type Open, SOLE_DRAWN, Walker, canEnter, trunkDiscsOf } from '../src/walking';

const whole: Bundle = loadBundle();
/** How far the top of the drawn feet may stand under the lowest row, art px: 3 at rest, one more than a camp piece's bar (camp-feet.test.ts) so the ways behind stay open, and the half px `meet` stops short. */
const BAR = 3.5;
const feet = new Map<string, Foot | undefined>();

function read(ref: string): Foot | undefined {
  if (!feet.has(ref)) {
    const info = whole.sprites[ref]!;
    const [, creator, , ...file] = info.url.split('/');
    const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
    const frame = new Uint8Array(info.w * info.h * 4);
    for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
    feet.set(ref, footOf(frame, info.w, info.h, 4 / info.density));
  }
  return feet.get(ref);
}

const started = step(whole, newState(whole, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const s = { state: started.state, tick: 0, pos: [0, 0] as [number, number] };
const FIELD: Open = () => true;

const pieces = [
  ...whole.map.props.filter(isKitFootProp).map((p) => ({ at: `${p.id ?? p.sprite} at ${p.x},${p.y}`, ref: p.sprite, facing: p.sprite, x: p.x, y: p.y, w: p.w, h: p.h, b: { ...whole, instances: {}, map: { ...whole.map, props: [p] } } })),
  ...Object.entries(whole.instances).flatMap(([id, i]) => {
    const r = i.kind === 'resource' ? whole.resources[i.source] : undefined;
    if (!r) return [];
    const b = { ...whole, instances: { [id]: i }, map: { ...whole.map, props: [] } };
    // a flat thing (a flower, a tuft) has no foot and stops nobody
    return kitFeetOf(b, read)(s).length ? [{ at: `${id} at ${i.x},${i.y}`, ref: drawingAt(whole, id)!, facing: r.sprite, x: i.x, y: i.y, w: 1, h: 1, b }] : [];
  }),
].map((p) => {
  const foot = read(p.ref)!;
  const flip = mirroredAt(p.facing.split('/').pop()!, p.x, p.y);
  const cx = (p.x + p.w / 2) * ART_PX;
  return { ...p, bottom: (p.y + p.h) * ART_PX - foot.below, left: cx + (flip ? -foot.right : foot.left), right: cx + (flip ? -foot.left : foot.right) };
});

/** Hold a direction from a body point until she first meets a circle; where she stands then. */
function meet(discs: ReturnType<ReturnType<typeof kitFeetOf>>, x: number, y: number, dir: readonly [number, number]): Walker {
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
const trunks = trunkDiscsOf([...(painted('valley-v1.woods.json').trees as { x: number; y: number; r: number }[]).map((t) => [t.x, t.y - 1, t.r] as [number, number, number]), ...blockFeet(painted('valley-v1.blocks.json'))], 1, 1);
/** Shut by a wall, the water, a drop or the next piece; all of them were so when a piece still stopped her 26 art px too far down. */
const SHUT_BEHIND = [
  'core/founder at 19,6',
  'core/base-kit:props/dead_tree at 1,21',
  'core/base-kit:props/rubble at 3,22',
  'ceosisrael/glade-figs#0 at 1,11',
  'core/bell-bushes#0 at 27,9',
  'core/berry-bushes#0 at 10,8',
  'core/berry-bushes#3 at 11,11',
  'core/moon-reeds#0 at 10,24',
  'core/oak-trees#3 at 1,13',
  'core/oak-trees#5 at 14,10',
  'core/oak-trees#11 at 11,19',
  'core/river-fish#0 at 8,2',
  'core/river-fish#1 at 10,1',
  'core/river-fish#2 at 9,4',
  'core/river-stones#0 at 7,3',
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
    const discs = kitFeetOf(b, read)(s);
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
    const all = kitFeetOf(whole, read)(s, trunks);
    const under = pieces.flatMap((p) => [-3, 0, 3].flatMap((off) => {
      const { x, y } = meet(kitFeetOf(p.b, read)(s), (p.left + p.right) / 2 + off, p.bottom + 90, [0, -1]);
      const cap = Math.max(y + FOOT_DRAWN, behindTrunk(x, y, all, BODY_BOX.w / 2, FOOT_DRAWN) + FOOT_DRAWN - 4, beforePiece(x, y, all, BODY_BOX.w / 2, FOOT_DRAWN));
      return Math.min(y + SOLE_DRAWN, cap) + 1 > (p.y + p.h) * ART_PX ? [] : [p.at];
    }));
    expect(under).toEqual([]);
  });

  /** Behind a piece her toes do not show through its ragged lower edge: from her stop there she is drawn down to the last row that covers her, and whole before it. */
  test('behind a piece nothing of her feet shows under its drawn edge', () => {
    for (const p of pieces) {
      const discs = kitFeetOf(p.b, read)(s);
      const front = (p.y + p.h) * ART_PX;
      const { gaps } = read(p.ref)!;
      const mid = (p.left + p.right) / 2;
      const at = (x: number, y: number, depth: number) => footRow(x, y, depth, discs, SOLE_DRAWN);
      const back = meet(discs, mid, p.bottom - 150, [0, 1]);
      const highest = Math.max(...(mirroredAt(p.facing.split('/').pop()!, p.x, p.y) ? [...gaps].reverse() : gaps).slice(Math.max(0, Math.floor(mid - 12 - p.left)), Math.ceil(mid + 12 - p.left)));
      const wide = p.right - p.left >= 18;
      expect([p.at, at(mid, back.y, front - 4)]).toEqual([p.at, highest > 0 ? p.bottom - (wide ? highest : Math.min(highest, 4)) : undefined]);
      // a foot seen beside the piece keeps all but 4 rows, and before the piece, or clear of it, she is whole
      expect(at(p.left - 5, back.y, front - 4) ?? p.bottom).toBeGreaterThanOrEqual(p.bottom - 4);
      expect(at(mid, meet(discs, mid, p.bottom + 90, [0, -1]).y, front + 1)).toBeUndefined();
      expect(at(p.left - 13, back.y, front - 4)).toBeUndefined();
    }
  });

  /**
   * The way behind a piece, on the valley as it is: her body goes from one side of the drawn foot to the other without passing before it. The ways that a wall, the water or the next
   * piece shuts by itself are named; a piece that joins them has shut a path.
   */
  test('she still passes behind every piece but the ones that stand against something', () => {
    const walkable = makeWalkable(whole, true);
    const nodeAt = new Map(Object.entries(whole.instances).filter(([, i]) => i.kind === 'resource').map(([id, i]) => [`${i.x},${i.y}`, id] as [string, string]));
    const all = kitFeetOf(whole, read)(s, trunks);
    const shut = pieces.filter((p) => !passes(p, all, (x, y) => canEnter(whole, walkable, nodeAt, s, x, y, [p.x, p.y + p.h - 1], true))).map((p) => p.at);
    expect(shut).toEqual(SHUT_BEHIND);
  });
});
