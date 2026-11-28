/**
 * The painted ground's off switch (`VITE_PAINTED_GROUND=off`, trial.ts `paintedOff`) is CI's alone: the e2e job's build sets it, so the Play
 * groups prove the gameplay on the pixel ground in software GL, and nothing that builds a page for a player sets it (deploy.yml, every other
 * workflow, the Vercel build, the package scripts). The painted page itself is played on a GPU (`pnpm e2e:local <pr> --post`).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

import { paintedOff } from '../src/trial';

const ROOT = join(__dirname, '..', '..');
const FLAG = 'VITE_PAINTED_GROUND';
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

describe('the painted ground off switch', () => {
  test('only the word off turns it off; unset, empty or anything else leaves the ground as the page asks', () => {
    expect(paintedOff('off')).toBe(true);
    for (const v of [undefined, '', 'on', 'OFF', '0', 'false']) expect(paintedOff(v), String(v)).toBe(false);
  });

  test('main.ts returns before the painted mount when it is off', () => {
    expect(read('game/src/main.ts')).toMatch(/if \(paintedOff\(\)\) return;\s*[^]*?await import\('\.\/painted'\)/);
  });

  test('CI sets it once, in the e2e job; no other workflow, no Vercel build and no package script sets it', () => {
    const workflows = readdirSync(join(ROOT, '.github', 'workflows')).filter((f) => /\.ya?ml$/.test(f));
    for (const f of workflows) {
      const text = read(join('.github', 'workflows', f));
      const count = text.split(FLAG).length - 1;
      if (f !== 'ci.yml') {
        expect(count, f).toBe(0);
        continue;
      }
      expect(count, f).toBe(1);
      // the one line sits inside the `e2e:` job, before the next job starts
      const start = text.search(/^ {2}e2e:$/m);
      expect(start, 'the e2e job').toBeGreaterThan(-1);
      const rest = text.slice(start + 1);
      const next = rest.search(/^ {2}[a-z0-9-]+:$/m);
      const job = next === -1 ? rest : rest.slice(0, next);
      expect(job).toContain(`${FLAG}: 'off'`);
    }
    expect(read('vercel.json')).not.toContain(FLAG);
    for (const pkg of ['package.json', 'game/package.json']) expect(read(pkg), pkg).not.toContain(FLAG);
  });
});
