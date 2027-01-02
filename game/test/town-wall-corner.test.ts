/**
 * The town wall's west corner, where the ground outside (12,8) and inside (13,8) once lay side by side, one level apart: no step went up or down there, and a jump did. The map shuts 13,8 and
 * the wall's own line runs through it, so the ground on both sides is still stood on and nothing goes from one to the other. 14,7, before the notice board, is open in its place: Maru's
 * door is come to by it. (DECISIONS 2026-12-27.) Maru stands on 13,8 itself, inside the wall; 12,7, where he stood outside it, is shut (DECISIONS 2027-01-02).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { type Bundle, type Tile, adaptState, flightRule, jumpRule, makeWalkable, newState, npcTile, step, stepRuleFor, walkDistance } from '@game/kernel';
import { describe, expect, test } from 'vitest';

import { loadBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { type FlightGround, hopLanding, planFlight } from '../src/flight';
import { wayIn } from '../src/home-hours';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { type BlocksFile, insidePolygon, landDiscs, standingBlocks } from '../src/painted-blocks';
import { LIGHT_STEP_MS } from '../src/route-run';
import { besideOf } from '../src/townsfolk';
import { ART_PX, type Open, SOLE_DRAWN, Walker, boxFree, canEnter } from '../src/walking';

const b: Bundle = loadBundle();
const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
if (!started.ok) throw new Error(started.error);
const state = { ...started.state, player: { ...started.state.player, restored: ['core/old-bridge'] } };
const walkable = makeWalkable(b, true);
const open = (x: number, y: number): boolean => walkable(x, y, state.player);
const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
const ground = bodyGroundOf(b, walkable);
const walk: Open = (x, y, from) => ground.open(land, x, y, from);
const blocks = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'painted', 'valley-v1.blocks.json'), 'utf8')) as BlocksFile;
const discs = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks, state.player.restored));
/** the wall's three lines, in world art px where a body's own point stands on them, without the short legs up the end posts at the stairs: those are walked round inside the town */
const walls = [['town-wall-west', 0, 1], ['town-wall-mid', 1, 1], ['town-wall-east', 1, 0]].map(([id, first, last]) => {
  const { pts } = blocks.lines.find((l) => l.id === id)!;
  return pts.slice(first as number, pts.length - (last as number)).map(([x, y]): [number, number] => [x + 64, y + 64 * (1 + PAINTED_TOP_ROWS) - 32]);
});
const turn = (p: readonly number[], q: readonly number[], r: readonly number[]): number => Math.sign((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!));
/** whether the way from p to q goes over the wall */
const over = (p: readonly number[], q: readonly number[]): boolean =>
  walls.some((wall) => wall.slice(1).some((to, i) => turn(p, q, wall[i]!) !== turn(p, q, to) && turn(wall[i]!, to, p) !== turn(wall[i]!, to, q)));

/** the two stairs: the way between the end posts of two lines, foot to foot */
const gaps = [0, 1].map((i) => [walls[i]!.at(-1)!, walls[i + 1]![0]!] as const);
/** the town inside its wall and its two stairs, as far up as the wall goes */
const inTown = (p: readonly number[]): boolean => insidePolygon(p[0]!, p[1]!, walls.flat());
const byGap = (p: readonly number[], q: readonly number[]): boolean => gaps.some(([a, z]) => turn(p, q, a) !== turn(p, q, z) && turn(a, z, p) !== turn(a, z, q));

/** the tiles she can be told on while she stands at a place: those she is not told off at once */
const standsTold = (x: number, y: number): Tile[] => {
  const on: Tile = [Math.floor(x / ART_PX), Math.floor(y / ART_PX)];
  return (ground.beside(on[0], on[1]) ?? [on]).map((t): Tile => [t[0], t[1]]).filter((t) => ground.told(x, y, t).length === 0);
};

const OUT: readonly Tile[] = [[11, 6], [12, 6], [11, 7], [11, 8], [12, 8], [11, 9], [12, 9], [11, 10]];
const IN: readonly Tile[] = [[13, 7], [14, 7], [15, 7], [14, 8], [15, 8], [15, 9], [16, 9]];
const has = (all: readonly Tile[], t: readonly number[]): boolean => all.some(([x, y]) => x === t[0] && y === t[1]);

describe('the town wall at its west corner', () => {
  test('a new player comes to the wall, to the square and to his door by the ways and the lengths they always had', () => {
    const wake: Tile = [6, 12];
    expect(walkDistance(b, state, wake, [11, 7], 60)).toBe(10);
    expect(walkDistance(b, state, wake, [12, 8], 60)).toBe(10);
    expect(walkDistance(b, state, wake, [17, 7], 60)).toBe(20);
    expect(walkDistance(b, state, wake, [13, 7], 60), 'his door, round by the stair').toBe(22);
    // the town's square comes before him in the opening: from there he is three steps away, and no longer round by the stair
    expect(walkDistance(b, state, [17, 7], [14, 7], 60)).toBe(3);
  });

  test('Maru answers from the tile before him, and not from two away', () => {
    const asked = (quest: string, at: Tile, quests: Record<string, 'done'>): string => {
      const r = step(b, { ...state, player: { ...state.player, at, quests } }, { t: 'accept', quest, at }, 0);
      return r.ok ? '' : r.error;
    };
    // whatever he asks first is done, so only the distance is left to refuse
    const his = Object.values(b.quests).filter((q) => q.giver === 'core/elder');
    const ready = (q: (typeof his)[number]): Record<string, 'done'> => Object.fromEntries((q.requires ?? []).map((id) => [id, 'done'] as const));
    const said = (at: Tile): string[] => his.map((q) => asked(q.id, at, ready(q)));
    const near = said([13, 7]);
    expect(near.filter((e) => e === '').length, near.join(' / ')).toBeGreaterThan(0);
    const far = said([15, 7]);
    for (const [i, e] of near.entries()) if (e === '') expect(far[i], his[i]!.id).toBe('That is too far away.');
  });

  test('his door is walked to by 14,8, 14,7 and 13,7, by tiles and by held keys', () => {
    expect(walkDistance(b, state, [14, 8], [13, 7], 2)).toBe(2);
    expect(open(13, 8)).toBe(false);
    const w = new Walker();
    [w.x, w.y] = [15.5 * ART_PX, 7.5 * ART_PX];
    const hold = (way: readonly [-1 | 0 | 1, -1 | 0 | 1], done: () => boolean): void => {
      for (let f = 0; f < 240 && !done(); f++) w.frame(way, 1000 / 60, LIGHT_STEP_MS, walk, discs);
      expect(done(), `${way} is stopped at ${w.x.toFixed(1)},${w.y.toFixed(1)}`).toBe(true);
    };
    // past the shed, which fills 14,8 up to its wall
    hold([-1, 0], () => w.x < 13.5 * ART_PX);
    // as far up as the shut row lets her box: the threshold of the door in 13,6
    hold([0, -1], () => w.y < 7 * ART_PX + 16);
  });

  test('a game saved on the tile that is shut now opens inside the wall', () => {
    const saved = { ...structuredClone(state), content: 'older', frame: b.map.frame };
    saved.player.at = [13, 8];
    const at = adaptState(b, saved)!.player.at;
    expect(has([[13, 7], [14, 7], [14, 8]], at), `opens on ${at}`).toBe(true);
    saved.player.at = [14, 9];
    const behind = adaptState(b, saved)!.player.at;
    expect(has([[14, 8], [13, 7], [14, 7], [15, 9], [15, 8]], behind), `opens on ${behind}`).toBe(true);
    // and one saved where he was met outside the wall stays where it is
    saved.player.at = [12, 8];
    expect(adaptState(b, saved)!.player.at).toEqual([12, 8]);
  });

  test('nothing of the map stands on the two shut tiles, and no townsperson walks over them', () => {
    const SHUT: readonly Tile[] = [[13, 8], [14, 9]];
    const on = (x: number, y: number, w = 1, h = 1): boolean => SHUT.some(([sx, sy]) => sx >= x && sx < x + w && sy >= y && sy < y + h);
    const found: string[] = [];
    // every place the map names, however deep: things, animals, stones, slots, finds. Not the frames of older maps, and not the fire that is gone
    const look = (v: unknown, path: string): void => {
      if (Array.isArray(v)) {
        if (v.length === 2 && v.every((n) => typeof n === 'number') && on(v[0] as number, v[1] as number)) found.push(path);
        v.forEach((n, i) => look(n, `${path}.${i}`));
      } else if (v && typeof v === 'object') {
        const o = v as Record<string, unknown>;
        if (typeof o.x === 'number' && typeof o.y === 'number' && on(o.x, o.y, (o.w as number | undefined) ?? 1, (o.h as number | undefined) ?? 1)) found.push(`${path} ${String(o.id)}`);
        for (const [k, n] of Object.entries(o)) if (k !== 'earlier' && k !== 'retired_fires') look(n, `${path}.${k}`);
      }
    };
    look(b.map, 'map');
    // Maru's own place is three tiles square, and the tile it names for him is 13,8: a tile nobody else can stand on
    const house = b.map.slots.findIndex((s) => s.id === 'core/elder-house');
    expect(found.filter((f) => !f.endsWith(' core/elder-house') && !f.startsWith(`map.slots.${house}.tiles.0`))).toEqual([]);
    expect(npcTile(b, 'core/elder')).toEqual([13, 8]);
    // the way home is along the row a townsperson stands on, then up to the door (`wayIn`)
    for (const { id, home } of Object.values(b.npcs)) {
      const at = npcTile(b, id);
      if (!at || !home) continue;
      const [x0, x1] = [Math.min(at[0], home.door[0]), Math.max(at[0], home.door[0])];
      const [y0, y1] = [Math.min(at[1], home.door[1]), Math.max(at[1], home.door[1])];
      const way: Tile[] = [];
      for (let x = x0; x <= x1; x++) way.push([x, at[1]]);
      for (let y = y0; y <= y1; y++) way.push([home.door[0], y]);
      expect(way.filter(([x, y]) => on(x, y) && !(x === at[0] && y === at[1])), `${id} walks home over a shut tile`).toEqual([]);
    }
  });

  test('Maru, his way home and whoever speaks to him in the town are on one side of the wall', () => {
    const [x, y] = npcTile(b, 'core/elder')!;
    const feet = [(x + 0.5) * ART_PX + besideOf(b, 'core/elder'), (y + 1) * ART_PX] as const;
    const { door } = b.npcs['core/elder']!.home!;
    expect(inTown(feet)).toBe(true);
    const way = wayIn(feet, (door[0] + 0.5) * ART_PX, (door[1] + 1) * ART_PX);
    for (const [i, p] of way.slice(1).entries()) expect(over(way[i]!, p), `leg ${i}`).toBe(false);
    // her body comes up to him from before his door and is stopped at his feet, not in him
    const w = new Walker();
    [w.x, w.y] = [feet[0], (y - 0.5) * ART_PX];
    for (let f = 0; f < 240; f++) w.frame([0, 1], 1000 / 60, LIGHT_STEP_MS, walk, discs);
    expect(w.y).toBeGreaterThan((y - 0.5) * ART_PX + 16);
    expect(w.y).toBeLessThan(feet[1] - 14);
    expect(ground.told(w.x, w.y, [13, 7]), 'she is told on his doorstep, beside him').toEqual([]);
    // down the middle of the tile she goes by his side, into the corner behind the shed, and never over the wall
    const by = new Walker();
    [by.x, by.y] = [(x + 0.5) * ART_PX, (y - 0.5) * ART_PX];
    for (let f = 0; f < 240; f++) {
      const from = [by.x, by.y];
      by.frame([0, 1], 1000 / 60, LIGHT_STEP_MS, walk, discs);
      expect(over(from, [by.x, by.y]), `over the wall at ${by.x},${by.y}`).toBe(false);
    }
    expect(inTown([by.x, by.y]), `${by.x},${by.y}`).toBe(true);
  });

  test('no step, no jump and no flight of the kernel goes from one side to the other', () => {
    const [steps, jumps, flights] = [stepRuleFor(b), jumpRule(b), flightRule(b, open)];
    for (const side of [OUT, IN]) for (const t of side) expect(open(t[0], t[1]) || (t[0] === 12 && t[1] === 7), `${t} is open`).toBe(true);
    for (const o of OUT) for (const i of IN) for (const [from, to] of [[o, i], [i, o]] as const) {
      if (Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) === 1) expect(steps(from[0], from[1], to[0], to[1]), `step ${from} to ${to}`).toBe(false);
      expect(jumps(from, to).ok, `jump ${from} to ${to}`).toBe(false);
      expect(flights(from, to).ok, `flight ${from} to ${to}`).toBe(false);
    }
  });

  test('her body walks and jumps on both sides of the wall and never crosses it, at any pace', () => {
    let seed = 11;
    const roll = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const flights = flightRule(b, open);
    const air: FlightGround['air'] = (x, y) => open(x, y) || ground.beside(x, y) !== undefined;
    let [jumped, onCut, pressed] = [0, 0, 0];
    const crossed: string[] = [];
    for (const side of [OUT, IN]) for (const start of side) for (const stepMs of [LIGHT_STEP_MS, LIGHT_STEP_MS * 2.5]) {
      const w = new Walker();
      let told: Tile = start;
      const middle = [(start[0] + 0.5) * ART_PX, (start[1] + 0.5) * ART_PX] as const;
      if (!boxFree(middle[0], middle[1], walk, discs)) continue;
      [w.x, w.y] = middle;
      for (let leg = 0; leg < 120; leg++) {
        // most legs lead at the wall
        const way: [-1 | 0 | 1, -1 | 0 | 1] = roll(3) > 0 ? [side === OUT ? 1 : -1, ([-1, 0, 1] as const)[roll(3)]!] : [([-1, 0, 1] as const)[roll(3)]!, ([-1, 0, 1] as const)[roll(3)]!];
        for (let f = 0; f < 10 + roll(30); f++) {
          const at = [w.x, w.y] as const;
          w.frame(way, 1000 / 60, stepMs, walk, discs);
          if (over(at, [w.x, w.y])) crossed.push(`walked over at ${w.x.toFixed()},${w.y.toFixed()}`);
          for (const t of ground.told(w.x, w.y, told)) told = [t[0], t[1]];
          const on: Tile = [Math.floor(w.x / ART_PX), Math.floor(w.y / ART_PX)];
          if (on[0] === 13 && on[1] === 8) onCut++;
        }
      }
    }
    // every place on a grid, pressed the eight ways out of a walk and a run and the four ways from standing: none is taken, each landing is judged
    for (let x = 11 * ART_PX; x < 17 * ART_PX; x += 6) for (let y = 6 * ART_PX; y < 11 * ART_PX; y += 6) {
      if (!boxFree(x, y, walk, discs)) continue;
      for (const told of standsTold(x, y)) for (const dx of [-1, 0, 1] as const) for (const dy of [-1, 0, 1] as const) {
        const far = Math.hypot(dx, dy);
        // of a tile the wall runs through, the tiles told on her own side
        if (!far || over([x, y], [(told[0] + 0.5) * ART_PX, (told[1] + 0.5) * ART_PX])) continue;
        const g: FlightGround = { tile: told, rule: flights, air, walk, land: open, shut: () => false, discs };
        const landed: (readonly [number, number] | undefined)[] = [LIGHT_STEP_MS, LIGHT_STEP_MS / 1.8].map((ms) => planFlight(g, [x, y], [dx / far, dy / far], ART_PX / ms, b.params.jump.air_ms)?.to);
        const hop: Tile = [told[0] + dx, told[1] + dy];
        if (far === 1 && open(hop[0], hop[1]) && jumpRule(b)(told, hop).ok) landed.push(hopLanding(g, [x, y], [dx, dy], hop));
        pressed++;
        for (const to of landed) if (to) {
          jumped++;
          if (over([x, y], to)) crossed.push(`jumped over from ${x},${y} (told on ${told}) to ${to.map((n) => n.toFixed())}`);
        }
      }
    }
    console.log(`${pressed} jumps pressed, ${jumped} landings, ${onCut} frames on the tile the wall runs through`);
    expect(crossed.slice(0, 12), `${crossed.length} crossings`).toEqual([]);
    expect(jumped).toBeGreaterThan(500);
    expect(onCut).toBeGreaterThan(50);
  }, 120_000);

  test('along the whole wall no jump of the kernel or of her body comes down on the other side but over a stair', () => {
    // the tile that joins the two levels; the drawn steps lie on it and on the one above it
    const STAIRS: readonly Tile[] = [[17, 11], [23, 11]];
    const steps = stepRuleFor(b);
    const flood = (from: Tile): Set<string> => {
      const seen = new Set<string>();
      const queue: Tile[] = [from];
      while (queue.length) {
        const [x, y] = queue.pop()!;
        if (seen.has(`${x},${y}`) || has(STAIRS, [x, y])) continue;
        seen.add(`${x},${y}`);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (open(x + dx, y + dy) && steps(x, y, x + dx, y + dy)) queue.push([x + dx, y + dy]);
      }
      return seen;
    };
    const [town, field] = [flood([17, 7]), flood([6, 12])];
    expect([town.size, [...town].filter((t) => field.has(t))], 'with the stairs taken off the town is shut').toEqual([town.size, []]);
    expect(town.size).toBeGreaterThan(25);
    expect(town.size).toBeLessThan(60);
    const side = (t: Tile): 'town' | 'field' | undefined => (town.has(t.join()) ? 'town' : field.has(t.join()) ? 'field' : undefined);
    const tiles = (all: ReadonlySet<string>): Tile[] => [...all].map((k) => k.split(',').map(Number) as unknown as Tile);
    const other = { town: tiles(field), field: tiles(town) };
    const close = (t: Tile, far: number): boolean => {
      const own = side(t);
      return own !== undefined && other[own].some(([x, y]) => Math.max(Math.abs(x - t[0]), Math.abs(y - t[1])) <= far);
    };
    const flights = flightRule(b, open);
    const jumps = jumpRule(b);
    let crossed: string[] = [];
    // the kernel, from tile to tile: a way over the wall is one that needs no stair
    const offStair = flightRule(b, (x, y) => open(x, y) && !has(STAIRS, [x, y]));
    let pairs = 0;
    for (const t of [...tiles(town), ...tiles(field)]) if (close(t, 3)) for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      const to: Tile = [t[0] + dx, t[1] + dy];
      if (!side(to) || side(to) === side(t)) continue;
      pairs++;
      if (jumps(t, to).ok || offStair(t, to).ok) crossed.push(`the kernel jumps from ${t} to ${to}`);
    }
    // her body, from every place on a grid within two tiles of the wall, held the eight ways at a walk and at a run, and pressed the four ways from standing
    const air: FlightGround['air'] = (x, y) => open(x, y) || ground.beside(x, y) !== undefined;
    let landings = 0;
    const scan = (feet: typeof discs, rows: readonly [number, number], columns: readonly [number, number]): void => {
      for (let ty = rows[0]; ty < rows[1]; ty++) for (let tx = columns[0]; tx < columns[1]; tx++) {
        if (!(ground.beside(tx, ty) ?? [[tx, ty] as const]).some(([ax, ay]) => close([ax, ay], 3)) || !(open(tx, ty) || ground.beside(tx, ty))) continue;
        for (let x = tx * ART_PX + 4; x < (tx + 1) * ART_PX; x += 8) for (let y = ty * ART_PX + 4; y < (ty + 1) * ART_PX; y += 8) {
          if (!boxFree(x, y, walk, feet)) continue;
          for (const told of standsTold(x, y)) {
            if (over([x, y], [(told[0] + 0.5) * ART_PX, (told[1] + 0.5) * ART_PX])) continue;
            const g: FlightGround = { tile: told, rule: flights, air, walk, land: open, shut: () => false, discs: feet };
            const judge = (to: readonly [number, number] | undefined): void => {
              if (!to) return;
              landings++;
              const past = over([x, y], to) || (inTown([x, y]) !== inTown(to) && !byGap([x, y], to));
              if (past) crossed.push(`from ${x},${y} (told on ${told}) to ${to.map((n) => n.toFixed())}`);
            };
            for (const [dx, dy] of [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const) {
              const far = Math.hypot(dx, dy);
              for (const ms of [LIGHT_STEP_MS, LIGHT_STEP_MS / 1.8]) judge(planFlight(g, [x, y], [dx / far, dy / far], ART_PX / ms, b.params.jump.air_ms)?.to);
              const hop: Tile = [told[0] + dx, told[1] + dy];
              if (far === 1 && open(hop[0], hop[1]) && jumps(told, hop).ok) judge(hopLanding(g, [x, y], [dx, dy], hop));
            }
          }
        }
      }
    };
    scan(discs, [5, 15], [9, 31]);
    console.log(`${pairs} pairs of tiles over the wall, ${landings} landings`);
    expect(crossed.slice(0, 12), `${crossed.length} crossings`).toEqual([]);
    expect(landings).toBeGreaterThan(5000);
    // the bad case: with the wall's mark off its feet, she jumps over it beside each stair, where the stair joins the two levels for the kernel
    crossed = [];
    scan(discs.map(({ high: _, ...d }) => d), [9, 12], [15, 26]);
    const from = new Set(crossed.map((c) => Math.floor(Number(/^from (\d+),/.exec(c)![1]) / ART_PX)));
    console.log(`without the mark: ${crossed.length} crossings, from the columns ${[...from].join(' ')}`);
    expect([...from].filter((x) => [16, 18, 22, 24].includes(x)).length).toBeGreaterThan(0);
    // 86.8 s on GitHub's machine (27.12, 792f9013d), and its machines differ
  }, 300_000);

  test('a jump at the wall comes down on her own side of it', () => {
    const flights = flightRule(b, open);
    const air: FlightGround['air'] = (x, y) => open(x, y) || ground.beside(x, y) !== undefined;
    // below the wall beside the west stair, held up at a walk from every distance: there is room for a short one before it, and that is the one she makes
    let made = 0;
    for (let y = 11 * ART_PX; y < 13 * ART_PX; y += 4) {
      const from = [16.4 * ART_PX, y] as const;
      if (!boxFree(from[0], from[1], walk, discs)) continue;
      const on: Tile = [16, Math.floor(y / ART_PX)];
      const to = planFlight({ tile: on, rule: flights, air, walk, land: open, shut: () => false, discs }, from, [0, -1], ART_PX / LIGHT_STEP_MS, b.params.jump.air_ms)?.to;
      if (!to) continue;
      made++;
      expect(over(from, to), `from ${y} to ${to}`).toBe(false);
    }
    expect(made).toBeGreaterThan(8);
  });

  test('Maru, Pell at the stall and both doors of the town are still come to on foot', () => {
    // where her body gets to from the square and from the way in, in 8 px steps, and the tiles she is told on there
    const GRID = 8;
    const queue: [number, number][] = [[17.5 * ART_PX, 8.5 * ART_PX], [12.5 * ART_PX, 8.5 * ART_PX]];
    const seen = new Set(queue.map(String));
    const stood = new Map<string, number>();
    for (const [x, y] of queue) {
      for (const t of standsTold(x, y)) stood.set(String(t), Math.min(stood.get(String(t)) ?? Infinity, y - t[1] * ART_PX));
      for (const [dx, dy] of [[GRID, 0], [-GRID, 0], [0, GRID], [0, -GRID]] as const) {
        const at: [number, number] = [x + dx, y + dy];
        if (at[0] < 9 * ART_PX || at[0] > 30 * ART_PX || at[1] < 5 * ART_PX || at[1] > 13 * ART_PX || seen.has(String(at)) || !boxFree(at[0], at[1], walk, discs)) continue;
        seen.add(String(at));
        queue.push(at);
      }
    }
    const inIt = ([x, y]: readonly [number, number]): boolean => x >= 11 && x <= 28 && y >= 5 && y <= 11;
    const missed: string[] = [];
    const people: string[] = [];
    // Pell's door, in the shop's front (18,6); the homes' doors are read from the townspeople
    const doors: (readonly [number, number])[] = [[18, 6]];
    let coreDoors = doors.length;
    for (const { id, home } of Object.values(b.npcs)) {
      const at = npcTile(b, id);
      if (at && inIt(at)) {
        people.push(id);
        if (![[0, 1], [1, 0], [-1, 0], [0, -1]].some(([dx, dy]) => stood.has(String([at[0] + dx!, at[1] + dy!])))) missed.push(`${id} at ${at}`);
      }
      if (home && inIt(home.door as [number, number])) {
        doors.push([home.door[0], home.door[1]]);
        if (id.startsWith('core/')) coreDoors++;
      }
    }
    // up to the threshold: her box touches the door's own tile
    for (const [x, y] of doors) if ((stood.get(String([x, y + 1])) ?? Infinity) > GRID + 8) missed.push(`the door at ${x},${y}`);
    console.log(`${people.join(', ')} and ${doors.length} doors in the town, ${seen.size} places stood on`);
    expect(missed).toEqual([]);
    // Count the core town so contributors can add people and homes while every route is still checked.
    expect(people.filter((id) => id.startsWith('core/'))).toHaveLength(2);
    expect(coreDoors).toBe(2);
  });

  test('nobody walks into Maru: his tile is her body\'s ground, and his feet hold her on every side, a sole\'s width off his figure', () => {
    // his place as it is drawn: a figure 26 px wide, its soles at the tile's lower edge
    const at = npcTile(b, 'core/elder')!;
    const [cx, sole] = [(at[0] + 0.5) * ART_PX + besideOf(b, 'core/elder'), (at[1] + 1) * ART_PX];
    const inHim = (x: number, y: number): boolean => Math.abs(x - cx) < 13 && Math.abs(y + SOLE_DRAWN - sole) < 8;
    const learnt = new Walker() as unknown as { outline: unknown };
    const reached: string[] = [];
    let walks = 0;
    for (let x = cx - 96; x <= cx + 32; x += 6) for (let y = sole - 128; y <= sole + 64; y += 6) {
      if (!boxFree(x, y, walk, discs)) continue;
      if (inHim(x, y)) reached.push(`stands at ${x},${y}`);
      for (const dir of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const) {
        const w = new Walker();
        // the outline of the feet is learnt once for all these bodies
        (w as unknown as { outline: unknown }).outline = learnt.outline;
        [w.x, w.y] = [x, y];
        walks++;
        for (let f = 0; f < 30; f++) {
          w.frame(dir, 1000 / 60, LIGHT_STEP_MS, walk, discs);
          if (inHim(w.x, w.y)) { reached.push(`${dir} from ${x},${y}`); break; }
        }
      }
    }
    expect(reached.slice(0, 8), `${reached.length} of ${walks}`).toEqual([]);
    expect(walks).toBeGreaterThan(500);
    // below him behind the bush, at his side, and in the corner between the bush and the wall, her soles beside the stones: places she stands at
    for (const [x, y] of [[12.44, 7.88], [12.21, 7.25], [12.44, 8.08]] as const) expect(boxFree(x * ART_PX, y * ART_PX, walk, discs), `${x},${y}`).toBe(true);
    const open12 = walk(at[0], at[1], [at[0], at[1] - 1]);
    expect(open12, 'the test can fail: his tile itself is walked on').toBe(true);
  }, 120_000);

  test('no line but those of the town wall refuses a jump', () => {
    expect(blocks.lines.filter((l) => 'jump' in l).map((l) => [l.id, l.jump])).toEqual(['town-wall-west', 'town-wall-west-side', 'town-wall-mid', 'town-wall-east', 'town-wall-east-side'].map((id) => [id, false]));
    expect(discs.some((d) => d.high)).toBe(true);
  });
});
