import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { PLOP_TAKES } from '../../src/audio/plops';
import { listen, verdict } from './ear';
test('the takes by the watch', () => {
  const f = readFileSync(fileURLToPath(new URL('./fixtures/plops-all.wav', import.meta.url))); const d = f.indexOf('data') + 8;
  const all = Float32Array.from({ length: (f.length - d) >> 1 }, (_, i) => f.readInt16LE(d + 2 * i) / 32768);
  console.info(Object.entries(PLOP_TAKES).flatMap(([id, { takes }]) => takes.map(([from, s]) => { const h = listen(all.subarray(Math.round(from * 16000), Math.round((from + s) * 16000)), 16000); const v = verdict(h); return `PLOP ${id} ${from} ${v.mark} ${v.why} loud ${h.loud.toFixed(0)} noise ${h.noise.toFixed(2)} harsh ${(h.harsh * 100).toFixed(0)}% steady ${h.steady.toFixed(2)}`; })).join('\n'));
});
