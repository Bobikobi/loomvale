/**
 * The map plan's checks (DECISIONS.md, 2026-10-23): the plan block agrees with the tiles, paths wind
 * (G69), and the first night is held by the size of the land (G71), measured with the walk speed and
 * the clock as the params set them.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { type Bundle, type Tile, flightRule, isGap, makeWalkable, newState, step, stepRuleFor } from '@game/kernel';
import { validateFile } from '@game/schema';
import * as check from '../src/check';
import { HOP_STEPS, ROAD_MARGIN, checkMapPlan, exitRoads, firstDusk, firstNight, straightRuns } from '../src/mapplan';
import { loadBundle } from './helpers/world';

let bundle: Bundle;

beforeAll(() => {
  bundle = loadBundle();
});

type Map = Bundle['map'];
const withMap = (patch: Partial<Map>): Bundle => ({ ...bundle, map: { ...bundle.map, ...patch } });
const errors = (b: Bundle) => checkMapPlan(b, {}).filter((i) => i.level === 'error');

describe('the plan block in the schema', () => {
  const load = () => JSON.parse(readFileSync(new URL('../../content/core/map.json', import.meta.url), 'utf8'));

  it('is optional, and a full block validates', () => {
    const file = load();
    delete file.map.plan;
    delete file.map.levels;
    expect(validateFile(file)).toEqual([]);
    file.map.plan = {
      regions: [{ id: 'core/a-bank', purpose: 'stop', cells: [[2, 2, 4, 4]], height: 0, tags: ['meadow'], cover: { 'core/base-kit:props/reeds': 30 }, opens_by: 'wake' }],
      paths: [{ id: 'core/a-path', width: 1, via: [[2, 2], [2, 5]] }],
      routes: [{ id: 'core/a-round', who: 'Maru', hours: [5, 10], via: [[2, 2]] }],
      rests: [{ x: 2, y: 2 }],
      wakes: [{ pocket: 'core/west-bank', quest: 'core/first-pickings' }],
      exits: [{ id: 'core/a-way', at: [2, 5], to: 'core/a-bank', min_road_steps: 2200 }],
    };
    file.map.levels = file.map.ground.map((row: string) => '0'.repeat(row.length));
    expect(validateFile(file)).toEqual([]);
  });

  it('refuses a purpose outside stop and passage, a cover over 300 and a height that is not a digit', () => {
    const file = load();
    file.map.plan = { regions: [{ id: 'core/a-bank', purpose: 'scenery', cells: [[2, 2, 4, 4]], opens_by: 'wake' }] };
    expect(validateFile(file)).not.toEqual([]);
    file.map.plan = { regions: [{ id: 'core/a-bank', purpose: 'stop', cells: [[2, 2, 4, 4]], cover: { 'core/base-kit:props/reeds': 301 }, opens_by: 'wake' }] };
    expect(validateFile(file)).not.toEqual([]);
    file.map.plan = {};
    file.map.levels = file.map.ground.map((row: string) => 'a'.repeat(row.length));
    expect(validateFile(file)).not.toEqual([]);
  });
});

describe('G69: paths wind', () => {
  it('splits a chain into straight runs that share their corner tiles', () => {
    const runs = straightRuns([
      [0, 0],
      [1, 0],
      [2, 0],
      [2, 1],
      [2, 2],
      [3, 2],
    ]);
    expect(runs.map((r) => r.length)).toEqual([3, 3, 2]);
  });

  it('prints warnings and exits successfully for over-long planned and ground paths', async () => {
    const ground = bundle.map.ground.map((row, y) => (y === 3 ? `${row.slice(0, 2)}${':'.repeat(9)}${row.slice(11)}` : row));
    const legend = { ...bundle.map.legend, ':': { sprite: 'core/base-kit:tiles/path', solid: false, tag: 'path' as const } };
    const long = withMap({ ground, legend, plan: { paths: [{ id: 'core/long', width: 1, via: [[2, 3], [10, 3]] }] } });
    const report = vi.spyOn(check, 'runRepoCheck').mockReturnValue({
      files: 1,
      issues: checkMapPlan(long, {}),
      assembled: { bundle: long, issues: [], kits: {}, origin: {} },
    });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`check exited with ${code}`);
    });
    const argv = process.argv;
    try {
      process.argv = [process.execPath, 'tools/src/cli.ts', 'check'];
      await expect(import('../src/cli')).rejects.toThrow('check exited with 0');
      expect(log).toHaveBeenCalledWith(expect.stringContaining('! map.plan.paths.0: core/long: a straight run of 9 tiles from (2, 3) to (10, 3), over 8 (G69: paths wind)'));
      expect(log).toHaveBeenCalledWith(expect.stringContaining('! map.ground: a straight run of 9 path tiles from (2, 3) to (10, 3), over 8 (G69: paths wind)'));
    } finally {
      process.argv = argv;
      exit.mockRestore();
      log.mockRestore();
      report.mockRestore();
    }
  });

  it('refuses a planned path whose corners share no row or column', () => {
    const bent = withMap({ plan: { paths: [{ id: 'core/bent', width: 1, via: [[2, 3], [5, 5]] }] } });
    expect(errors(bent).some((i) => i.message.includes('share no row and no column'))).toBe(true);
  });
});

describe('the spawn pool', () => {
  it('names each wake pocket with its first task, and refuses a quest of another pocket', () => {
    const wrong = withMap({ plan: { wakes: [{ pocket: 'core/west-bank', quest: 'core/buried-axe' }] } });
    expect(errors(wrong).some((i) => i.message.includes('is not the first task of core/west-bank'))).toBe(true);
  });
});

it('warns once per plan region with a missing quest', () => {
  const region = { purpose: 'passage' as const, cells: [[0, 0, 1, 1] as [number, number, number, number]] };
  const b = withMap({ plan: { regions: [
    { ...region, id: 'core/early', opens_by: 'wake' },
    { ...region, id: 'core/known', opens_by: Object.keys(bundle.quests)[0]! },
    { ...region, id: 'core/optional' },
    { ...region, id: 'core/first', opens_by: 'core/missing' },
    { ...region, id: 'core/second', opens_by: 'core/missing' },
  ] } });
  expect(checkMapPlan(b, {}).filter((issue) => issue.where.endsWith('.opens_by'))).toEqual([
    { file: 'content/core/map.json', where: 'map.plan.regions.3.opens_by', message: 'region "core/first" names missing quest "core/missing"', level: 'warning' },
    { file: 'content/core/map.json', where: 'map.plan.regions.4.opens_by', message: 'region "core/second" names missing quest "core/missing"', level: 'warning' },
  ]);
});

it('stays silent on a missing quest that opens a region an exit leads to, and warns on any other', () => {
  const region = { purpose: 'stop' as const, cells: [[0, 0, 1, 1]] as [number, number, number, number][] };
  const regions = [
    { ...region, id: 'core/next-land', opens_by: 'core/later' },
    // the ground behind it, opened by the same quest
    { ...region, id: 'core/next-land-beyond', opens_by: 'core/later' },
    { ...region, id: 'core/here', opens_by: 'core/missing' },
  ];
  const exits = [{ id: 'core/way-out', at: [0, 0] as [number, number], to: 'core/next-land', min_road_steps: 1 }];
  const lines = (plan: Bundle['map']['plan']) =>
    checkMapPlan({ ...bundle, map: { ...bundle.map, plan } }, {}).filter((issue) => issue.where.endsWith('.opens_by')).map((issue) => issue.message);
  const here = 'region "core/here" names missing quest "core/missing"';
  expect(lines({ regions, exits })).toEqual([here]);
  // with no exit to it, the same region is told
  expect(lines({ regions })).toEqual(['region "core/next-land" names missing quest "core/later"', 'region "core/next-land-beyond" names missing quest "core/later"', here]);
});

describe('G71: the first night is held by size', () => {
  it('measures daylight from waking at noon to the first dusk with the params clock', () => {
    // tick 0 is noon; night begins at 20:00, eight game hours of a day later
    expect(firstDusk(bundle)).toBe((bundle.params.day_length_ms * 8) / 24);
  });

  it('the core valley holds every wake inside it until the first dusk, every gate open', () => {
    const walk = bundle.params.walk_step_ms;
    for (const f of firstNight(bundle)) {
      if (f.exitSteps !== null) expect(f.exitSteps * walk, f.pocket).toBeGreaterThan(f.daylightMs);
    }
    expect(errors(bundle).filter((i) => i.message.startsWith('G71'))).toEqual([]);
  });

  it('fails a map whose wake lies one step from ground of another world', () => {
    const pocket = Object.values(bundle.pockets)[0]!;
    const near = withMap({ regions: [{ id: 'elsewhere', x: pocket.wake.x, y: pocket.wake.y, w: 1, h: 1, world: 'elsewhere' }] });
    const found = errors(near).find((i) => i.message.startsWith(`G71: from the wake of ${pocket.id} `));
    expect(found, 'the wake on ground of its own world one step from the valley').toBeDefined();
    expect(found!.message).toContain('a walk of 1 steps');
  });

  describe('an exit: the road beyond the gate holds the night, never the gate', () => {
    // a corridor: the wake at x 1, the valley to x 4, the gate at x 5 (shut rubble), the road beyond to x 19
    const stitched = (worldFrom: number | null, minRoad: number): Bundle => {
      const row = (y: number) => (y === 2 ? `%${'.'.repeat(4)}%${'.'.repeat(14)}` : '%'.repeat(20));
      const map: Map = {
        ...bundle.map,
        width: 20,
        height: 5,
        ground: [0, 1, 2, 3, 4].map(row),
        levels: undefined,
        props: [],
        slots: [{ id: 'core/a-gate', kind: 'area', x: 5, y: 2, w: 1, h: 1 }],
        regions: worldFrom === null ? undefined : [{ id: 'elsewhere', x: worldFrom, y: 0, w: 20 - worldFrom, h: 5, world: 'elsewhere' }],
        plan: {
          regions: [{ id: 'core/a-wood', purpose: 'passage', cells: [[5, 0, 15, 5]], opens_by: 'core/a-quest' }],
          exits: [{ id: 'core/a-way', slot: 'core/a-gate', to: 'core/a-wood', min_road_steps: minRoad }],
        },
      };
      const pocket = Object.values(bundle.pockets)[0]!;
      return { ...bundle, map, instances: {}, pockets: { [pocket.id]: { ...pocket, wake: { x: 1, y: 2 } } } };
    };
    const g71 = (b: Bundle) => errors(b).filter((i) => i.message.startsWith('G71'));

    it('names the least road beyond: the daylight in steps less the walk to the gate, plus the margin', () => {
      const [road] = exitRoads(stitched(null, 1));
      expect(road!.gateSteps).toBe(4);
      expect(road!.needed).toBe(Math.ceil(firstDusk(bundle) / bundle.params.walk_step_ms - 4) + ROAD_MARGIN);
      expect(road!.road).toBeNull();
      expect(g71(stitched(null, road!.needed!))).toEqual([]);
      expect(g71(stitched(null, road!.needed! - 1)).map((i) => i.message).join(' / ')).toContain(`must run at least ${road!.needed} steps`);
    });

    it('fails a stitched map whose road beyond the gate is shorter than the plan asks', () => {
      const needed = exitRoads(stitched(null, 1))[0]!.needed!;
      const short = stitched(10, needed);
      expect(exitRoads(short)[0]!.road).toBe(5);
      const found = g71(short).find((i) => i.message.includes('beyond core/a-way the next region'));
      expect(found, 'a road of 5 steps where the plan asks for the night').toBeDefined();
      expect(found!.message).toContain('5 steps past the gate');
    });
  });
});

describe('G71 counts the jump as a move (DECISIONS 2026-11-22, the jump and the fall)', () => {
  // a corridor: the wake at x 1, ground to x 4, `mid` from x 5, then ground of another world from x 5 + mid.length
  const corridor = (mid: string, levels?: string[]): Bundle => {
    const row = (y: number) => (y === 2 ? `%.${'.'.repeat(3)}${mid}${'.'.repeat(10)}` : '%'.repeat(14 + mid.length));
    const width = 14 + mid.length;
    const map: Map = {
      ...bundle.map,
      width,
      height: 5,
      ground: [0, 1, 2, 3, 4].map(row),
      levels,
      props: [],
      slots: [],
      regions: [{ id: 'elsewhere', x: 5 + mid.length, y: 0, w: width - 5 - mid.length, h: 5, world: 'elsewhere' }],
      plan: undefined,
    };
    if (!levels) delete (map as { levels?: unknown }).levels;
    const pocket = Object.values(bundle.pockets)[0]!;
    return { ...bundle, map, instances: {}, pockets: { [pocket.id]: { ...pocket, wake: { x: 1, y: 2 } } } };
  };
  const out = (b: Bundle) => firstNight(b)[0]!;

  it('a stream one tile wide is a hop of two steps: the wake reaches the far world in 3 + 2 steps and G71 fails the map', () => {
    expect(HOP_STEPS).toBe(2);
    const f = out(corridor('~'));
    expect(f.exitSteps).toBe(3 + HOP_STEPS);
    expect(errors(corridor('~')).some((i) => i.message.startsWith('G71: from the wake'))).toBe(true);
  });

  it('a stream two tiles wide, a wall of rubble or of forest, and a gate are not hopped: the valley holds', () => {
    for (const mid of ['~~', '%', 'T']) expect(out(corridor(mid)).exitSteps, mid).toBeNull();
  });

  it('the climb is free in the measure, so a cliff is never a shortcut it misses: a mountain band beside the wake counts as flat ground', () => {
    const flat = corridor('.');
    const cliff = corridor('.', [0, 1, 2, 3, 4].map(() => `${'0'.repeat(5)}${'9'.repeat(10)}`));
    expect(out(cliff).exitSteps).toBe(out(flat).exitSteps);
    // and a hop does not climb past the jump's own height rule: a bank two levels up across the stream is not a landing
    const high = corridor('~', [0, 1, 2, 3, 4].map(() => `${'0'.repeat(5)}${'2'.repeat(10)}`));
    expect(out(high).exitSteps).toBeNull();
  });

  it('the shipped valley holds with the jump counted: the measure above is the one `pnpm check` runs', () => {
    for (const f of firstNight(bundle)) expect(f.exitSteps, f.pocket).toBeNull();
    expect(errors(bundle).filter((i) => i.message.startsWith('G71'))).toEqual([]);
  });

  it('from all three waking places the jump is open from the first second, and a jump on the run leaves the valley no more than a walk does', () => {
    const pockets = Object.values(bundle.pockets);
    expect(pockets).toHaveLength(3);
    // every mend made: the most ground a player ever has
    const view = { restored: Object.keys(bundle.restores), camp: [] as string[] };
    const m = bundle.map;
    const walkable = makeWalkable(bundle);
    const feet = makeWalkable(bundle, true);
    const flight = flightRule(bundle, (x, y) => feet(x, y, view));
    const walks = stepRuleFor(bundle);
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < m.width && y < m.height;
    const reach = (from: Tile, jumps: boolean): Set<string> => {
      const seen = new Set([from.join()]);
      const queue: Tile[] = [from];
      for (const [x, y] of queue) {
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const to: Tile = [x + dx, y + dy];
          if (!inside(to[0], to[1]) || seen.has(to.join())) continue;
          const step = Math.abs(dx) + Math.abs(dy) === 1 && feet(to[0], to[1], view) && walks(x, y, to[0], to[1]);
          if (!step && !(jumps && walkable(to[0], to[1], view) && flight([x, y], to).ok)) continue;
          seen.add(to.join());
          queue.push(to);
        }
      }
      return seen;
    };
    for (const { id, wake } of pockets) {
      const at: Tile = [wake.x, wake.y];
      const onFoot = reach(at, false);
      const jumping = reach(at, true);
      const edge = [...jumping].filter((k) => { const [x, y] = k.split(',').map(Number) as [number, number]; return x === 0 || y === 0 || x === m.width - 1 || y === m.height - 1; });
      expect(edge, `${id}: the map's edge`).toEqual([]);
      // what a jump adds is ground inside the valley a one-tile hop always gave (a ledge, a stone in the stream)
      expect(jumping.size, id).toBeGreaterThanOrEqual(onFoot.size);
      // and the kernel takes the first jump at once
      const started = step(bundle, newState(bundle, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
      if (!started.ok) throw new Error(started.error);
      const here = { ...started.state, player: { ...started.state.player, at, pocket: id } };
      const to = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([dx, dy]): Tile => [at[0] + dx, at[1] + dy]).find(([x, y]) => walkable(x, y, here.player) && !isGap(bundle, x, y));
      for (const tick of [1_000, 5_000, 20_000, 40_000]) expect(step(bundle, here, { t: 'jump', at: to! }, tick).ok, `${id} at ${tick} ms`).toBe(true);
    }
  });
});
