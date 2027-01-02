/**
 * The ground her body walks on that the map calls shut (body-ground.ts): she is told on an open tile beside it, the kernel takes every such report, and nothing new is crossed.
 */
import { type Bundle, flightRule, hazardsOf, isGap, makeWalkable, newState, step, stepRuleFor, walkDistance } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { spendWalk } from '../../server/src/api';
import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import blocks from '../painted/valley-v1.blocks.json';
import named from '../src/body-ground.json';
import { hopLanding, planFlight } from '../src/flight';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { type Disc, type Open, Walker, boxFree } from '../src/walking';

const b: Bundle = loadBundle();
const walkable = makeWalkable(b, true);
const began = performance.now();
const ground = bodyGroundOf(b, walkable);
const firstMs = performance.now() - began;
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const down = started.state;
const whole = { ...down, player: { ...down.player, restored: ['core/old-bridge'] } };
const landOf = (view: typeof down): Open => (x, y) => walkable(x, y, view.player);
const all = Array.from({ length: b.map.width * b.map.height }, (_, i): [number, number] => [i % b.map.width, Math.floor(i / b.map.width)]);
/** the drawn lines of the land as they stand with the bridge mended */
const lines = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks as unknown as BlocksFile, whole.player.restored));
const cuts: readonly (readonly number[])[] = named.cut;
/** the dens of the beasts that are out at night alone */
const dens = hazardsOf(b).filter((h) => ground.den(h.rect.x, h.rect.y)).map((h) => `${h.rect.x},${h.rect.y}`);
/** the tiles told on a named one: some lie open in the map with no way onto them */
const told = named.told.map(([x, y]) => `${x},${y}`);
/** water her box leans over from another bank or from the deck: the drawn lines alone keep her middle off it */
const leant = new Set(named.lean.flatMap(([x, y, tx, ty]) => [`${x},${y}`, `${tx},${ty}`]));
const toldBy: readonly (readonly number[])[] = named.told;
const isCut = (tx: number, ty: number): boolean => cuts.some(([x, y]) => x === tx && y === ty);
const taken = all.filter(([x, y]) => ground.beside(x, y));
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

describe('the ground her body walks on that the map calls shut', () => {
  test('is water by the map or a tile named for it, shut to the kernel, with open tiles beside it on one side of what is drawn', () => {
    const names = [...[...named.tiles, ...cuts].map((t) => t.join(',')), ...dens];
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((t) => !taken.some((at) => at.join(',') === t)), 'a named tile that is open or has no open tile at its side: take it off').toEqual([]);
    expect(taken.length).toBeGreaterThan(names.length + 25);
    for (const [x, y] of taken) {
      expect(isGap(b, x, y) || names.includes(`${x},${y}`), `${x},${y}`).toBe(true);
      // a tile open in the map with no way onto it is named with the tile she comes from, and so is a tile of a terrace with the rim inside it, among the cut ones
      if (!told.includes(`${x},${y}`) && !isCut(x, y)) expect(walkable(x, y, whole.player), `${x},${y}`).toBe(false);
      for (const [hx, hy] of ground.beside(x, y)!) {
        // two for a tile that lies behind another named one, or that `told` names
        expect(Math.max(Math.abs(hx - x), Math.abs(hy - y)), `${x},${y}`).toBeLessThanOrEqual(isGap(b, x, y) && !told.includes(`${x},${y}`) ? 1 : 2);
        expect(walkable(hx, hy, down.player), `${x},${y}: ${hx},${hy} is open`).toBe(true);
      }
    }
  });

  test('a named tile of a way that opens (a bridge, an arch) is walked on from every open side once it is open, and told as itself', () => {
    const rule = stepRuleFor(b);
    const met: string[] = [];
    for (const r of Object.values(b.restores).filter((way) => way.passable)) {
      const player = { ...down.player, restored: [...new Set(['core/old-bridge', r.id])] };
      const now = bodyGroundOf(b, walkable, undefined, () => player);
      const land: Open = (x, y, from) => walkable(x, y, player) && rule(from[0]!, from[1]!, x, y);
      const slot = b.map.slots.find((q) => q.id === r.place.slot)!;
      for (const [x, y] of named.tiles as [number, number][]) {
        if (x < slot.x || x >= slot.x + slot.w || y < slot.y || y >= slot.y + slot.h || !walkable(x, y, player)) continue;
        met.push(`${r.id} ${x},${y}`);
        for (const [dx, dy] of AROUND.slice(0, 4)) {
          const from: [number, number] = [x + dx, y + dy];
          if (!land(x, y, from) || !walkable(from[0], from[1], player)) continue;
          expect(now.open(land, x, y, from), `${r.id}: ${x},${y} from ${from}`).toBe(true);
          expect(now.told((x + 0.5) * 64, (y + 0.5) * 64, from), `${r.id}: ${x},${y} told from ${from}`).toEqual([[x, y]]);
        }
      }
    }
    expect(met).toContain('core/arch-way 24,15');
  });

  test('a row of told is a tile named or water, not one a wall cuts, or an open cut tile no step leads to; the tile she comes from is open and at most two away', () => {
    const rule = stepRuleFor(b);
    for (const [x, y, tx, ty] of toldBy as [number, number, number, number][]) {
      if (isCut(x, y) && walkable(x, y, down.player)) {
        expect([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => walkable(x + dx!, y + dy!, down.player) && rule(x + dx!, y + dy!, x, y)), `${x},${y}: a step leads to it`).toEqual([]);
      } else {
        expect(named.tiles.some(([nx, ny]) => nx === x && ny === y) || isGap(b, x, y), `${x},${y} is on no list`).toBe(true);
        expect(isCut(x, y), `${x},${y} is cut and has both its sides`).toBe(false);
      }
      expect(walkable(tx, ty, down.player), `${x},${y}: ${tx},${ty} is open`).toBe(true);
      expect(Math.max(Math.abs(tx - x), Math.abs(ty - y)), `${x},${y} from ${tx},${ty}`).toBeLessThanOrEqual(2);
    }
  });

  test('a jump from standing goes no further than two tiles, wherever she is told', () => {
    const g = { air: () => true, walk: () => true, shut: () => false, discs: [] };
    const from: [number, number] = [20 * 64 + 32, 6 * 64 + 32];
    expect(hopLanding(g, from, [0, 1], [20, 9]), 'told on 20,8 and aimed one on').toBeUndefined();
    expect(hopLanding(g, from, [0, 1], [20, 7])).toEqual([20 * 64 + 32, 7 * 64 + 32]);
  });

  test('a step into it is a step back out of it', () => {
    const land = landOf(whole);
    let steps = 0;
    for (const at of taken) for (const [dx, dy] of AROUND) {
      const to: [number, number] = [at[0] + dx, at[1] + dy];
      const goes = ground.open(land, to[0], to[1], at);
      expect(ground.open(land, at[0], at[1], to), `${at} and ${to}`).toBe(goes);
      if (goes) steps++;
    }
    expect(steps).toBeGreaterThan(200);
  });

  test.each([7, 3 * 7919, 9 * 7919, 19 * 7919])('a walk (seed %i) tells reachable tiles and pays for them by the time walked', (seed) => {
    const rule = stepRuleFor(b);
    const land: Open = (x, y, from) => walkable(x, y, down.player) && (Math.abs(x - from[0]) + Math.abs(y - from[1]) !== 1 || rule(from[0], from[1], x, y));
    const open: Open = (x, y, from) => ground.open(land, x, y, from);
    const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    let told = 0;
    // a tile that lies behind another named one is the inside of a house or a wall: what is drawn there holds her as in a cut one
    const drawnIn = (x: number, y: number): boolean => isCut(x, y) || leant.has(`${x},${y}`) || (!isGap(b, x, y) && (ground.beside(x, y)?.some(([ax, ay]) => Math.max(Math.abs(ax - x), Math.abs(ay - y)) > 1) ?? false));
    // from the tile itself with nothing drawn to hold her, those tiles shut; and to each of them from the open tiles at its sides, held by the land's drawn lines
    const from = taken.flatMap(([tx, ty]): { at: readonly [number, number]; pos: readonly [number, number]; held: readonly Disc[] | undefined }[] => {
      const ring = ground.beside(tx, ty)!;
      if (!drawnIn(tx, ty)) return [{ at: [tx, ty], pos: ring[0]!, held: undefined }];
      // not from a cut tile whose middle lies below its wall: she is never told there
      return ring.filter(([x, y]) => (!isCut(tx, ty) || x === tx || y === ty) && ground.lands(x * 64 + 32, y * 64 + 32, lines)).map((t) => ({ at: t, pos: t, held: lines }));
    });
    for (const { at: [tx, ty], pos: first, held } of from) {
      const way: Open = held ? open : (x, y, at) => !drawnIn(x, y) && open(x, y, at);
      const w = new Walker();
      [w.x, w.y] = [tx * 64 + 32, ty * 64 + 32];
      let pos = first;
      // the server's own count of a walk's time, from a full purse as after a stand
      let [tick, movedAt] = [0, 0];
      const frameMs = 1000 / 60;
      let purse: NonNullable<ReturnType<typeof spendWalk>> = { at: 0, creditMs: b.params.move_reach_max * LIGHT_STEP_MS, leg: null };
      for (let leg = 0; leg < 60; leg++) {
        const [dx, dy] = AROUND[roll(AROUND.length)]!;
        for (let f = 0; f < 24; f++) {
          const was = w.tile();
          // Both sessions round each frame before stamping a report.
          tick += Math.round(frameMs);
          const entered = w.frame([dx, dy], frameMs, LIGHT_STEP_MS, way, held);
          const on = w.tile();
          // the scene's own rule (world.ts): off this ground each tile entered is told as it is
          const tiles = [was, ...entered].some((t) => ground.beside(...t)) ? ground.told(w.x, w.y, pos) : entered;
          for (const to of tiles) {
            expect(walkDistance(b, down, [...pos], [...to], 2), `body at ${w.x.toFixed(0)},${w.y.toFixed(0)}: told ${pos} then ${to}`).toBeDefined();
            const paid = spendWalk(b, { ...down, player: { ...down.player, at: [...pos], movedAt } }, [...pos], [...to], tick, purse.at, purse.creditMs, purse.leg);
            expect(paid, `told ${pos} then ${to}: more way than the time walked pays for`).toBeDefined();
            purse = paid!;
            movedAt = tick;
            pos = to;
            told++;
          }
          // else the scene sets her down on the told tile's middle (world.ts besideTold)
          if (on[0] !== pos[0] || on[1] !== pos[1]) {
            if (!ground.holds(on[0], on[1], pos)) throw new Error(`body on ${on}, told on ${pos}`);
          }
        }
      }
    }
    expect(told).toBeGreaterThan(500);
  }, 120_000);

  test.each([
    [165, 768, [2, 10], [2, 12]],
    [176, 770, [2, 10], [2, 12]],
    [143, 769, [2, 10], [2, 12]],
    [166, 770, [2, 10], [2, 12]],
    [1314, 705, [19, 9], [20, 11]],
    [1259, 705, [20, 9], [19, 11]],
    [512.4, 705.9, [7, 11], [8, 11]],
  ] as const)('a report at body %i,%i follows the land from %j to %j', (x, y, from, tile) => {
    const reports = ground.told(x, y, from);
    let at = from as readonly [number, number];
    for (const to of reports) {
      expect(walkDistance(b, down, [...at], [...to], 2), `told ${at} then ${to}`).toBeDefined();
      at = to;
    }
    expect(at).toEqual(tile);
  });

  test.each([
    [[29, 17], [32, 17], [28, 17], 2547, []],
    [[29, 17], [32, 17], [28, 17], 2630, []],
    [[29, 17], [32, 17], [28, 17], 2689, []],
    [[29, 17], [32, 17], [28, 17], 2747, []],
    // The next ordinary step still draws on the credit left by the crossing.
    [[19, 14], [21, 14], [19, 14], 2518, [{ tick: 150, to: [19, 15] }]],
  ] as const)('the crossing at %j from %j to %j pays for its reports with %i ms', (body, from, target, creditMs, next) => {
    let at: [number, number] = [...from];
    let purse: NonNullable<ReturnType<typeof spendWalk>> = { at: 0, creditMs, leg: null };
    const reports = ground.told(body[0] * 64 + 32, body[1] * 64 + 32, at);
    expect(reports.at(-1)).toEqual(target);
    expect((body[0] === target[0] && body[1] === target[1]) || ground.holds(body[0], body[1], target)).toBe(true);
    for (const { tick, to } of [...reports.map((to) => ({ tick: 0, to })), ...next]) {
      expect(walkDistance(b, down, at, [...to], 2), `told ${at} then ${to}`).toBeDefined();
      const view = { ...down, player: { ...down.player, at, movedAt: purse.at } };
      const paid = spendWalk(b, view, at, [...to], tick, purse.at, purse.creditMs, purse.leg);
      expect(paid, `told ${at} then ${to} with ${purse.creditMs} ms`).toBeDefined();
      purse = paid!;
      at = [...to];
    }
  });

  test('the yard of the hut by the lake is told on the shore path alone, and from the path and from the meadow what is drawn stops her there', () => {
    expect(ground.beside(3, 21)).toEqual([[2, 22]]);
    const land = landOf(down);
    const open: Open = (x, y, from) => ground.open(land, x, y, from);
    const near = lines.filter((d) => Math.abs(d.x - 256) < 160 && Math.abs(d.y - 1360) < 160);
    // scene px to the body's point
    const [ox, oy] = [64, 352];
    const stopped = (x: number, y: number, dir: readonly [number, number]): readonly [number, number] | undefined => {
      const w = new Walker();
      [w.x, w.y] = [x + ox, y + oy];
      if (!boxFree(w.x, w.y, open, near)) return undefined;
      for (let f = 0; f < 120; f++) w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, near);
      return [w.x - ox, w.y - oy + 12];
    };
    // what is drawn there: the hut's front with the door's step, its side fence, the front fence, the table, the post with its lantern, the bank's edge below it
    const DRAWN = [[80, 960, 176, 1006], [165, 969, 187, 995], [67, 987, 116, 1028], [110, 1000, 140, 1023], [174, 983, 204, 1034], [186, 1026, 210, 1056]] as const;
    const off = ([x, y]: readonly [number, number]): number => Math.min(...DRAWN.map(([x0, y0, x1, y1]) => Math.hypot(Math.max(x0 - x - 14, 0, x - 14 - x1), Math.max(y0 - y, 0, y - y1))));
    const far: string[] = [];
    let [yard, inside, most] = [0, 0, 0];
    for (const [dx, dy] of [[0, -1], [1, -1], [-1, -1], [1, 0]] as const) for (let x = 124; x <= 192; x += 4) for (let y = 1022; y <= 1038; y += 4) {
      const at = stopped(x, y, [dx, dy]);
      if (!at || at[0] < 118 || at[0] > 205) continue;
      yard++;
      if (at[1] < 1031) inside++;
      if (dx === 0) most = Math.max(most, off(at));
      if (off(at) > 16) far.push(`${x},${y} held ${dx},${dy}: ${off(at).toFixed(1)} px from anything drawn at ${at.map((v) => v.toFixed())}`);
    }
    expect(yard).toBeGreaterThan(20);
    // the hut's one piece hid whoever stood north of y1031 between the table and the post, and two lines kept her on the path (#2220); the piece is parted (#1804) and she walks up to the door's step
    expect(inside).toBeGreaterThan(20);
    let meadow = 0;
    for (const [dx, dy] of [[-1, 0], [-1, 1], [0, 1], [-1, -1]] as const) for (let x = 200; x <= 232; x += 4) for (let y = 940; y <= 1012; y += 4) {
      const at = stopped(x, y, [dx, dy]);
      if (!at || at[1] < 986 || at[1] > 1030) continue;
      meadow++;
      if (dx === -1 && dy === 0 && off(at) > 16) far.push(`${x},${y} held ${dx},${dy}: ${off(at).toFixed(1)} px from the post at ${at.map((v) => v.toFixed())}`);
    }
    console.log(`the lake hut's yard: ${yard} stops from the path, ${inside} of them in the yard, the furthest ${most.toFixed(1)} px from what is drawn; ${meadow} from the meadow`);
    expect(meadow).toBeGreaterThan(6);
    expect(far).toEqual([]);
  });

  test('nothing a player uses lies in the yard of the hut by the lake, and what lies round it is stood at as before', () => {
    // its four tiles were shut until 27.12 (v0.1.22): the door, the table and the lamp are drawn there and nothing of the map stands there; the quiet glade's plants grow on its open tiles alone
    const YARD = [[2, 20], [3, 20], [2, 21], [3, 21]] as const;
    type Thing = { x: number; y: number; w?: number; h?: number; id?: string; kind?: string };
    const m = b.map as unknown as { props: Thing[]; slots: Thing[]; stones: { spots: Thing[] }; creatures: { spots: Thing[] }; spawn: Thing };
    const things = [...m.props, ...m.slots, ...m.stones.spots, ...m.creatures.spots, m.spawn];
    const inYard = (x: number, y: number): boolean => YARD.some((t) => t[0] === x && t[1] === y);
    const only = (t: Thing): boolean => Array.from({ length: (t.w ?? 1) * (t.h ?? 1) }, (_, i) => inYard(t.x + (i % (t.w ?? 1)), t.y + Math.floor(i / (t.w ?? 1)))).every(Boolean);
    expect(things.filter(only).map((t) => `${t.id ?? t.kind ?? 'spawn'} ${t.x},${t.y}`)).toEqual([]);
    for (const [x, y] of YARD) expect(walkable(x, y, whole.player), `${x},${y}`).toBe(false);
    const open: Open = (x, y, from) => ground.open(landOf(whole), x, y, from);
    const file = standingBlocks(blocks as unknown as BlocksFile, whole.player.restored)!;
    const before = landDiscs(1, 1 + PAINTED_TOP_ROWS)({ ...file, lines: file.lines.filter((l) => l.id !== 'west-hut-fence') });
    const stood = (x: number, y: number, feet: readonly Disc[]): boolean => Array.from({ length: 256 }, (_, i) => boxFree(x * 64 + 2 + 4 * (i % 16), y * 64 + 2 + 4 * Math.floor(i / 16), open, feet)).some(Boolean);
    const round = all.filter(([x, y]) => x >= 1 && x <= 5 && y >= 17 && y <= 22 && walkable(x, y, whole.player) && stood(x, y, before));
    expect(round.length).toBeGreaterThan(10);
    expect(round.filter(([x, y]) => !stood(x, y, lines)).map((t) => t.join(','))).toEqual([]);
  });

  test('the yard of the hut by the lake is told on the shore path alone: the meadow past the lamp post lies eight steps round the hut, and no swap of a few px is paid for that', () => {
    expect(ground.beside(3, 21)).toEqual([[2, 22]]);
    const land = landOf(down);
    for (const at of [[4, 20], [4, 21], [3, 20]] as const) expect([ground.open(land, 3, 21, at), ground.open(land, at[0], at[1], [3, 21])], `${at}`).toEqual([false, false]);
    for (const at of [[2, 21], [2, 22]] as const) expect(ground.open(land, 3, 21, at), `${at}`).toBe(true);
  });

  test('is not entered from the bridge, nor the bridge from it, but for her box leaning at the north parapet, and the water at its sides is ground of the bank', () => {
    const land = landOf(whole);
    const slot = b.map.slots.find((s) => s.id === 'core/old-bridge')!;
    const deck = all.filter(([x, y]) => x >= slot.x && x < slot.x + slot.w && y >= slot.y && y < slot.y + slot.h);
    expect(deck.filter(([x, y]) => walkable(x, y, whole.player)).length).toBe(4);
    // the slot's south-east tile lies under the wall, on the bank's sand, and is the bank's
    expect(ground.beside(9, 12)).toEqual([[10, 13]]);
    for (const [x, y] of deck) if (!ground.beside(x, y)) for (const [dx, dy] of AROUND) {
      // but for the sides her box leans over at the north parapet: its line keeps her middle on the deck (the held walks over the bridge, painted-shore.test.ts)
      const leans = named.lean.some(([ax, ay, bx, by]) => [`${ax},${ay}>${bx},${by}`, `${bx},${by}>${ax},${ay}`].includes(`${x},${y}>${x + dx},${y + dy}`));
      if (ground.beside(x + dx, y + dy)) expect(ground.open(land, x + dx, y + dy, [x, y]), `${x},${y} to ${x + dx},${y + dy}`).toBe(leans);
      if (ground.beside(x + dx, y + dy)) expect(ground.open(land, x, y, [x + dx, y + dy]), `${x + dx},${y + dy} to ${x},${y}`).toBe(leans);
    }
    for (const [x, y] of [[7, 10], [9, 10], [7, 13], [9, 13]] as const) expect(ground.beside(x, y), `${x},${y}`).toBeDefined();
  });

  test('every other tile is judged as before', () => {
    const land = landOf(down);
    for (const [x, y] of all) if (!ground.beside(x, y)) for (const [dx, dy] of [[0, 0], ...AROUND]) {
      const from: [number, number] = [x + dx!, y + dy!];
      if (!ground.beside(...from)) expect(ground.open(land, x, y, from)).toBe(land(x, y, from));
    }
  });

  test('a jump from it is asked of the kernel from the tile she is told on', () => {
    const asked: string[] = [];
    planFlight({
      tile: [10, 9],
      rule: (from, to) => { asked.push(`${from}>${to}`); return { ok: false, why: '' }; },
      air: () => true, walk: () => true, land: () => true, shut: () => false, discs: [],
    }, [9 * 64 + 40, 9 * 64 + 32], [1, 0], 0.17, 400);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.startsWith('10,9>'))).toBe(true);
  });

  test('a body on a cut tile that is told on neither of its sides, or over the water of another bank, is told again in no time', () => {
    const worstOf = (tiles: readonly (readonly number[])[], reach: readonly number[]): number => {
      let worst = 0;
      for (const [x, y] of tiles as [number, number][]) for (const at of all.filter(([ax, ay]) => walkable(ax, ay, whole.player) && reach.includes(Math.max(Math.abs(ax - x), Math.abs(ay - y))))) {
        // the best of five, so a pause of the machine is not read as the search's own time
        let best = Infinity;
        for (let n = 0; n < 5; n++) {
          const t = performance.now();
          for (let i = 0; i < 20; i++) ground.told(x * 64 + 32, y * 64 + 32, at);
          best = Math.min(best, (performance.now() - t) / 20);
        }
        worst = Math.max(worst, best);
      }
      return worst;
    };
    const neither = worstOf(cuts, [3]);
    // where her box leans over another bank's water no way leads to its tiles, and the whole reach is searched before that is known
    const bank = worstOf([...leant].map((id) => id.split(',').map(Number)), [1, 2, 3]);
    console.log(`bodyGroundOf first call ${firstMs.toFixed(1)} ms; told() on neither side ${neither.toFixed(3)} ms, over another bank ${bank.toFixed(3)} ms at the worst`);
    expect(neither).toBeLessThan(0.5);
    expect(bank).toBeLessThan(0.5);
  });

  test('a jump onto an open tile a rim runs through comes down on the tile\'s own side of it, and she is told there', () => {
    const rims = (blocks as unknown as BlocksFile).lines.filter((l) => l.id.startsWith('terr-rim') || l.id.startsWith('west-bank') || l.id === 'hall-north-ledge').flatMap((l) => l.pts.slice(1).map((q, i) => [l.pts[i]!, q].map(([x, y]) => [x! + 64, y! - 32 + 64 * (1 + PAINTED_TOP_ROWS)] as const)));
    const turn = (p: readonly number[], q: readonly number[], o: readonly number[]): number => Math.sign((q[0]! - p[0]!) * (o[1]! - p[1]!) - (q[1]! - p[1]!) * (o[0]! - p[0]!));
    const over = (p: readonly number[], q: readonly number[]): boolean => rims.some(([c, d]) => turn(p, q, c!) !== turn(p, q, d!) && turn(c!, d!, p) !== turn(c!, d!, q));
    const rule = stepRuleFor(b);
    const land: Open = (x, y, from) => walkable(x, y, whole.player) && (Math.abs(x - from[0]) + Math.abs(y - from[1]) !== 1 || rule(from[0], from[1], x, y));
    const walk: Open = (x, y, from) => ground.open(land, x, y, from);
    const air = (x: number, y: number): boolean => walkable(x, y, whole.player) || isGap(b, x, y);
    const rimmed = cuts.filter(([x, y]) => walkable(x!, y!, whole.player)) as [number, number][];
    // the terraces' six, the south hall's two and the six of its north ledge, the ten of the west meadow's bank and 37,14 of the terraces' front wall
    expect(rimmed.length).toBe(25);
    const wrong: string[] = [];
    let [landed, below] = [0, 0];
    for (const [tx, ty] of rimmed) {
      const own = ground.beside(tx, ty)!.filter((t) => rule(tx, ty, ...t) && Math.abs(t[0] - tx) + Math.abs(t[1] - ty) === 1);
      const near = lines.filter((d) => Math.abs(d.x - tx * 64 - 32) < 320 && Math.abs(d.y - ty * 64 - 32) < 320);
      const upper = (p: readonly number[]): boolean => own.some(([x, y]) => !over(p, [x * 64 + 32, y * 64 + 32]));
      for (let y = ty * 64 - 96; y < ty * 64 + 160; y += 12) for (let x = tx * 64 - 96; x < tx * 64 + 64; x += 12) {
        const on: [number, number] = [Math.floor(x / 64), Math.floor(y / 64)];
        if (!boxFree(x, y, walk, near) || upper([x, y])) continue;
        const at: readonly [number, number] = ground.beside(...on)?.find((t) => !own.some((o) => o[0] === t[0] && o[1] === t[1]) && !(t[0] === tx && t[1] === ty) && b.map.levels![t[1]]![t[0]] === '0') ?? on;
        if (b.map.levels![at[1]]![at[0]] !== '0') continue;
        for (const judged of [true, false]) {
          const shut = (px: number, py: number): boolean => judged && !ground.lands(px, py, near);
          const ends = AROUND.flatMap(([dx, dy]) => [0.12, 0.2].map((speed) => planFlight({ tile: [...at], rule: flightRule(b, (px, py) => walkable(px, py, whole.player)), air, walk, land: (px, py) => walkable(px, py, whole.player), shut, discs: near }, [x, y], [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)], speed, 400)?.to));
          for (const [dx, dy] of AROUND.slice(0, 4)) if (at[0] + dx === tx && at[1] + dy === ty) ends.push(hopLanding({ air, walk, shut, discs: near }, [x, y], [dx, dy], [tx, ty]));
          for (const to of ends) {
            if (!to || Math.floor(to[0] / 64) !== tx || Math.floor(to[1] / 64) !== ty) continue;
            if (!judged) { if (!upper(to)) below++; continue; }
            landed++;
            if (!upper(to) || ground.told(to[0], to[1], [tx, ty]).length) wrong.push(`${tx},${ty}: from ${x},${y} to ${to.map(Math.round)}`);
          }
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(landed).toBeGreaterThan(50);
    expect(below, 'without the rule some come down below the rim: the test can fail').toBeGreaterThan(0);
  });

  // read with names of the test's own: the shut rows north of the square, and a tile of the town wall
  const read = (names: { tiles?: number[][]; cut?: number[][]; told?: number[][] }): ReturnType<typeof bodyGroundOf> => bodyGroundOf(b, walkable, { tiles: [], cut: [], wet: [], ...names });

  test('a named tile with no open tile at its side takes those of the named tile next to it, and no tile a step further in does', () => {
    const two = read({ tiles: [[20, 5], [20, 6], [20, 7]] });
    expect(two.beside(20, 7)?.length).toBeGreaterThan(0);
    expect(two.beside(20, 6)).toEqual(two.beside(20, 7));
    expect(two.beside(20, 5)).toBeUndefined();
    expect(read({ tiles: [[20, 6]] }).beside(20, 6), 'nothing next to it is named').toBeUndefined();
    const land = landOf(down);
    expect(two.open(land, 20, 6, [20, 7])).toBe(true);
    expect(two.open(land, 20, 7, [20, 6])).toBe(true);
    expect(two.open(land, 19, 6, [20, 6]), 'the shut tile beside it').toBe(false);
  });

  test('a named tile with a row in told belongs to the open tile named there, not to the one at its side', () => {
    // by the ruin's hut: 31,21 at its side lies behind the wall, and she comes from the corner
    const [bare, by] = [read({ tiles: [[31, 22]] }), read({ tiles: [[31, 22]], told: [[31, 22, 30, 23]] })];
    const has = (g: typeof by, x: number, y: number): boolean => g.beside(31, 22)!.some((t) => t[0] === x && t[1] === y);
    expect([has(bare, 31, 21), has(bare, 30, 23)]).toEqual([true, false]);
    expect([has(by, 31, 21), has(by, 30, 23)]).toEqual([false, true]);
    const land = landOf(down);
    expect([by.open(land, 31, 22, [30, 23]), by.open(land, 30, 23, [31, 22])], 'in and out by that corner').toEqual([true, true]);
    expect([by.open(land, 31, 22, [31, 21]), by.open(land, 31, 21, [31, 22])], 'and not by the side').toEqual([false, false]);
  });

  test('a tile a wall cuts is stood on from both sides, she is told on the side she came from, and never on the other', () => {
    const at: [number, number] = [20, 10];
    const both = read({ cut: [at] });
    const ring = both.beside(...at)!;
    expect([ring.some(([, y]) => y < 10), ring.some(([, y]) => y > 10)]).toEqual([true, true]);
    expect(read({ tiles: [at] }).beside(...at)!.length, 'named without the wall it belongs to one side').toBeLessThan(ring.length);
    // the same place, told by the side she is on
    const middle: [number, number] = [20 * 64 + 32, 10 * 64 + 32];
    expect(both.told(...middle, [20, 9])).toEqual([]);
    expect(both.told(...middle, [20, 11])).toEqual([]);
    expect(both.told(...middle, [21, 9]).map(([, y]) => y)).toEqual([9]);
    expect(both.told(...middle, [21, 12]).at(-1)![1]).toBe(11);
    expect(read({ cut: [[36, 12]] }).beside(36, 12)!.some(([x, y]) => x === 36 && y === 12), 'an open one lies on its own side').toBe(true);

    const open: Open = (x, y, from) => both.open(landOf(down), x, y, from);
    const wall: Disc[] = Array.from({ length: 200 }, (_, i) => ({ x: 14 * 64 + i * 4, y: middle[1], r: 4 }));
    let seed = 7;
    const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    for (const [start, side] of [[[20, 9], -1], [[20, 11], 1]] as const) {
      const w = new Walker();
      let pos: readonly [number, number] = start;
      [w.x, w.y] = [start[0] * 64 + 32, start[1] * 64 + 32];
      let on = 0;
      for (let leg = 0; leg < 400; leg++) {
        // back to the start when she has gone far along the wall
        if (Math.abs(w.x - middle[0]) > 96 || Math.abs(w.y - middle[1]) > 96) { [w.x, w.y] = [start[0] * 64 + 32, start[1] * 64 + 32]; pos = start; }
        const [dx, dy] = leg % 2 ? [roll(3) - 1, -side] : AROUND[roll(AROUND.length)]!;
        for (let f = 0; f < 24; f++) {
          const from = w.tile();
          const entered = w.frame([dx, dy], 1000 / 60, LIGHT_STEP_MS, open, wall);
          for (const to of [from, ...entered].some((t) => both.beside(...t)) ? both.told(w.x, w.y, pos) : entered) pos = to;
          if (w.tile().join(',') !== at.join(',')) continue;
          on++;
          expect(Math.sign(w.y - middle[1]), `body at ${w.x.toFixed(0)},${w.y.toFixed(0)}`).toBe(side);
          expect(Math.sign(pos[1] - 10), `body at ${w.x.toFixed(0)},${w.y.toFixed(0)}, told ${pos}`).toBe(side);
        }
      }
      expect(on, 'the walk stood on the tile').toBeGreaterThan(200);
    }
  });

  test('beside a stair the two levels are two sides of a cut tile, though the stair joins them', () => {
    // west of the town's west stair, whose tiles are 17,10 (up) and 17,11 (down)
    const g = read({ cut: [[16, 10]] });
    const beside = g.beside(16, 10)!;
    expect([beside.some(([x, y]) => x === 17 && y === 10), beside.some(([x, y]) => x === 17 && y === 11)]).toEqual([true, true]);
    // hard by the upper tile, come from below: told below
    const at: [number, number] = [16 * 64 + 60, 10 * 64 + 34];
    expect(g.told(...at, [16, 11]).map(([, y]) => y).filter((y) => y < 11)).toEqual([]);
    expect(g.told(...at, [16, 9]), 'and come from above: told above').toEqual([]);
    // the steps are drawn on the upper tile: whoever walks off it sideways is below, past the wall's end
    expect(g.told(...at, [17, 10]).at(-1)).toEqual([16, 11]);
  });

  test('a cut tile that touches one side only over another cut tile is lent that side', () => {
    // 14,9 behind the shed and 14,10 under it: the town above, the field below
    const alone = read({ cut: [[14, 10]] });
    expect(alone.beside(14, 10)!.every(([, y]) => y > 9), 'the shut tile over it keeps the town from it').toBe(true);
    const two = read({ cut: [[14, 9], [14, 10]] });
    for (const at of [[14, 9], [14, 10]] as const) {
      const rows = two.beside(at[0], at[1])!.map(([, y]) => y);
      expect([rows.some((y) => y <= 9), rows.some((y) => y >= 10)], `${at}`).toEqual([true, true]);
    }
    const land = landOf(down);
    expect([two.open(land, 14, 9, [14, 10]), two.open(land, 14, 10, [14, 9])]).toEqual([true, true]);
  });
});
