/**
 * One-off reading (public #1646): what share of the picture's pixels changes from one frame to the next, once the view's own shift is taken out.
 *
 *   E2E_GPU=1 tsx tools/src/frame-change.ts DIST --out DIR [--places town,meadow,camp,lake] [--hours noon,night] [--frames 40] [--walk-frames 90]
 *   tsx tools/src/frame-change.ts --self      checks the counting on made pictures
 *
 * The clock is pixel-compare's frozen one, a picture every 1/60 s, so no time is measured and the load does not matter. Each case is taken as played and with the wind held.
 * The shift is found from the pictures: the whole-pixel move (at most SEARCH each way) under which the fewest sampled pixels differ. A move of less than a whole pixel shows as
 * a pair with nearly everything changed under every shift: such pairs are counted (`unaligned`) and named, never hidden in the median.
 * A pixel counts as changed when any channel differs at all (`any`), and apart from that when one is off by more than FAINT levels (`seen`). The strip a shift brings into view is
 * `fresh`: it is no part of the two shares. Not in the pictures: the interface (hidden), her idle clip and the birds (a frozen run plays neither), drifting clouds (a clear sky).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { captureScene, rgba, type SceneDef } from './pixel-compare';

const SEARCH = 12, FAINT = 5, CELL = 64, UNALIGNED = 0.9;
interface Pic { width: number; height: number; data: Uint8Array }
interface Pair { dx: number; dy: number; any: number; seen: number; fresh: number; still: number; cells: number[] }

/** The shift (dx, dy) for which cur(x, y) = prev(x + dx, y + dy) on the most sampled pixels; the shift of no move wins a tie. */
export function shiftOf(prev: Pic, cur: Pic): [number, number] {
  const { width: w, height: h } = cur, pts: number[] = [];
  for (let y = SEARCH; y < h - SEARCH; y += 23) for (let x = SEARCH + (y % 17); x < w - SEARCH; x += 29) pts.push(x, y);
  let best: [number, number] = [0, 0], least = Infinity;
  const tries: [number, number][] = [];
  for (let dy = -SEARCH; dy <= SEARCH; dy++) for (let dx = -SEARCH; dx <= SEARCH; dx++) tries.push([dx, dy]);
  tries.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  for (const [dx, dy] of tries) {
    let n = 0;
    for (let k = 0; k < pts.length && n < least; k += 2) {
      const i = (pts[k + 1]! * w + pts[k]!) * 4, j = ((pts[k + 1]! + dy) * w + pts[k]! + dx) * 4;
      // a faint change (the light of a passing minute) is no sign of a wrong shift
      if (Math.max(Math.abs(cur.data[i]! - prev.data[j]!), Math.abs(cur.data[i + 1]! - prev.data[j + 1]!), Math.abs(cur.data[i + 2]! - prev.data[j + 2]!)) > FAINT) n++;
    }
    if (n < least) { least = n; best = [dx, dy]; }
  }
  return best;
}

export function pairOf(prev: Pic, cur: Pic): Pair {
  const { width: w, height: h } = cur, [dx, dy] = shiftOf(prev, cur);
  const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), hit = new Array<number>(cols * rows).fill(0), of = new Array<number>(cols * rows).fill(0);
  let any = 0, seen = 0, both = 0;
  for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x++) {
    const i = (y * w + x) * 4, j = ((y + dy) * w + x + dx) * 4, c = Math.floor(y / CELL) * cols + Math.floor(x / CELL);
    const off = Math.max(Math.abs(cur.data[i]! - prev.data[j]!), Math.abs(cur.data[i + 1]! - prev.data[j + 1]!), Math.abs(cur.data[i + 2]! - prev.data[j + 2]!));
    both++; of[c]!++;
    if (off > 0) { any++; hit[c]!++; }
    if (off > FAINT) seen++;
  }
  const cells = hit.map((n, c) => (of[c] ? n / of[c]! : 0));
  return { dx, dy, any: any / both, seen: seen / both, fresh: 1 - both / (w * h), still: cells.filter((s) => s === 0).length / cells.length, cells };
}

const at = (v: readonly number[], q: number): number => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * q))] ?? 0;
const pct = (v: number): string => (v * 100).toFixed(1);

const PLACES: Record<string, { tile: [number, number]; fireAt?: [number, number]; keys: string[] }> = {
  town: { tile: [18, 3], keys: ['ArrowRight', 'ArrowLeft', 'ArrowDown'] },
  meadow: { tile: [20, 16], keys: ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'] },
  camp: { tile: [13, 11], fireAt: [13, 14], keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp'] },
  lake: { tile: [12, 17], keys: ['ArrowUp', 'ArrowDown', 'ArrowRight'] },
};
const HOURS: Record<string, number> = { noon: 720, night: 1320 };

function self(): void {
  const w = 256, h = 192, noise = (x: number, y: number): number => { let v = Math.imul(x + 997, 374761393) ^ Math.imul(y + 991, 668265263); v = Math.imul(v ^ (v >>> 13), 1274126177); return ((v ^ (v >>> 16)) >>> 8) & 255; };
  const pic = (sx: number, sy: number, change = 0): Pic => {
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x < change && y < change ? 255 - noise(x + sx, y + sy) : noise(x + sx, y + sy); data.set([v, v, v, 255], (y * w + x) * 4); }
    return { width: w, height: h, data };
  };
  const ok = (what: string, good: boolean): void => { console.log(`${good ? 'ok' : 'WRONG'} ${what}`); if (!good) process.exitCode = 1; };
  const same = pairOf(pic(0, 0), pic(0, 0)); ok('two equal pictures: no shift, nothing changed', same.dx === 0 && same.dy === 0 && same.any === 0 && same.still === 1);
  const moved = pairOf(pic(0, 0), pic(7, -3)); ok(`a view moved by 7, -3: found ${moved.dx}, ${moved.dy}, changed ${moved.any}`, moved.dx === 7 && moved.dy === -3 && moved.any === 0 && moved.fresh > 0);
  const part = pairOf(pic(0, 0), pic(6, 0, 64)); ok(`moved by 6 with one square redrawn: ${pct(part.any)}% (8.5 at most, over 7.5), one square not still`, part.dx === 6 && part.any > 0.075 && part.any < 0.086 && part.cells.filter((c) => c > 0).length === 1);
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  if (argv.includes('--self')) { self(); return Number(process.exitCode ?? 0); }
  const opt = (k: string, d: string): string => (argv.includes(k) ? argv[argv.indexOf(k) + 1]! : d);
  const dist = argv[0]!, out = opt('--out', '');
  if (!out || dist.startsWith('--')) { console.error('usage: frame-change.ts DIST --out DIR [--places ..] [--hours ..] [--frames N] [--walk-frames N]'); return 2; }
  mkdirSync(out, { recursive: true });
  const rows: object[] = []; let failed = 0;
  for (const place of opt('--places', 'town,meadow,camp,lake').split(',')) for (const hour of opt('--hours', 'noon,night').split(',')) for (const how of ['standing', 'walking']) for (const wind of ['played', 'windheld']) {
    const p = PLACES[place]!, name = `${place}-${hour}-${how}-${wind}`;
    let shots: Buffer[] | undefined, key = '';
    for (const k of how === 'walking' ? p.keys : ['']) {
      const scene = { id: name, what: name, minute: HOURS[hour]!, tile: p.tile, fireAt: hour === 'night' ? p.fireAt : undefined, lantern: hour === 'night', walk: k ? { key: k, every: 1 } : undefined } as SceneDef;
      try { shots = await captureScene(dist, scene, Number(how === 'walking' ? opt('--walk-frames', '90') : opt('--frames', '40')), name, { clock: true, holds: wind === 'windheld' ? ['wind'] : [] }); key = k; break; }
      catch (e) { console.log(`[${name}] ${k || 'standing'}: ${e instanceof Error ? e.message : String(e)}`); if (!/she walked/.test(String(e))) break; }
    }
    if (!shots) { failed++; console.log(`FAILED ${name}`); continue; }
    writeFileSync(join(out, `${name}.png`), shots[shots.length - 1]!);
    // a walk's first third of a second is her setting off: the view does not follow at its full pace yet
    const pics = shots.slice(how === 'walking' ? 20 : 0); let prev = rgba(pics[0]!);
    const pairs: Pair[] = [];
    for (const png of pics.slice(1)) { const cur = rgba(png); pairs.push(pairOf(prev, cur)); prev = cur; }
    const any = pairs.map((x) => x.any), cells = pairs[0]!.cells.map((_, c) => pairs.reduce((s, x) => s + x.cells[c]!, 0) / pairs.length);
    const row = { name, key, pairs: pairs.length, any50: at(any, 0.5), any90: at(any, 0.9), anyMax: Math.max(...any), seen50: at(pairs.map((x) => x.seen), 0.5), still50: at(pairs.map((x) => x.still), 0.5), fresh50: at(pairs.map((x) => x.fresh), 0.5), unaligned: any.filter((v) => v > UNALIGNED).length, shifts: [...new Set(pairs.map((x) => `${x.dx},${x.dy}`))], cells: cells.map((v) => Number(v.toFixed(3))), each: any.map((v) => Number(v.toFixed(4))) };
    rows.push(row); writeFileSync(join(out, 'frame-change.json'), JSON.stringify(rows, null, 1));
    console.log(`ROW ${name} ${key}: changed ${pct(row.any50)}% median, ${pct(row.any90)}% p90, ${pct(row.anyMax)}% most; over ${FAINT} levels ${pct(row.seen50)}%; squares of ${CELL} px with nothing changed ${pct(row.still50)}%; new at the edge ${pct(row.fresh50)}%; pairs no shift explains ${row.unaligned} of ${row.pairs}; shifts ${row.shifts.slice(0, 8).join(' ')}`);
  }
  console.log(`good: ${rows.length} rows, ${failed} failed`);
  return failed ? 1 : 0;
}
main().then((c) => process.exit(c), (e: unknown) => { console.error(`FAIL: ${e instanceof Error ? e.stack : String(e)}`); process.exit(3); });
