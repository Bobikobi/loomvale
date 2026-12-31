/**
 * Fits the `waterTwilight` numbers of the valley's day rows (game/src/painted-light.json), so the still water shows the colours it had before the day's light came down (DECISIONS 2026-12-24).
 * Run it again when `WATER_HOLD.pull` (game/src/look.ts) or the light or grade of a row that carries the field changes:
 *   pnpm exec tsx tools/src/water-twilight-fit.ts [--write]
 * The colours to keep are those of the table at BASE under the night hold of that day (pull 1.1), at any later pull. It prints the worst channel and hue over 08:00-17:00 before and after; `--write` puts
 * the numbers into the rows. Only sums: look at the game's frames after it.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dayLit, dayWeight } from '../../game/src/day-light.js';
import { applyGrade, gradeAt } from '../../game/src/grade-shader.js';
import { groundLightOf, WATER_HOLD, waterHold, waterHoldTwilight } from '../../game/src/look.js';
import type { LightRow, Lit } from '../../game/src/painted.js';
import { litAt } from '../../game/src/painted-table.js';

const BASE = '877ab8787';
const BASE_PULL = 1.1;
const TABLE = 'game/src/painted-light.json';
const root = fileURLToPath(new URL('../../', import.meta.url));
const file = root + TABLE;
type Rgb = [number, number, number];
const rowsOf = (text: string): LightRow[] => (JSON.parse(text) as { worlds: { river: { rows: LightRow[] } } }).worlds.river.rows;
const text = readFileSync(file, 'utf8');
const before = rowsOf(execFileSync('git', ['show', `${BASE}:${TABLE}`], { cwd: root, maxBuffer: 1e8 }).toString());
const now = rowsOf(text);

const lit = (r: readonly LightRow[], m: number): Lit => {
  const l = litAt(r, m);
  return dayLit(l, { up: true, sx: 1, sy: 0, length: 1 } as Parameters<typeof dayLit>[1], dayWeight(l.elev));
};
/** the light and both holds on the water; `pull` is the night hold's */
const onWater = (r: readonly LightRow[], m: number, pull: number): Rgb => {
  const l = lit(r, m);
  const flat = groundLightOf(l).flat;
  const twilight = l.waterTwilight ?? waterHoldTwilight(l);
  return waterHold(l.amb).map((v, i) => v ** (pull / WATER_HOLD.pull) * twilight[i]! * flat[i]!) as Rgb;
};
// three waters of the river, as the ungraded frame of 10:00 had them: the middle, the dark, the bank
const at10 = onWater(before, 600, BASE_PULL);
const WATERS = [[34, 112, 114], [26, 89, 93], [33, 108, 109]].map((c) => c.map((v, i) => v / 255 / at10[i]!));
const shown = (r: readonly LightRow[], m: number, pull: number): number[][] => {
  const k = onWater(r, m, pull);
  const g = gradeAt(r, m);
  return WATERS.map((c) => applyGrade(c.map((v, i) => v * k[i]!) as Rgb, g).map((v) => v * 255));
};
const hue = (c: readonly number[]): number => ((Math.atan2(Math.sqrt(3) * (c[1]! - c[2]!), 2 * c[0]! - c[1]! - c[2]!) * 180) / Math.PI + 360) % 360;
const minutes = Array.from({ length: 91 }, (_, i) => 480 + i * 6);
const want = new Map(minutes.map((m) => [m, shown(before, m, BASE_PULL)]));
// the hours the look was judged at weigh double
const JUDGED = new Set([600, 900, 960]);

type Named = Map<number, Rgb>;
function cost(v: Named): { sum: number; channel: [number, number]; hue: [number, number] } {
  const rows = now.map((r) => (v.has(r.minute) ? { ...r, waterTwilight: v.get(r.minute)! } : r));
  const out = { sum: 0, channel: [0, 0] as [number, number], hue: [0, 0] as [number, number] };
  for (const m of minutes) {
    const w = JUDGED.has(m) ? 2 : 1;
    shown(rows, m, WATER_HOLD.pull).forEach((c, i) => {
      const o = want.get(m)![i]!;
      for (const d of c.map((x, k) => Math.abs(x - o[k]!))) {
        out.sum += (w * d) ** 6;
        if (d > out.channel[0]) out.channel = [d, m];
      }
      const h = Math.abs(hue(c) - hue(o));
      out.sum += (w * h) ** 6;
      if (h > out.hue[0]) out.hue = [h, m];
    });
  }
  return out;
}
const clock = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const tell = (name: string, v: Named): void => {
  const c = cost(v);
  console.log(`${name}: worst channel ${c.channel[0].toFixed(1)} of 255 at ${clock(c.channel[1])}, worst hue ${c.hue[0].toFixed(1)} degrees at ${clock(c.hue[1])}`);
};

const v: Named = new Map(now.filter((r) => r.waterTwilight).map((r) => [r.minute, [...r.waterTwilight!] as Rgb]));
tell(`now (pull ${WATER_HOLD.pull})`, v);
let best = cost(v).sum;
for (let step = 0.06; step > 0.002; step /= 2)
  for (let pass = 0; pass < 3; pass++)
    for (const c of v.values())
      for (const i of [0, 1, 2] as const)
        for (const d of [step, -step]) {
          const was = c[i];
          c[i] = Math.round((was + d) * 1000) / 1000;
          const s = cost(v).sum;
          if (s < best) best = s;
          else c[i] = was;
        }
tell('fitted', v);
for (const [m, c] of v) console.log(`  ${clock(m)} ${JSON.stringify(c)}`);
if (process.argv.includes('--write')) {
  let out = text;
  for (const [m, c] of v) {
    const from = out.indexOf('"waterTwilight": [', out.indexOf(`"minute": ${m},`, out.indexOf('"river"')));
    const to = out.indexOf(']', from);
    let i = 0;
    out = out.slice(0, from) + out.slice(from, to).replace(/-?\d+(\.\d+)?/g, () => String(c[i++])) + out.slice(to);
  }
  for (const [m, c] of v) if (JSON.stringify(rowsOf(out).find((r) => r.minute === m)!.waterTwilight) !== JSON.stringify(c)) throw new Error(`${clock(m)}: the row was not written`);
  writeFileSync(file, out);
  console.log(`written: ${TABLE}`);
}
