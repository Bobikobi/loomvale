/**
 * Reads every take of the thunder and every recording of the rain and writes how loud each is, half second by half second and band by band, to `thunder.json`, which `thunder-over-rain.test.ts` judges:
 * and how high each take peaks behind the game's own filters in its loudest strike.
 * CI has no decoder for the files, so the numbers are taken here. They are of the files alone; the game's levels are not in them, so a level may change without a new measuring; a take's `clear` and the air's highs may not.
 * Run after adding or changing a take: `pnpm exec tsx game/test/audio/measure-thunder.ts` (needs ffmpeg).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { RAINS } from '../../src/audio/rain';
import { THUNDER_TAKES, type ThunderTake } from '../../src/audio/thunder';
import { tone } from './thunder-ear';

/** Under 250 Hz a laptop's small speaker gives almost nothing, so nothing there counts as heard. */
const BANDS = [250, 315, 400, 500, 630, 800, 1000, 1260, 1590, 2000];
const RATE = 8_192;
const HALF = RATE / 2;
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const tenth = (v: number) => Math.round(v * 10) / 10;

/** The power of half a second in each band, dB, by a plain transform: its bins lie 2 Hz apart. */
function bands(half: Float32Array): number[] {
  const power = BANDS.slice(1).map(() => 0);
  let band = 0;
  for (let hz = BANDS[0]!; hz < BANDS.at(-1)!; hz += 2) {
    if (hz >= BANDS[band + 1]!) band += 1;
    // Goertzel: one bin at a time
    const c = 2 * Math.cos((2 * Math.PI * hz) / RATE);
    let [a, b] = [0, 0];
    for (const x of half) [a, b] = [x + c * a - b, a];
    power[band]! += (2 * (a * a + b * b - c * a * b)) / HALF ** 2;
  }
  return power.map((p) => tenth(10 * Math.log10(p + 1e-12)));
}

/** The tallest sample of a take, 1 the file's full level, behind the filters of its loudest strike. */
function peak(take: ThunderTake): number {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-i', at(`../../public/${take.file}`), '-af', `aresample=48000,${tone(take)}`, '-f', 'f32le', '-'], { maxBuffer: 2 ** 28 });
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  return Math.round(samples.reduce((top, v) => Math.max(top, Math.abs(v)), 0) * 1000) / 1000;
}

const out = Object.fromEntries([...THUNDER_TAKES, ...RAINS].map((take) => {
  const { file } = take;
  const path = at(`../../public/${file}`);
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-'], { maxBuffer: 2 ** 28 });
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const halves = Array.from({ length: Math.floor(samples.length / HALF) }, (_, i) => bands(samples.subarray(i * HALF, (i + 1) * HALF)));
  return [file, { sha256: createHash('sha256').update(readFileSync(path)).digest('hex'), ...('gain' in take && { tone: tone(take), peak: peak(take) }), halves }];
}));
writeFileSync(at('./thunder.json'), `{\n  "bands": ${JSON.stringify(BANDS)},\n  "files": {\n${Object.entries(out).map(([file, v]) => `    ${JSON.stringify(file)}: ${JSON.stringify(v)}`).join(',\n')}\n  }\n}\n`);
