/** A measuring rig, never merged: pnpm exec tsx tools/rig/oak-count.ts DEVELOP_DIST BRANCH_DIST OUT [scene,scene] */
import { SCENES } from '../src/feel-scenes';
import { countersOf, counterText } from '../src/feel-counters';
import { recordCounters } from './oak-record';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[4]!;
mkdirSync(dir, { recursive: true });
const S = SCENES as unknown as Record<string, unknown>;
const q = '&sky=clear&cloud=0';
const names: string[] = [];
for (const [p, tx, ty, key] of [['camp', 16, 14, 'ArrowDown'], ['road', 28, 7, 'ArrowRight']] as const)
  for (const [h, minute] of [['noon', 720], ['night', 1320]] as const)
    for (const walk of [false, true]) {
      const name = `${p}-${h}-${walk ? 'walk' : 'stand'}`;
      names.push(name);
      S[name] = { name, about: name, minute, query: q, place: { kind: 'tile', tx, ty }, route: 'band', leg_ms: 1, starts: [[0, 0]], max_blocked: 1, lantern: h === 'night', expects: [], ...(walk ? { key } : {}) };
    }
const out: Record<string, unknown> = {};
const builds: [string, string, string][] = [['develop', process.argv[2]!, ''], ['head', process.argv[3]!, ''], ['head-noearthseat', process.argv[3]!, ',noearthseat']];
let bad = 0;
for (const n of names.filter((x) => !process.argv[5] || process.argv[5].split(',').includes(x))) for (const [label, dist, hold] of builds) {
  (S[n] as { query: string }).query = q;
  process.env.OAK_HOLD = hold;
  try {
    const log = (await recordCounters({ dist, scenes: [n], frames: 90, label }))[n]!;
    const c = countersOf(log)!;
    out[`${n}|${label}`] = c;
    console.log(`COUNT ${n} ${label}: ${counterText(c)}`);
  } catch (e) { bad++; console.log(`FAILED ${n} ${label}: ${(e as Error).message.slice(0, 300)}`); }
  writeFileSync(join(dir, 'oak-counts.json'), JSON.stringify(out, null, 1));
}
process.exit(bad ? 3 : 0);
