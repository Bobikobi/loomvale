/** A rig, not for landing: counts how often the painted pieces are lit again in the town at 22:00. Use: tsx tools/lit-count-run.mts {dist} {out} */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [dist, out] = process.argv.slice(2);
if (!dist || !out) {
  console.error('usage: tsx tools/lit-count-run.mts DIST OUT');
  process.exit(2);
}
process.env.STILLS_LIT_COUNT = '10';
process.env.RIG_OUT = out;
process.env.STILLS_SETTLE_MS = '120000';
mkdirSync(out, { recursive: true });
for (const k of ['log', 'error'] as const) {
  const was = console[k].bind(console);
  console[k] = (...a: unknown[]) => {
    was(...a);
    appendFileSync(join(out, 'log.txt'), `${a.join(' ')}\n`);
  };
}
// read after the settings above: the tool takes them as it loads
const { main } = await import('./src/painted-stills');
let code = 1;
try {
  code = await main(['--dist', dist, '--scenes', join(dirname(fileURLToPath(import.meta.url)), 'lit-count.json'), '--out', out]);
} catch (e) {
  console.error((e as Error).stack ?? String(e));
}
console.log(`LIT-COUNT-DONE exit ${code}`);
process.exit(code);
