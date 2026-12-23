/**
 * The way from the wake to the camp over the painted valley's trunks (public #1019). The tile planner sees tiles; the walk uses a tile box and a round foot against one disc per trunk (trunk-discs.test.ts). A road the planner offers must be one the box can walk, so this searches the box's own
 * positions (4 art px apart) over the real scene's discs and the real tile rule (`canEnter`, ready bushes included) and asks that the camp's fire be reached from the wake tile.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type State, type Tile, makeWalkable, newState, step } from '@game/kernel';
import { beforeAll, describe, expect, test } from 'vitest';

import { routeLength } from '../e2e/walk';
import { type BlocksFile, blockFeet } from '../src/painted-blocks';
import type { GameSession } from '../src/session-surface';
import { STEP_MS } from '../src/config';
import { ART_PX, BODY_BOX, type Disc, type Open, Walker, boxFree, boxRoute, canEnter, trunkDiscsOf } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

const here = dirname(fileURLToPath(import.meta.url));
const LAND = join(here, '..', 'public', 'painted', 'valley-v1');
/** The base-mode land's tile origin in the valley's own tiles (painted-presence baseOf; the e2e reads x0 = y0 = 1). */
const ORIGIN = 1;
const GRID = 8;

let bundle: ReturnType<typeof loadBundle>;

beforeAll(() => {
  bundle = loadBundle();
});

function discs(): Disc[] {
  const scene = JSON.parse(readFileSync(join(LAND, 'scene.json'), 'utf8')) as { feet: [number, number, number][] };
  const woods = JSON.parse(readFileSync(join(LAND, 'woods.json'), 'utf8')) as { trees: { x: number; y: number; r: number }[] };
  return /* the woods' own list, painted-woods woodsFeet */ trunkDiscsOf([...scene.feet, ...woods.trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r])], ORIGIN, ORIGIN);
}

/** The tile rule as a scene hands it to the body, on the real valley after the e2e's mend of the bridge. */
function rig(): { open: Open; start: [number, number] } {
  const b = bundle;
  const started = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!started.ok) throw new Error(started.error);
  // the e2e mends the bridge off the clock before the walk; the tile rule reads the mend from the player's list
  const state: State = { ...started.state, player: { ...started.state.player, restored: [...started.state.player.restored, 'core/old-bridge'] } };
  const walkable = makeWalkable(b);
  const nodeAt = new Map<string, string>();
  for (const [id, inst] of Object.entries(b.instances)) nodeAt.set(`${inst.x},${inst.y}`, id);
  const session = { pos: [0, 0] as [number, number], tick: 0, state } as Pick<GameSession, 'pos' | 'tick' | 'state'>;
  const open: Open = (x, y, from) => canEnter(b, walkable, nodeAt, session, x, y, from);
  return { open, start: [state.player.at[0], state.player.at[1]] };
}

const middle = (t: Tile): [number, number] => [t[0] * ART_PX + ART_PX / 2, t[1] * ART_PX + ART_PX / 2];

/** Every 2 art px along a run of the route is a place the box may stand: the route is walkable, not only its corners. */
function walkable(route: { x: number; y: number }[], from: readonly [number, number], free: (x: number, y: number) => boolean): boolean {
  let [x, y] = from;
  for (const p of route) {
    const n = Math.max(1, Math.ceil(Math.hypot(p.x - x, p.y - y) / 2));
    for (let k = 1; k <= n; k++) if (!free(x + ((p.x - x) * k) / n, y + ((p.y - y) * k) / n)) return false;
    [x, y] = [p.x, p.y];
  }
  return true;
}


import { writeFileSync } from 'node:fs';
describe('probe', () => {
  test('flood', () => {
    const { open, start } = rig();
    const b = bundle;
    const blocks = JSON.parse(readFileSync(join(LAND, 'blocks.json'), 'utf8')) as BlocksFile;
    const wood = discs();
    const walls = trunkDiscsOf(blockFeet(blocks), ORIGIN, ORIGIN);
    const W = b.map.terrain ? 60 : 60, H = 45;
    const taken: Open = (() => {
      const st = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0) as { state: State };
      const state: State = { ...st.state, player: { ...st.state.player, restored: ['core/old-bridge'] }, nodes: Object.fromEntries(Object.keys(b.instances).map((id) => [id, { readyAt: Infinity, draws: 0 }])) as never };
      const w = makeWalkable(b); const nodeAt = new Map<string, string>();
      for (const [id, inst] of Object.entries(b.instances)) nodeAt.set(`${inst.x},${inst.y}`, id);
      const session = { pos: [0, 0] as [number, number], tick: 0, state } as Pick<GameSession, 'pos' | 'tick' | 'state'>;
      return (x, y, from) => canEnter(b, w, nodeAt, session, x, y, from);
    })();
    const G = 8;
    const flood = (from: [number, number], op: Open, all: Disc[]) => {
      const bucket = new Map<string, Disc[]>();
      for (const d of all) for (let y = Math.floor((d.y - 60) / 64); y <= Math.floor((d.y + 60) / 64); y++) for (let x = Math.floor((d.x - 60) / 64); x <= Math.floor((d.x + 60) / 64); x++) { const k = `${x},${y}`; (bucket.get(k) ?? bucket.set(k, []).get(k)!).push(d); }
      const near = (x: number, y: number) => bucket.get(`${Math.floor(x / 64)},${Math.floor(y / 64)}`) ?? [];
      const memo = new Map<string, boolean>();
      const edge = (x: number, y: number, f: readonly [number, number]) => { const k = `${x},${y},${f[0]},${f[1]}`; let v = memo.get(k); if (v === undefined) memo.set(k, (v = op(x, y, f as [number, number]))); return v; };
      const seen = new Map<string, number>([[`${from[0]},${from[1]}`, 0]]);
      const prev = new Map<string, string>();
      const tiles = new Map<string, string>();
      const q: [number, number][] = [from];
      for (let i = 0; i < q.length; i++) {
        const [x, y] = q[i]!; const k0 = `${x},${y}`; const t = [Math.floor(x / 64), Math.floor(y / 64)] as [number, number];
        if (!tiles.has(t.join(','))) tiles.set(t.join(','), k0);
        for (const [dx, dy] of [[G, 0], [-G, 0], [0, G], [0, -G]] as const) {
          const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
          if (seen.has(k) || nx < 0 || ny < 0 || nx > W * 64 || ny > H * 64) continue;
          const n = [Math.floor(nx / 64), Math.floor(ny / 64)] as [number, number];
          if ((n[0] !== t[0] || n[1] !== t[1]) && !edge(n[0], n[1], t)) continue;
          if (!boxFree(nx, ny, edge as Open, near(nx, ny)) || !boxFree(x + dx / 2, y + dy / 2, edge as Open, near(nx, ny))) continue;
          seen.set(k, seen.get(k0)! + G); prev.set(k, k0); q.push([nx, ny]);
        }
      }
      const px = (tile: string) => { const at = tiles.get(tile); return at === undefined ? -1 : seen.get(at)!; };
      const way = (tile: string) => { let k = tiles.get(tile); const out: string[] = []; while (k) { const [x, y] = k.split(',').map(Number); const t = `${Math.floor(x! / 64)},${Math.floor(y! / 64)}`; if (out[0] !== t) out.unshift(t); k = prev.get(k); } return out.join(' '); };
      return { tiles, px, way };
    };
    const lines: string[] = [];
    for (const [name, op] of [['plants stand', open], ['plants taken', taken]] as const) for (const [w, all] of [['with walls', [...wood, ...walls]], ['no walls', wood]] as const) {
      const f = flood([1676, 520], op, all);
      lines.push(`${name}, ${w}: tiles ${f.tiles.size}; px to 26,9 ${f.px('26,9')}; to 29,13 ${f.px('29,13')} 28,14 ${f.px('28,14')} 30,14 ${f.px('30,14')} 29,15 ${f.px('29,15')}; to the wake ${start} ${f.px(start.join(','))}; to 24,4 ${f.px('24,4')}`);
      lines.push('  way to 26,9: ' + f.way('26,9')); lines.push('  way to 28,14: ' + f.way('28,14'));
      for (let y = 2; y < 24; y++) lines.push(String(y).padStart(3) + ' ' + Array.from({ length: 26 }, (_, i) => { const x = i + 12; const r = f.tiles.has(`${x},${y}`); const o = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => op(x, y, [x + dx, y + dy])); return r ? 'o' : o ? '?' : '#'; }).join(''));
    }
    // whether the tile rule reads the tile it is entered from, on the detour's own tiles
    for (const [a, c] of [[[18, 9], [18, 10]], [[18, 10], [19, 10]], [[19, 10], [19, 11]], [[19, 11], [20, 11]], [[20, 11], [21, 11]], [[21, 11], [22, 11]], [[22, 11], [23, 11]], [[23, 11], [24, 11]], [[24, 11], [25, 11]], [[25, 11], [25, 10]], [[25, 10], [26, 10]], [[26, 10], [26, 9]], [[26, 8], [26, 9]], [[27, 8], [27, 9]], [[28, 8], [28, 9]]] as const) lines.push(`${a} to ${c}: ${open(c[0], c[1], a as never)}, plants taken ${taken(c[0], c[1], a as never)}`);
    console.log('PROBE\n' + lines.join('\n') + '\nPROBE-END');
    void writeFileSync;
  }, 200_000);
});
