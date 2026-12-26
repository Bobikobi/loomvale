import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { PLOP_TAKES } from '../../src/audio/plops';
import { RECORDED } from '../../src/audio/recorded';
import { listen, verdict } from './ear';
const wav = (name: string) => {
  const f = readFileSync(fileURLToPath(new URL(`./fixtures/take-${name}.wav`, import.meta.url))); const d = f.indexOf('data') + 8;
  return Float32Array.from({ length: (f.length - d) >> 1 }, (_, i) => f.readInt16LE(d + 2 * i) / 32768);
};
test('the takes by the watch', () => {
  const plops = wav('plops'); const R = 44_100; const lines: string[] = [];
  const say = (id: string, all: Float32Array, takes: readonly (readonly [number, number])[]) => { for (const [from, s] of takes) { const h = listen(all.subarray(Math.round(from * R), Math.round((from + s) * R)), R); const v = verdict(h); lines.push(`TAKE ${id} ${from} ${v.mark} ${v.why} loud ${h.loud.toFixed(0)} noise ${h.noise.toFixed(2)} harsh ${(h.harsh * 100).toFixed(0)}% steady ${h.steady.toFixed(2)}`); } };
  for (const [id, { takes }] of Object.entries(PLOP_TAKES)) say(id, plops, takes);
  for (const [id, { takes }] of Object.entries(RECORDED)) say(id, wav(id), takes);
  console.info(lines.join('\n'));
}, 120_000);
