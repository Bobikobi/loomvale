/**
 * Reads every recorded take the game plays and writes what the ear says of each to `takes.json`, which `takes-watch.test.ts` judges: CI has no decoder for the files, so the numbers are taken here,
 * and a file that changed without them turns the test red. Run after adding or changing a recording: `pnpm exec tsx game/test/audio/measure-takes.ts` (needs ffmpeg).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RECORDED, VOICES } from '../../src/audio/recorded';
import { drone, listen } from './ear';
import { decibels } from './offline';

const RATE = 44_100;
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const tenth = (v: number) => Math.round(v * 10) / 10;
const cent = (v: number) => Math.round(v * 100) / 100;

const out: Record<string, unknown> = {};
for (const [id, set] of Object.entries({ ...RECORDED, ...VOICES })) {
  const path = at(`../../public/${set.file}`);
  const file = readFileSync(path);
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 2 ** 28 });
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  out[id] = {
    sha256: createHash('sha256').update(file).digest('hex'),
    bytes: file.length,
    takes: set.takes.map(([from, seconds]) => {
      const take = samples.slice(Math.round(from * RATE), Math.round((from + seconds) * RATE));
      const h = listen(take, RATE);
      const held = drone(take, RATE);
      return {
        from, seconds: cent(h.seconds), peak: tenth(decibels(take.reduce((top, v) => Math.max(top, v * v), 0))), loud: tenth(h.loud), noise: cent(h.noise), harsh: cent(h.harsh), low: cent(h.low),
        steady: cent(h.steady), life: Number.isFinite(h.life) ? tenth(h.life) : null, hums: h.hums, ...(held && { drone: { hz: held.hz, under: tenth(held.under) } }),
      };
    }),
  };
}
writeFileSync(at('./takes.json'), `{\n${Object.entries(out).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
