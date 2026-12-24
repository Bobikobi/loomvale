/** A rig, not for landing: one still pair after a fixed 30 s run. Use: E2E_GPU=1 tsx tools/card-pairs-run.mts DIST BESIDE OUT 1995|1978|1993 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [dist, beside, out, name] = process.argv.slice(2);
if (!dist || !beside || !out || !/^(1995|1978|1993)$/.test(name ?? '')) {
  console.error('usage: tsx tools/card-pairs-run.mts DIST BESIDE OUT 1995|1978|1993');
  process.exit(2);
}
process.env.E2E_GPU ??= '1';
process.env.STILLS_RUN_S = '30';
process.env.STILLS_SETTLE_MS = '180000';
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
  code = await main(['--dist', dist, '--beside', beside, '--scenes', join(dirname(fileURLToPath(import.meta.url)), `card-${name}.json`), '--out', out, '--size', '1920x1080']);
} catch (e) {
  console.error((e as Error).stack ?? String(e));
}
console.log(`CARD-PAIR-DONE ${name} exit ${code}`);
process.exit(code);
