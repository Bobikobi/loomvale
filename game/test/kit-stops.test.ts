/**
 * Every standing kit piece of the valley (trees, bushes, stones, props) stops the player where it is drawn, by the camp pieces' own rule (camp-feet.test.ts): from the south her feet end
 * just under its lowest row, from the north her soles stay behind it, from the sides she meets the drawn foot and not the crown.
 */
import { join } from 'node:path';
import { type Bundle, isKitFootProp, makeWalkable, newState, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { drawingAt } from '../src/nodedrawing';
import { mirroredAt } from '../src/plantlook';
import { ART_PX, FOOT_RADIUS, FOOT_TALL, type Open, SOLE_DRAWN, Walker, canEnter } from '../src/walking';

const whole: Bundle = loadBundle();
/** How far the top of the drawn feet may stand under the lowest row, art px (camp-feet.test.ts). */
const BAR = 2;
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

  // a closed tile stands right behind these: a deeper foot shut the way between the two
  test.each(['core/arch-stone', 'core/hill-lantern', 'core/hollow-log'])('she still passes between %s and what stands behind it', (id) => {
    const p = pieces.find((q) => q.at.startsWith(`${id} `))!;
    const discs = kitFeetOf(p.b, read)(s);
    const walkable = makeWalkable(whole, true);
    const open: Open = (x, y, from) => canEnter(whole, walkable, new Map(), s, x, y, from, true);
    for (const dir of [1, -1] as const) {
      const body = new Walker();
      [body.x, body.y] = [(p.left + p.right) / 2 - dir * 20, p.bottom - 56 + 0.1];
      for (let i = 0; i < 30; i++) body.frame([dir, 0], 16, 280, open, discs);
      expect(dir * (body.x - (p.left + p.right) / 2)).toBeGreaterThan(20);
    }
  });
});
