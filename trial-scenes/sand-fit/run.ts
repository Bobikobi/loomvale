/** Trial only, never lands: a colour fit on stills of develop, on a machine that is not the laptop. Usage: tsx run.ts <dist, unused> <out>. */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[3] ?? join(here, 'out'));
mkdirSync(out, { recursive: true });
const libs = join(here, 'libs');
const log: string[] = [];
const run = (cmd: string, args: string[]): number => {
  const r = spawnSync(cmd, args, { cwd: here, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, PYTHONPATH: libs, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' } });
  log.push(`$ ${cmd} ${args.join(' ')}`, r.stdout ?? '', r.stderr ?? '', `exit ${r.status} ${r.error ?? ''}`);
  writeFileSync(join(out, 'out.txt'), log.join('\n'));
  return r.status ?? 1;
};
const code = run('python3', ['-m', 'pip', 'install', '--quiet', '--target', libs, 'numpy==2.2.6', 'scipy==1.15.3', 'pillow==11.3.0']) || run('python3', ['work/ten-strip.py']);
for (const f of ['ten-D-600.json', 'ten-D-960.json', 'ten-choice.png', 'ten-strip.png']) if (existsSync(join(here, 'work', f))) copyFileSync(join(here, 'work', f), join(out, f));
console.log(`fit exit ${code}, results in ${out}`);
process.exit(code);
