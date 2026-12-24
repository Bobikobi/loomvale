/** Temporary, for the card desk: the shop's two plays and the desktop opening on a given build. argv: the build's folder, the folder for pictures, the plays (all when none). */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [dist, out, plays = 'shop-interior,opening'] = process.argv.slice(2);
const at = join(here, '..', 'dist');
// the plays read game/dist and nothing else
if (resolve(dist!) !== at && !existsSync(at)) symlinkSync(resolve(dist!), at);
if (!existsSync(join(at, 'index.html'))) throw new Error(`no build at ${at}`);
let failed = 0;
for (const name of plays.split(',')) {
  const to = join(resolve(out!), name);
  mkdirSync(to, { recursive: true });
  const r = spawnSync(process.execPath, [...process.execArgv, join(here, `${name}.ts`), to], { stdio: 'inherit', env: { ...process.env, ...(name === 'opening' ? { E2E_ONLY: 'desktop' } : {}) } });
  console.log('PLAY', name, r.status === 0 ? 'PASS' : `FAIL ${r.status ?? r.signal}`);
  if (r.status !== 0) failed++;
}
console.log(failed ? `FAILED ${failed}` : 'ALL DONE');
process.exitCode = failed ? 1 : 0;
