/** A rig, not for landing: one of the lane's counts, its words in OUT/log.txt. Use: E2E_GPU=1 tsx tools/rig/counts-run.mts parity|town|crowns|shade|soles BASE_DIST HEAD_DIST OUT (parity reads HEAD_DIST alone) */
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [name, base, head, out] = process.argv.slice(2);
const SCRIPT: Record<string, string> = { parity: 'parity-1995.ts', town: 'town-walk.ts', crowns: 'crown-count.ts', shade: 'shade-clip.ts', soles: 'soles-count.ts' };
if (!base || !head || !out || !SCRIPT[name ?? '']) {
  console.error('usage: tsx tools/rig/counts-run.mts parity|town|crowns|shade|soles BASE_DIST HEAD_DIST OUT');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(out, { recursive: true });
const log = createWriteStream(join(out, 'log.txt'), { flags: 'a' });
const say = (d: Buffer | string): void => {
  process.stdout.write(d);
  log.write(d);
};
const args = name === 'parity' ? [head] : [base, head, out];
const job = spawn(process.execPath, [...process.execArgv, join(here, SCRIPT[name!]!), ...args], { env: { ...process.env, E2E_GPU: process.env.E2E_GPU ?? '1', TURNS: '2' } });
job.stdout.on('data', say);
job.stderr.on('data', say);
job.on('close', (code) => {
  say(`COUNT-DONE ${name} exit ${code}\n`);
  log.end(() => process.exit(code ?? 1));
});
