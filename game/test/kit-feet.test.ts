import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { type Bundle, type State, type Tile, gaitStepMs, makeWalkable, newState, step } from '@game/kernel';
import { spendWalk } from '../../server/src/api';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { footOf, kitFeetOf } from '../src/kit-feet';
import { drawingAt, drawingsOf } from '../src/nodedrawing';
import { ART_PX, FOOT_RADIUS, Walker, canEnter, jumpTarget, pushOutOfDiscs, type Disc, type Open } from '../src/walking';

const FIG = 'ceosisrael/glade-figs';
const SIGN = 'core/base-kit:props/sign';
const OAK = 'core/oak-trees';
const BERRIES = 'core/berry-bushes';
const AT: Tile = [2, 2];
const CENTRE_Y = (AT[1] + 0.5) * ART_PX;
const FRAME = 16;
let base: Bundle;
let player: State;

beforeAll(() => {
  base = loadBundle();
  const start = step(base, newState(base, 5), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!start.ok) throw new Error(start.error);
  player = start.state;
});

function readKitFoot(ref: string, lying = false, rise = 0) {
  const info = base.sprites[ref]!;
  const [, creator, , ...file] = info.url.split('/');
  const { width, data } = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
  const frame = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) frame.set(data.subarray(y * width * 4, (y * width + info.w) * 4), y * info.w * 4);
  return footOf(frame, info.w, info.h, 4 / info.density, lying, rise);
}

/** Use the shipped props and PNGs on a small meadow so ground and other objects cannot mask their collisions. */
function rig(kind: string, picked = false) {
  const node = kind !== SIGN;
  const id = `${kind}#1`;
  // a solid placement of the map's signs (they draw the painted hanging sign now), set to the kit's plain sign: the foot rule is asserted on that sprite's own foot
  const sign = { ...base.map.props.find((p) => p.sign !== undefined && p.solid)!, sprite: SIGN };
  const b: Bundle = {
    ...base,
    npcs: {},
    restores: {},
    instances: node ? { [id]: { kind: 'resource', source: kind, x: AT[0], y: AT[1] } } : {},
    map: {
      ...base.map, width: 6, height: 5, levels: undefined, ground: Array<string>(5).fill('......'),
      props: node ? [] : [{ ...sign, x: AT[0], y: AT[1] }], slots: [],
    },
  };
  const nodeAt = new Map(node ? [[AT.join(','), id]] : []);
  const state = { ...player, nodes: picked ? { [id]: { readyAt: 60_000, draws: 1 } } : {} };
  const s = { state, tick: 0, pos: [AT[0] - 1, AT[1]] as Tile, facing: 'right' as const };
  const discs = kitFeetOf(b, readKitFoot)(s);
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y, from) => canEnter(b, walkable, nodeAt, s, x, y, from, true);
  const body = new Walker();
  body.place(s.pos);
  return { b, s, body, discs, open, nodeAt };
}

test('a growing kit tree gets a larger foot without changing a neighbouring painted trunk', () => {
  const { b } = rig(OAK);
  const id = `${OAK}#1`;
  const state = { ...player, nodes: { [id]: { readyAt: 1000, regrowFrom: 0, draws: 1 } } };
  const feet = kitFeetOf(b, readKitFoot);
  const trunks: Disc[] = [{ x: 190, y: 160, r: 8 }];
  const young = b.resources[OAK]!.growth![1]!;
  feet.setGrowth(id, young, 0.5, 1000);
  const small = feet({ state, tick: 400 }, trunks);
  expect(feet({ state, tick: 401 }, trunks)).toBe(small);
  feet.setGrowth(id, young, 0.75, 1000);
  const larger = feet({ state, tick: 480 }, trunks);
  const width = (discs: readonly Disc[]) => discs.at(-1)!.x + discs.at(-1)!.r - (discs[1]!.x - discs[1]!.r);
  expect(width(larger)).toBeGreaterThan(width(small));
  expect(larger[0]).toBe(small[0]);
  expect(larger[0]).toEqual({ x: 190, y: 160, r: 8 });
});

test('a foot that stays is the same disc when the list is joined again: the walker tells its feet apart so', () => {
  const { b, s } = rig(FIG);
  const feet = kitFeetOf(b, readKitFoot);
  const trunk: Disc = { x: 40, y: 40, r: 9 };
  const first = feet(s, [trunk]);
  const again = feet(s, [trunk]);
  expect(again).not.toBe(first);
  expect(again.length).toBeGreaterThan(1);
  again.forEach((d, i) => expect(d).toBe(first[i]));
});

test.each([{ kind: FIG, name: 'ripe fig tree' }, { kind: SIGN, name: 'solid sign' }])('$name lets a walk pass at a quarter tile from its foot', ({ kind }) => {
  const { s, b, body, open, discs, nodeAt } = rig(kind);
  const foot = discs[0]!;
  body.y = foot.y - ART_PX / 4;
  const steps: Tile[] = [];
  for (let i = 0; i < 45; i++) steps.push(...body.frame([1, 0], FRAME, gaitStepMs(b, s.state, 'walk'), open, discs));
  expect(steps).toContainEqual(AT);
  expect(body.x).toBeGreaterThan((AT[0] + 1) * ART_PX);
  // A round foot that just catches the kit foot can deflect away while passing.
  expect(body.y).toBeLessThanOrEqual(foot.y - ART_PX / 4);
  expect(canEnter(b, makeWalkable(b), nodeAt, s, AT[0], AT[1])).toBe(false);
  expect(jumpTarget(b, makeWalkable(b), nodeAt, s)).toBeUndefined();
});

test.each([{ kind: FIG, name: 'ripe fig tree' }, { kind: SIGN, name: 'solid sign' }])('$name stops a head-on walk at the visible foot and the held direction goes around it', ({ kind }) => {
  const { b, s, body, open, discs } = rig(kind);
  const foot = discs[0]!;
  body.y = foot.y;
  const contactX = foot.x - foot.r - FOOT_RADIUS;
  let touched = false;
  for (let i = 0; i < 54; i++) {
    body.frame([1, 0], FRAME, gaitStepMs(b, s.state, 'walk'), open, discs);
    if (Math.abs(body.x - contactX) < 1e-6) touched = true;
    const [x, y] = pushOutOfDiscs(body.x, body.y, discs);
    expect(x).toBeCloseTo(body.x, 6);
    expect(y).toBeCloseTo(body.y, 6);
  }
  expect(touched).toBe(true);
  expect(body.y).toBeGreaterThan(foot.y);
  expect(body.x).toBeGreaterThan((AT[0] + 1) * ART_PX);
});

test('a picked bush has no foot, a picked fig tree keeps its trunk and a felled oak its stump', () => {
  const { b, s, body, open, discs } = rig(BERRIES, true);
  expect(discs).toEqual([]);
  for (let i = 0; i < 45; i++) body.frame([1, 0], FRAME, gaitStepMs(b, s.state, 'walk'), open, discs);
  expect(body.x).toBeGreaterThan((AT[0] + 1) * ART_PX);
  expect(body.y).toBe(CENTRE_Y);
  const picked = rig(FIG, true);
  expect(picked.discs.length).toBeGreaterThan(0);
  expect(picked.discs).toEqual(rig(FIG).discs);
  const stump = rig(OAK, true);
  expect(stump.discs.length).toBeGreaterThan(0);
  expect(makeWalkable(stump.b)(AT[0], AT[1], stump.s.state.player)).toBe(false);
});

test('an oak stops her at its trunk whatever roots it stands on, grown and felled: a long root\'s tip is no trunk', () => {
  const oak = base.resources[OAK]!;
  const places = Object.entries(base.instances).filter(([, i]) => i.source === OAK);
  expect(new Set(places.map(([id]) => drawingAt(base, id)))).toEqual(new Set(drawingsOf(oak)));
  // the roots do differ: the lowest rows of some lie all to one side of the trunk
  expect(drawingsOf(oak).map((ref) => readKitFoot(ref)!).some((f) => f.left > 0 || f.right < 0)).toBe(true);
  const b = { ...base, map: { ...base.map, props: [] } };
  const feet = kitFeetOf(b, readKitFoot);
  const plain = kitFeetOf({ ...b, resources: { ...b.resources, [OAK]: { ...oak, sprite_more: undefined, sprite_empty_more: undefined } } }, readKitFoot);
  const at = (read: typeof feet, id: string, x: number, y: number, felled: boolean) => {
    const s = { tick: 0, state: { ...player, camp: [], nodes: felled ? { [id]: { readyAt: oak.respawn_ms, draws: 1 } } : {} } };
    return read(s).filter((d) => Math.abs(d.front! - (y + 1) * ART_PX) < ART_PX / 4 && Math.abs(d.x - (x + 0.5) * ART_PX) < ART_PX / 2).map(({ x, y, r, front }) => ({ x, y, r, front }));
  };
  for (const [id, { x, y }] of places) {
    for (const felled of [false, true]) {
      const expected = at(plain, id, x, y, felled);
      expect(expected.length, id).toBeGreaterThan(0);
      expect(at(feet, id, x, y, felled), id).toEqual(expected);
    }
  }
});

test('a herb plant is a foot she leans past; a rock, an oak and a wide bush are not', () => {
  for (const id of ['core/wild-herbs', 'core/bank-herbs']) {
    const { discs } = rig(id);
    // the mark is on the first circle of its row and says where the row ends
    expect(discs.map((d) => d.lean), id).toEqual([discs.at(-1)!.x, ...discs.slice(1).map(() => undefined)]);
    expect(discs.at(-1)!.x - discs[0]!.x, id).toBeGreaterThan(8);
    expect(discs.at(-1)!.x - discs[0]!.x + 2 * discs[0]!.r, id).toBeLessThanOrEqual(ART_PX / 4);
    expect(new Set(discs.map((d) => d.y)).size, id).toBe(1);
  }
  for (const id of [OAK, BERRIES, SIGN]) for (const disc of rig(id).discs) expect(disc.lean, id).toBeUndefined();
});

test('the hill lantern still blocks at its foot when the rock face prevents the push-out', () => {
  const prop = base.map.props.find((p) => p.id === 'core/hill-lantern')!;
  const b = { ...base, instances: {}, map: { ...base.map, props: [prop] } };
  const s = { state: player, tick: 0, pos: player.player.at };
  const discs = kitFeetOf(b, readKitFoot)(s);
  const foot = discs[0]!;
  const body = new Walker();
  body.x = foot.x + 67;
  body.y = foot.y + 67;
  const walkable = makeWalkable(b, true);
  const open: Open = (x, y, from) => canEnter(b, walkable, new Map(), s, x, y, from, true);
  for (let i = 0; i < 45; i++) {
    body.frame([-1, -1], FRAME, gaitStepMs(b, player, 'walk'), open, discs);
    const [x, y] = pushOutOfDiscs(body.x, body.y, discs);
    expect(x).toBeCloseTo(body.x, 6);
    expect(y).toBeCloseTo(body.y, 6);
  }
});

function serverWalk(b: Bundle, start: State, body: Walker, open: Open, discs: readonly Disc[], input: readonly [number, number]): Tile[] {
  let state = { ...start, player: { ...start.player, at: body.tile() } };
  const stepMs = gaitStepMs(b, state, 'walk');
  let credit = { at: 0, creditMs: 2 * stepMs, leg: null as Tile | null };
  const steps: Tile[] = [];
  for (let tick = FRAME; tick <= FRAME * 54; tick += FRAME) {
    for (const at of body.frame(input, FRAME, stepMs, open, discs)) {
      steps.push(at);
      const paid = spendWalk(b, state, state.player.at, at, tick, credit.at, credit.creditMs, credit.leg);
      expect(paid, `movement credit for ${state.player.at} to ${at} at ${tick} ms`).toBeDefined();
      credit = paid!;
      const move = { t: 'move', at } as const;
      const result = step(b, state, move, tick, { validateTravel: true });
      expect(result).toMatchObject({ ok: true, state: { player: { at } } });
      expect(step(b, state, move, tick)).toMatchObject({ ok: true, state: { player: { at } } });
      if (result.ok) state = result.state;
    }
  }
  return steps;
}

test.each([FIG, SIGN, OAK])('the server accepts the reported steps past and around %s', (kind) => {
  const { b, s, body, open, discs } = rig(kind);
  for (const offset of [-ART_PX / 4, 0, ART_PX / 4]) {
    body.place(s.pos);
    body.y = discs[0]!.y + offset;
    const steps = serverWalk(b, s.state, body, open, discs, [1, 0]);
    // a quarter tile north of a raised foot she passes behind it, on the tile before
    expect(steps).toContainEqual([AT[0], Math.floor((discs[0]!.y + offset) / ART_PX)]);
    expect(body.x).toBeGreaterThan((AT[0] + 1) * ART_PX);
  }
});

test.each([
  { name: 'the marked stone', start: [406.6, 684] as const, input: [-1, 0] as const },
  { name: 'the bell bush beside the dead tree', start: [1744, 727] as const, input: [-1, -1] as const },
])('the server accepts a walk along the tile edge by $name', ({ start, input }) => {
  const body = new Walker();
  [body.x, body.y] = start;
  const s = { state: player, tick: 0, pos: body.tile() };
  const discs = kitFeetOf(base, readKitFoot)(s);
  const walkable = makeWalkable(base, true);
  const open: Open = (x, y, from) => canEnter(base, walkable, new Map(), s, x, y, from, true);
  const steps = serverWalk(base, player, body, open, discs, input);
  expect(steps.at(-1)).toEqual(body.tile());
});

test('a second felling immediately uses the stump feet even before the next pictures refresh', () => {
  const { b } = rig(OAK);
  const id = `${OAK}#1`;
  const feet = kitFeetOf(b, readKitFoot);
  const young = b.resources[OAK]!.growth![1]!;
  const first = { ...player, nodes: { [id]: { readyAt: 1000, regrowFrom: 0, draws: 1 } } };
  const second = { ...player, nodes: { [id]: { readyAt: 1600, regrowFrom: 600, draws: 2 } } };
  feet({ state: first, tick: 600 });
  feet.setGrowth(id, young, 0.9, 1000);
  const adult = feet({ state: first, tick: 600 });
  const stump = feet({ state: second, tick: 600 });
  expect(stump).toEqual(kitFeetOf(b, readKitFoot)({ state: second, tick: 600 }));
  expect(stump).not.toEqual(adult);
});
