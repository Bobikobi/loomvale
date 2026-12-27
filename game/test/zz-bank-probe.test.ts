import { test } from 'vitest';
// One-off geometry probe of the west bank on a saved scene.json: tsx .scratch/probe/probe.ts [blocks.json]
import { readFileSync } from 'node:fs';
import { makeWalkable, newState, step } from '@game/kernel';
import { loadCoreBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { STEP_MS } from '../src/config';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { landDiscs, standingBlocks, blockFeet } from '../src/painted-blocks';
import { walkableCell } from '../src/painted-link';
import { LIGHT_STEP_MS } from '../src/route-run';
import { type Disc, type Open, Walker, boxFree, canEnter, trunkDiscsOf } from '../src/walking';

const scene = JSON.parse(readFileSync('game/public/painted/valley-v1/scene.json', 'utf8'));
const file = JSON.parse(readFileSync('game/painted/valley-v1.blocks.json', 'utf8'));
const bodyGround = JSON.parse(readFileSync('game/src/body-ground.json', 'utf8'));

test('probe', () => {
const blocks = file;
// as walk-snags.test.ts (its own coordinates: no top rows)
const bodyTiles = new Set(bodyGround.tiles.map(([x, y]: number[]) => `${x},${y! - PAINTED_TOP_ROWS}`));
const sOpen: Open = (x, y) => walkableCell(scene.cells[y - 1]?.[x - 1]) || bodyTiles.has(`${x},${y}`);
const sDiscs = trunkDiscsOf([...scene.feet, ...blockFeet(blocks)], 1, 1);
const run = (start: number[], dir: [number, number], open: Open, discs: readonly Disc[], seconds: number, stepMs = LIGHT_STEP_MS) => {
  const w = new Walker();
  [w.x, w.y] = [start[0]!, start[1]!];
  for (let f = 0; f < seconds * 60; f++) w.frame(dir, 1000 / 60, stepMs, open, discs);
  return { x: Math.round(w.x), y: Math.round(w.y), held: (w as any).held?.stalled === true };
};
for (const s of [[288, 672], [288, 864]]) console.log('snag N from', s, JSON.stringify(run(s, [0, -1], sOpen, sDiscs, 8)));
const near = sDiscs.filter((d) => d.x < 640 && d.y < 700);
const held: string[] = [];
for (const stepMs of [LIGHT_STEP_MS, STEP_MS]) {
  for (let x = 70; x <= 520; x += 3) {
    for (const [name, dy] of [['N', -1], ['S', 1]] as const) {
      let y = dy < 0 ? 620 : 20;
      while (y < 660 && !boxFree(x, y, sOpen, near)) y += 4;
      if (!boxFree(x, y, sOpen, near)) continue;
      const r = run([x, y], [0, dy], sOpen, near, 8, stepMs);
      if (r.held) held.push(`${name} x${x} -> ${r.x},${r.y}`);
    }
  }
}
console.log('held over the bank:', held.length, held.join(' ; '));

// as west-bank.test.ts
const b = loadCoreBundle();
const st = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0) as any;
const state = { ...st.state, player: { ...st.state.player, restored: ['core/old-bridge'] } };
const walkable = makeWalkable(b, true);
const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
const ground = bodyGroundOf(b, walkable);
const discs = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(blocks, state.player.restored)!, [scene, () => scene.feet]);
const faces = landDiscs(1, 1 + PAINTED_TOP_ROWS)(undefined, [scene, () => scene.feet.filter(([, , r]: number[]) => r! < 1)]);
const open: Open = (x, y, from) => ground.open(land, x, y, from);
const free = (x: number, y: number) => boxFree(x, y, open, discs.filter((d) => Math.abs(d.x - x) < 64 && Math.abs(d.y - y) < 64));
const out: string[] = [];
for (const [tx, ty, dy] of [[2, 12, -1], [4, 11, -1], [6, 10, -1], [7, 8, -1], [1, 12, -1], [2, 9, 1], [3, 8, 1], [4, 8, 1], [6, 7, 1]]) {
  let [x, y] = [tx! * 64 + 32, ty! * 64 + 32];
  if (!free(x, y)) { out.push(`${tx},${ty} not free`); continue; }
  for (let i = 0; i < 400 && free(x, y + dy!); i++) y += dy!;
  const gap = Math.min(...faces.map((d) => Math.max(0, Math.hypot(d.x - x, d.y - y) - d.r)));
  out.push(`${tx},${ty} ${dy! < 0 ? 'up' : 'down'} ${gap.toFixed(0)} @${x},${y}`);
}
console.log(out.join(' | '));
// NW leg of walk-snags, the sand past the bank's end, told() on neither side
console.log('NW from 480,800', JSON.stringify(run([480, 800], [-1, -1], sOpen, sDiscs, 8)));
for (const p of [[502, 540], [502, 520], [502, 500], [496, 540]]) console.log('sand', p, 'free', free(p[0]!, p[1]!), 'discs', JSON.stringify(discs.filter((d) => Math.hypot(d.x - p[0]!, d.y - p[1]!) < 30).slice(0, 4).map((d) => [d.x, d.y, d.r])), 'box', [[-14, -8], [14, -8], [-14, 8], [14, 8]].map(([dx, dy]) => { const t = [Math.floor((p[0]! + dx!) / 64), Math.floor((p[1]! + dy!) / 64)] as [number, number]; return `${t}:${open(t[0], t[1], t)}`; }).join(' '));
const every = Array.from({ length: b.map.width * b.map.height }, (_, i): [number, number] => [i % b.map.width, Math.floor(i / b.map.width)]);
const times: [number, string][] = [];
for (const [x, y] of bodyGround.cut as [number, number][]) for (const at of every.filter(([ax, ay]) => walkable(ax, ay, state.player) && Math.max(Math.abs(ax - x), Math.abs(ay - y)) === 3)) {
  const t = performance.now();
  for (let i = 0; i < 20; i++) ground.told(x * 64 + 32, y * 64 + 32, at);
  times.push([(performance.now() - t) / 20, `${x},${y} from ${at}`]);
}
times.sort((a, c) => c[0] - a[0]);
console.log('told worst', times.slice(0, 6).map(([ms, n]) => `${ms.toFixed(3)} ${n}`).join(' | '));

}, 600_000);
