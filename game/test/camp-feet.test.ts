/**
 * The camp's built pieces stop the player at what is drawn (fix desk #40): from the south her feet end just under the piece's lowest row, from the north her soles stay behind
 * its furthest one. Until 23.12 a built piece shut its whole tile, and she stopped on the grass about half a tile below the fire's stones.
 */
import { join } from 'node:path';
import { type Bundle, campTile, makeWalkable, newState, step } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import type { ClipSprite } from '../src/clips';
import { bottomRow, feetBelowAnchor } from '../src/contact';
import { restSheet } from '../src/figure-base';
import { type Foot, footOf, type Ground, type Hearth, kitFeetOf } from '../src/kit-feet';
import { ART_PX, type Disc, FOOT_DRAWN, FOOT_RADIUS, FOOT_TALL, type Open, SOLE_DRAWN, Walker, canEnter } from '../src/walking';

const whole = loadBundle();
/** The look seat's bar: how far the drawn feet may stand from the lowest row, art px. */
const BAR = 2;
/** Where the valley's painted ring takes the kit's fire (valley-v1.rests.json `foot`, its scene laid a tile in from the map's corner). */
const VALLEY: Hearth = { foot: [876 + ART_PX, 893 + ART_PX] };
const STONES: Ground = { left: 915, right: 967, top: 917, bottom: 957 };

function read(ref: string, lying = false): Foot | undefined {
  const info = whole.sprites[ref]!;
  const png = readPng(join(CONTENT_DIR, 'kit/core', `${ref.split(':')[1]}.png`));
  const frame = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) frame.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
  return footOf(frame, info.w, info.h, 4 / info.density, lying);
}

const started = step(whole, newState(whole, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const player = started.state;

/** The camp on open grass, with these pieces built. */
function camp(built: string[], hearth?: Hearth) {
  const b: Bundle = { ...whole, npcs: {}, restores: {}, instances: {}, map: { ...whole.map, levels: undefined, ground: whole.map.ground.map((r) => '.'.repeat(r.length)), props: [] } };
  const state = { ...player, player: { ...player.player, camp: built } };
  const s = { state, tick: 0, pos: [0, 0] as [number, number] };
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  return { b, state, open, discs: kitFeetOf(b, read, hearth)(s) };
}

/** Where a straight walk from a body point first meets a circle (a held key then slides on round a narrow piece). */
function stop(open: Open, discs: readonly Disc[], x: number, y: number, dir: readonly [number, number]): Walker {
  const body = new Walker();
  body.place([Math.floor(x / ART_PX), Math.floor(y / ART_PX)]);
  body.x = x;
  body.y = y;
  let full = 0;
  for (let i = 0; i < 90; i++) {
    const was = body.y;
    body.frame(dir, 16, 280, open, discs);
    // a row of circles is met on the line that joins them, between two circles and touching neither: the meeting is also the first frame that makes under half a free step
    const made = (body.y - was) * dir[1];
    full = Math.max(full, made);
    if (made < full / 2 || discs.some((d) => Math.hypot(d.x - body.x, d.y - body.y) < d.r + FOOT_RADIUS + 0.01)) return body;
  }
  throw new Error('met nothing');
}

const pieces = Object.entries(whole.camps).map(([id, c]) => {
  const [x, y] = campTile(whole, c.slot)!;
  const fire = c.slot === 'fire';
  const [cx, foot] = fire ? VALLEY.foot! : [(x + 0.5) * ART_PX, (y + 1) * ART_PX];
  return { id, cx, bottom: foot - read(c.sprite)!.below, hearth: fire ? VALLEY : undefined };
});

describe('the camp pieces have feet', () => {
  test('seen from behind, the top of every race\'s standing foot is where SOLE_DRAWN and FOOT_TALL say, within the bar', () => {
    // a foot is about 12 rows of the sheets' own px, and 7 on the human's: her sheets are drawn at the size they show (fit 1000), the others larger
    const footRows = (race: string): number => (race === 'core/human' ? 7 : 12);
    for (const race of Object.keys(whole.races)) {
      const key = restSheet(whole, { ...player, player: { ...player.player, race, look: 0 } }, 'up', '', (k) => k in whole.sprites)!.key;
      const { w, h, clip } = whole.sprites[key] as ClipSprite;
      const png = readPng(join(CONTENT_DIR, 'kit/core', `${key.split(':')[1]}.png`));
      const rows = feetBelowAnchor(bottomRow(0, w, h, (_, x, y) => png.data[(y * png.width + x) * 4 + 3]!), clip!.anchor[1]);
      const top = ((rows - footRows(race)) * (clip!.fit_permille ?? 1000)) / 1000;
      expect(Math.abs(top - (SOLE_DRAWN - FOOT_DRAWN - FOOT_TALL)), key).toBeLessThanOrEqual(BAR);
    }
  });

  test.each(pieces)('$id: from the south the drawn feet stop within 2 art px under its lowest row', ({ id, cx, bottom, hearth }) => {
    const { open, discs } = camp([id], hearth);
    for (const off of [-3, 0, 3]) {
      const gap = stop(open, discs, cx + off, bottom + 90, [0, -1]).y + SOLE_DRAWN - FOOT_TALL - bottom;
      expect(gap).toBeGreaterThanOrEqual(0 - 1e-6);
      expect(gap).toBeLessThanOrEqual(BAR);
    }
  });

  test.each([{ name: 'the kit fire', hearth: VALLEY, top: VALLEY.foot![1] - 20 }, { name: 'the painted ring', hearth: { ...VALLEY, ring: STONES }, top: STONES.top }])('$name: from the north and the sides nobody stands in it', ({ hearth, top }) => {
    const { open, discs } = camp(['core/campfire'], hearth);
    const [cx, foot] = VALLEY.foot!;
    expect(stop(open, discs, cx, foot - 160, [0, 1]).y + SOLE_DRAWN).toBeLessThanOrEqual(top + BAR);
    expect(discs.length).toBeLessThanOrEqual(20);
    // from the sides, along the ring's own middle row, a held key takes her round it: never with her round foot in a circle, and the circles reach from side to side of the stones
    const row = discs[0]!.y;
    const [west, east] = [Math.min(...discs.map((d) => d.x - d.r)), Math.max(...discs.map((d) => d.x + d.r))];
    for (const dir of [1, -1] as const) {
      const body = new Walker();
      body.place([Math.floor((cx - dir * 120) / ART_PX), Math.floor(row / ART_PX)]);
      [body.x, body.y] = [cx - dir * 120, row];
      for (let i = 0; i < 90; i++) {
        body.frame([dir, 0], 16, 280, open, discs);
        for (const d of discs) expect(Math.hypot(d.x - body.x, d.y - body.y)).toBeGreaterThanOrEqual(d.r + FOOT_RADIUS - 0.01);
      }
    }
    if (hearth.ring) expect([west, east]).toEqual([hearth.ring.left, hearth.ring.right]);
    // the middle of the ring, for the body's round foot
    const mid = (Math.min(...discs.map((d) => d.y - d.r)) + Math.max(...discs.map((d) => d.y + d.r))) / 2;
    for (let x = cx - 18; x <= cx + 18; x++) expect(discs.some((d) => Math.hypot(d.x - x, d.y - mid) < d.r)).toBe(true);
  });

  test('a piece not built has no circle, and all that can stand together are few', () => {
    expect(camp([]).discs).toEqual([]);
    expect(camp(['core/campfire', 'core/storage-chest', 'core/workshop'], VALLEY).discs.length).toBeLessThanOrEqual(30);
    expect(camp(['core/campfire'], { ...VALLEY, ring: STONES }).discs.length).toBeLessThanOrEqual(20);
  });

  test('from where she stops at the work stone she builds the bench over it, and a first piece still never rises under her feet', () => {
    const tile = campTile(whole, 'workshop')!;
    const at: [number, number] = [tile[0], tile[1]];
    const build = (id: string, built: string[]) => {
      const bag = Object.fromEntries(whole.camps[id]!.inputs.map((i) => [i.item, i.qty]));
      return step(whole, { ...player, player: { ...player.player, at, camp: built, bag } }, { t: 'build', camp: id, at }, 0);
    };
    expect(build('core/workbench', ['core/work-stone'])).toMatchObject({ ok: true });
    expect(build('core/work-stone', [])).toEqual({ ok: false, error: 'Step off that spot first.' });
  });

  test('the list is joined again when a piece is built or gone, and handed back as it was while none is', () => {
    const { b, state } = camp([]);
    const feet = kitFeetOf(b, read);
    const built = (list: string[]) => feet({ state: { ...state, player: { ...state.player, camp: list } }, tick: 0 });
    const bare = built([]);
    const fire = built(['core/campfire']);
    expect(fire.length).toBeGreaterThan(bare.length);
    expect(built(['core/campfire'])).toBe(fire);
    expect(built([])).toHaveLength(bare.length);
  });

  test('landing, throws and the classic walk keep the whole tile', () => {
    const { b, state } = camp(['core/campfire']);
    const [x, y] = campTile(b, 'fire')!;
    expect(makeWalkable(b)(x, y, state.player)).toBe(false);
    expect(makeWalkable(b, true)(x, y, state.player)).toBe(true);
  });
});
