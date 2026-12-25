import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { makeWalkable, newState, step } from '@game/kernel';
import { CONTENT_DIR } from '../../tools/src/load';
import { readPng } from '../../tools/src/pngcache';
import { loadBundle } from '../../tools/test/helpers/world';
import { type Foot, footOf, kitFeetOf } from '../src/kit-feet';
import { type BlockLine, type BlocksFile, blockFeet, standingBlocks } from '../src/painted-blocks';
import { type Disc, type Open, Walker, boxFree, canEnter, trunkDiscsOf } from '../src/walking';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..');
const J = (p: string) => JSON.parse(readFileSync(join(GAME, p), 'utf8'));
const scene = J('public/painted/valley-v1/scene.json');
const blocks = J('painted/valley-v1.blocks.json') as BlocksFile;
const trees = J('painted/valley-v1.woods.json').trees.map((t: { x: number; y: number; r: number }) => [t.x, t.y - 1, t.r]);
const FEET = J('painted/valley-v1.rests.json').feet as string[];
const b = loadBundle();
const read = (ref: string): Foot | undefined => {
  const info = b.sprites[ref]!; const [, creator, , ...file] = info.url.split('/');
  const png = readPng(join(CONTENT_DIR, 'kit', creator!, ...file));
  const data = new Uint8Array(info.w * info.h * 4);
  for (let y = 0; y < info.h; y++) data.set(png.data.subarray(y * png.width * 4, (y * png.width + info.w) * 4), y * info.w * 4);
  return footOf(data, info.w, info.h, 4 / info.density!);
};
const L = (pts: [number, number][]): BlockLine => ({ id: 'cand', kind: 'shut ground', height: 2, why: '', pts }) as BlockLine;
const CANDS: [string, BlockLine[]][] = [
  ['none', []],
  ['H', [L([[1256, 668], [1300, 684], [1322, 682]])]], ['I', [L([[1256, 668], [1300, 684], [1325, 684]])]], ['J', [L([[1246, 666], [1300, 688], [1325, 684]])]], ['K', [L([[1256, 668], [1296, 682], [1308, 690], [1325, 684]])]],
];
test('rig', () => {
  const st = step(b, newState(b, 6), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0); if (!st.ok) throw new Error(st.error);
  const out: string[] = [];
  for (const restored of [[], ['core/arch-way']] as string[][]) {
    const state = { ...st.state, player: { ...st.state.player, restored } };
    const walk = makeWalkable(b, true); const s = { tick: 0, pos: [23, 11], state } as never;
    const open: Open = (x, y, from) => canEnter(b, walk, new Map(), s, x, y, from, true);
    const lands = CANDS.map(([, more]) => {
      const discs = kitFeetOf(b, read, {}, FEET)({ tick: 0, state } as never, trunkDiscsOf([...scene.feet, ...trees, ...blockFeet(standingBlocks({ ...blocks, lines: [...blocks.lines, ...more] }, restored)!)] as never, 1, 1)) as Disc[];
      const near = discs.filter((d) => d.x > 1000 && d.x < 1900 && d.y > 400 && d.y < 1100);
      const w = new Walker() as never as { outline: unknown; learn(d: readonly Disc[]): void }; w.learn(near);
      return { near, outline: w.outline };
    });
    if (!restored.length) out.push(`NOOK post discs ${JSON.stringify(lands[0]!.near.filter((d) => d.front !== undefined && d.x > 1330 && d.x < 1480 && d.y > 690 && d.y < 760).map((d) => [d.x, d.y, d.r].map((v) => +v.toFixed(1))))}`);
    const cells = lands.map((l) => { const seen = new Set<string>(['1180,720']); const q: [number, number][] = [[1180, 720]]; for (let h = 0; h < q.length; h++) { const [x, y] = q[h]!; for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) { const k = `${x + dx},${y + dy}`; if (seen.has(k) || x + dx < 1090 || x + dx > 1800 || y + dy < 450 || y + dy > 1050 || !boxFree(x + dx, y + dy, open, l.near)) continue; seen.add(k); q.push([x + dx, y + dy]); } } let shutIn = 0; const at: string[] = []; for (let x = 1290; x <= 1420; x += 2) for (let y = 690; y <= 760; y += 2) if (!seen.has(`${x},${y}`) && boxFree(x, y, open, l.near)) { shutIn++; if (at.length < 4) at.push(`${x},${y}`); } return { seen, shutIn, at }; });
    cells.forEach((c, k) => { const gone = [...cells[0]!.seen].filter((q) => !c.seen.has(q)).map((q) => q.split(',').map(Number) as [number, number]); out.push(`NOOK arch ${restored.length ? 'open' : 'shut'} cells ${CANDS[k]![0]}: ${c.seen.size}, gone ${gone.length} x ${Math.min(...gone.map((g) => g[0]))}-${Math.max(...gone.map((g) => g[0]))} y ${Math.min(...gone.map((g) => g[1]))}-${Math.max(...gone.map((g) => g[1]))}; free but shut in ${c.shutIn} ${c.at.join(' ')}`); });
    const go = (l: (typeof lands)[number], x: number, y: number, d: readonly [number, number], ms: number) => { const w = new Walker(); (w as never as { outline: unknown }).outline = l.outline; w.x = x; w.y = y; for (let f = 0; f < 240; f++) w.frame(d, 1000 / 60, ms, open, l.near); return [Math.round(w.x), Math.round(w.y)] as const; };
    for (const ms of [364, 182]) for (const [name, d, sx, sy, pass] of [
      ['in E', [1, 0], [1180, 1392], [706, 745], (e) => e[0] > 1450], ['in SE', [1, 1], [1180, 1392], [706, 740], (e) => e[1] > 790], ['in NE', [1, -1], [1180, 1392], [706, 800], (e) => e[0] > 1450],
      ['out NW', [-1, -1], [1390, 1500], [765, 830], (e) => e[0] < 1300], ['out W', [-1, 0], [1390, 1500], [765, 830], (e) => e[0] < 1300], ['out N', [0, -1], [1340, 1400], [765, 830], (e) => e[1] < 725],
    ] as [string, [number, number], number[], number[], (e: readonly number[]) => boolean][]) {
      const base = new Map<string, boolean>();
      lands.forEach((l, k) => {
        let [n, ok, lost, won, shut] = [0, 0, 0, 0, 0]; const ends = new Map<string, number>(); const lose: string[] = [];
        for (let x = sx[0]!; x <= sx[1]!; x += 8) for (let y = sy[0]!; y <= sy[1]!; y += 3) {
          const key = `${x},${y}`;
          if (!boxFree(x, y, open, l.near)) { if (base.has(key)) shut++; continue; }
          n++; const e = go(l, x, y, d, ms); const p = pass(e); if (p) ok++; else { const q = e.map((v) => Math.round(v / 4) * 4).join(); ends.set(q, (ends.get(q) ?? 0) + 1); }
          if (!k) base.set(key, p); else if (base.get(key) && !p) { lost++; if (lose.length < 3) lose.push(`${key}->${e}`); } else if (!base.get(key) && p) won++;
        }
        out.push(`NOOK arch ${restored.length ? 'open' : 'shut'} ${ms} ${name} ${CANDS[k]![0]}: ${ok}/${n}, shut ${shut}, lost ${lost} ${lose.join(' ')}, won ${won}; stand ${[...ends].sort((p, q) => q[1] - p[1]).slice(0, 3).map(([q, c]) => `${q}x${c}`).join(' ')}`);
      });
    }
  }
  console.log(out.join('\n'));
  expect(out.length).toBeGreaterThan(1);
}, 900_000);
