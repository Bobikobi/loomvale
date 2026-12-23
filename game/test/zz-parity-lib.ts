/** A throwaway check, never for review: the walker on the pull request's head beside the one that was proved, leg for leg and frame for frame. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { blockFeet } from '../src/painted-blocks';
import { ART_PX, BODY_BOX, type Disc, FOOT_RADIUS, type Open, Walker, boxFree, trunkDiscsOf } from '../src/walking';
import { Walker as Proved } from '../src/walking-proved';

const LAND = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'painted', 'valley-v1');
const read = <T>(file: string): T => JSON.parse(readFileSync(join(LAND, file), 'utf8')) as T;
const scene = read<{ cols: number; rows: number; cells: string[]; feet: [number, number, number][] }>('scene.json');
const woods = read<{ trees: { x: number; y: number; r: number }[] }>('woods.json').trees.map((t): [number, number, number] => [t.x, t.y - 1, t.r]);
const lines = blockFeet(read<Parameters<typeof blockFeet>[0]>('blocks.json'));
const open: Open = (x, y) => scene.cells[y - 1]?.[x - 1] === '.';
type Which = 'snags' | 'game';
const discsOf = (which: Which): Disc[] => trunkDiscsOf(which === 'snags' ? scene.feet : [...scene.feet, ...woods, ...lines], 1, 1);
const DIRECTIONS: [string, number, number][] = [['E', 1, 0], ['SE', 1, 1], ['S', 0, 1], ['SW', -1, 1], ['W', -1, 0], ['NW', -1, -1], ['N', 0, -1], ['NE', 1, -1]];

function starts(count: number, discs: readonly Disc[]): [number, number][] {
  let seed = 20261216;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: [number, number][] = [];
  while (out.length < count) {
    const cx = Math.floor(random() * scene.cols);
    const cy = Math.floor(random() * scene.rows);
    const x = (cx + 1) * ART_PX + ART_PX / 2;
    const y = (cy + 1) * ART_PX + ART_PX / 2;
    if (scene.cells[cy]?.[cx] === '.' && boxFree(x, y, open, discs)) out.push([x, y]);
  }
  return out;
}

interface Body { x: number; y: number; frame(dir: readonly [number, number], dt: number, step: number, tiles: Open, discs: readonly Disc[]): unknown }
const outlines = new Map<string, unknown>();
/** One made outline for each walker and set of discs: a bake a leg would take hours, and the game bakes once. */
function body(Cls: new () => object, key: string, discs: readonly Disc[]): Body {
  const w = new Cls() as unknown as { outline: unknown; learn?(d: readonly Disc[]): void };
  const made = outlines.get(key);
  if (made) w.outline = made;
  else if (w.learn) {
    w.learn(discs);
    outlines.set(key, w.outline);
  }
  return w as unknown as Body;
}

const sets = new Map<Which, Disc[]>();
export function slice(which: Which, from: number, to: number, hz = 60, mode: 'keys' | 'stick' = 'keys', len = 1) {
  let discs = sets.get(which);
  if (!discs) sets.set(which, (discs = discsOf(which)));
  const ways: [string, number, number][] = mode === 'stick'
    ? [10, 25, 40, 65, 80, 100, 115, 155, 190, 205, 250, 335].map((d) => [`${d}`, len * Math.cos((d * Math.PI) / 180), len * Math.sin((d * Math.PI) / 180)])
    : DIRECTIONS;
  const dt = 1000 / hz;
  const diffs: string[] = [];
  let legs = 0, differ = 0, stops = 0, atDisc = 0, held = 0, turned = 0, tiles = 0;
  for (const [name, dx, dy] of ways) for (const s of starts(150, discs).slice(from, to)) {
    const a = body(Proved, `proved ${which}`, discs);
    const b = body(Walker, `head ${which}`, discs);
    [a.x, a.y] = s;
    [b.x, b.y] = s;
    let apart = false;
    let run = 0, walked = 0, turns = 0, last: [number, number] = [0, 0];
    const n = Math.round(8000 / dt);
    for (let f = 0; f < n; f++) {
      const [ax, ay, px, py] = [a.x, a.y, b.x, b.y];
      a.frame([dx, dy], dt, 364, open, discs);
      b.frame([dx, dy], dt, 364, open, discs);
      if (!apart && Math.hypot(a.x - b.x, a.y - b.y) > 1e-9) {
        apart = true;
        differ++;
        if (diffs.length < 5) diffs.push(`${name} from ${s} frame ${f}: at (${px.toFixed(3)}, ${py.toFixed(3)}) [proved was (${ax.toFixed(3)}, ${ay.toFixed(3)})] proved -> (${a.x.toFixed(3)}, ${a.y.toFixed(3)}), head -> (${b.x.toFixed(3)}, ${b.y.toFixed(3)})`);
      }
      const [mx, my] = [b.x - px, b.y - py];
      const d = Math.hypot(mx, my);
      walked += d;
      if (mx * last[0] + my * last[1] < -1e-6) turns++;
      if (d > 0.2) last = [mx, my];
      run = d < 0.1 * ((ART_PX * dt) / 364) ? run + 1 : 0;
    }
    legs++;
    if (run >= 18) {
      stops++;
      if (discs.some((d) => (d.r === 0.5 ? Math.max(Math.abs(b.x - d.x) - BODY_BOX.w / 2 - d.r, Math.abs(b.y - d.y) - BODY_BOX.h / 2 - d.r) : Math.hypot(b.x - d.x, b.y - d.y) - d.r - FOOT_RADIUS) <= 3)) atDisc++;
    }
    if ((b as unknown as { held?: { stalled: boolean } }).held?.stalled) held++;
    if (turns > 0) turned++;
    tiles += walked / ART_PX;
  }
  const line = `PARITY ${which} ${from}-${to} ${mode}${mode === 'stick' ? ` x${len}` : ''} ${hz} fps: ${legs} legs, ${differ} differ; head: stopped ${stops}, against a foot or face ${atDisc}, guard holds ${held}, turn-back legs ${turned}, tiles ${tiles.toFixed(0)}`;
  console.log(line);
  return { line, differ, diffs };
}
