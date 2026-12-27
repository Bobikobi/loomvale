// temporary: variants of the bank's line, to be removed
import { readFileSync } from 'node:fs';
import { makeWalkable, newState, step } from '@game/kernel';
import { test } from 'vitest';
import { loadCoreBundle } from '../../tools/test/helpers/world';
import { bodyGroundOf } from '../src/body-ground';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { blockFeet, landDiscs, standingBlocks } from '../src/painted-blocks';
import { walkableCell } from '../src/painted-link';
import { LIGHT_STEP_MS } from '../src/route-run';
import { type Disc, type Open, Walker, boxFree, canEnter, trunkDiscsOf } from '../src/walking';

const scene = JSON.parse(readFileSync('game/public/painted/valley-v1/scene.json', 'utf8'));
const text = readFileSync('game/painted/valley-v1.blocks.json', 'utf8');
const bodyGround = JSON.parse(readFileSync('game/src/body-ground.json', 'utf8'));
const DIRS = [['E', 1, 0], ['SE', 1, 1], ['S', 0, 1], ['SW', -1, 1], ['W', -1, 0], ['NW', -1, -1], ['N', 0, -1], ['NE', 1, -1]] as const;
const bodyTiles = new Set(bodyGround.tiles.map(([x, y]: number[]) => `${x},${y! - PAINTED_TOP_ROWS}`));
const sOpen: Open = (x, y) => walkableCell(scene.cells[y - 1]?.[x - 1]) || bodyTiles.has(`${x},${y}`);

const run = (start: readonly number[], dir: readonly [number, number], open: Open, discs: readonly Disc[], seconds: number) => {
  const w = new Walker();
  [w.x, w.y] = [start[0]!, start[1]!];
  for (let f = 0; f < seconds * 60; f++) w.frame(dir, 1000 / 60, LIGHT_STEP_MS, open, discs);
  return { x: Math.round(w.x), y: Math.round(w.y), held: (w as unknown as { held?: { stalled: boolean } }).held?.stalled === true };
};

const startsOf = (discs: readonly Disc[]): [number, number][] => {
  let seed = 20261216;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const starts: [number, number][] = [];
  while (starts.length < 150) {
    const cx = Math.floor(random() * scene.cols);
    const cy = Math.floor(random() * scene.rows);
    const x = (cx + 1) * 64 + 32;
    const y = (cy + 1) * 64 + 32;
    if (walkableCell(scene.cells[cy]?.[cx]) && boxFree(x, y, sOpen, discs)) starts.push([x, y]);
  }
  return starts;
};

const HIGH_A = [[313, 172], [345, 153], [368, 130], [388, 108], [406, 106], [446, 90], [466, 66]];
const HIGH_B = [[313, 172], [345, 150], [368, 128], [388, 108], [406, 104], [430, 90], [446, 80], [466, 62]];
const LOW: Record<string, number[][]> = {
  now: [[1, 412], [20, 406], [47, 392], [62, 360], [91, 352], [110, 320], [137, 308], [155, 272], [178, 260], [213, 246], [249, 213]],
  gentle: [[1, 412], [20, 406], [47, 392], [62, 378], [91, 354], [110, 338], [137, 312], [155, 294], [178, 272], [213, 246], [249, 213]],
  smooth: [[1, 414], [47, 398], [91, 358], [137, 314], [178, 274], [213, 246], [249, 213]],
};

test('probe', () => {
  const b = loadCoreBundle();
  const st = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0) as { state: ReturnType<typeof newState> };
  const state = { ...st.state, player: { ...st.state.player, restored: ['core/old-bridge'] } };
  const walkable = makeWalkable(b, true);
  const land: Open = (x, y, from) => canEnter(b, walkable, new Map(), { tick: 0, pos: [23, 16], state }, x, y, from, true);
  const ground = bodyGroundOf(b, walkable);
  const open: Open = (x, y, from) => ground.open(land, x, y, from);
  for (const [name, low] of Object.entries(LOW)) {
    for (const [r, high] of [[5, HIGH_A], [8, HIGH_A], [5, HIGH_B]] as const) {
      const file = JSON.parse(text);
      for (const l of file.lines) {
        if (l.id === 'west-bank-low') { l.pts = low; l.r = r; }
        if (l.id === 'west-bank-high') { l.pts = high; l.r = r; }
      }
      const id = `${name} r${r} ${high === HIGH_A ? 'A' : 'B'}`;
      const sDiscs = trunkDiscsOf([...scene.feet, ...blockFeet(file)], 1, 1);
      const legs: string[] = [];
      const starts = startsOf(sDiscs);
      for (const [dn, dx, dy] of DIRS) for (const s of starts) if (run(s, [dx, dy], sOpen, sDiscs, 8).held) legs.push(`${dn} from ${s}`);
      console.log(id, 'legs held:', legs.join('; '));
      const near = sDiscs.filter((d) => d.x < 640 && d.y < 700);
      const held = new Map<string, number>();
      for (let x = 72; x <= 528; x += 6) {
        for (let y = 24; y <= 520; y += 12) {
          // within 40 of the line's height there
          const sx = x - 64;
          const pts = sx <= 249 ? low : high;
          let ly: number | undefined;
          for (let i = 0; i + 1 < pts.length; i++) if (sx >= pts[i]![0]! && sx <= pts[i + 1]![0]!) ly = pts[i]![1]! + (pts[i + 1]![1]! - pts[i]![1]!) * (sx - pts[i]![0]!) / (pts[i + 1]![0]! - pts[i]![0]!);
          if (ly === undefined || Math.abs(y - 32 - ly) > 36 || !boxFree(x, y, sOpen, near)) continue;
          for (const [dn, dx, dy] of DIRS) {
            const e = run([x, y], [dx, dy], sOpen, near, 3);
            if (e.held && e.x < 540 && e.y < 480) held.set(`${dn}@${Math.round(e.x / 6) * 6},${Math.round(e.y / 6) * 6}`, (held.get(`${dn}@${Math.round(e.x / 6) * 6},${Math.round(e.y / 6) * 6}`) ?? 0) + 1);
          }
        }
      }
      console.log(id, 'bank held:', held.size, [...held].sort((p, q) => q[1] - p[1]).slice(0, 14).map(([k, n]) => `${k} x${n}`).join(' ; '));
      const discs = landDiscs(1, 1 + PAINTED_TOP_ROWS)(standingBlocks(file, state.player.restored)!, [scene, () => scene.feet]);
      const faces = landDiscs(1, 1 + PAINTED_TOP_ROWS)(undefined, [scene, () => scene.feet.filter(([, , rr]: number[]) => rr! < 1)]);
      const free = (x: number, y: number) => boxFree(x, y, open, discs.filter((d) => Math.abs(d.x - x) < 64 && Math.abs(d.y - y) < 64));
      const out: string[] = [];
      for (const [tx, ty, dy] of [[2, 12, -1], [4, 11, -1], [6, 10, -1], [7, 8, -1], [2, 9, 1], [3, 8, 1], [4, 8, 1], [6, 7, 1]]) {
        let [x, y] = [tx! * 64 + 32, ty! * 64 + 32];
        if (!free(x, y)) { out.push(`${tx},${ty} not free`); continue; }
        for (let i = 0; i < 400 && free(x, y + dy!); i++) y += dy!;
        out.push(`${tx},${ty} ${Math.min(...faces.map((d) => Math.max(0, Math.hypot(d.x - x, d.y - y) - d.r))).toFixed(0)}`);
      }
      console.log(id, 'gaps:', out.join(' | '));
    }
  }
}, 900_000);
