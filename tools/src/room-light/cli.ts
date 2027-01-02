/**
 * Works out the light and the shades of a painted room from its sheet and the shapes its objects were cut by (bake.ts), and writes them: game/painted/rooms/<sheet>.light.png, and the row `light` of the
 * sheet's own rows. Run it again after the sheet, its objects or its flames change; tools/test/room-light.test.ts says when they have.
 *
 *   pnpm exec tsx tools/src/room-light/cli.ts maru-house
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { type Made, bake, cutsOf, floorTopOf } from './bake';
import { AIR_TILE } from '../../../game/src/room-lit-shaders';
import { tileAt } from './tile';
import { type Lit, packed, sheetMark } from './pack';
import type { RoomSheet } from '../../../game/src/house-room';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const id = process.argv[2] ?? 'maru-house';
const file = `${root}game/painted/rooms/${id}`;
const text = readFileSync(`${file}.json`, 'utf8');
const sheet = JSON.parse(text) as RoomSheet;
const masks = PNG.sync.read(readFileSync(`${root}docs/art/reuse/rooms/${id}.masks.png`));
// the room itself lies at the sheet's first corner, a pixel in, and the things that stand apart lie over it as they do in the game
const plate = PNG.sync.read(readFileSync(`${file}.png`));
const colour = (x: number, y: number): readonly [number, number, number] => {
  let at = ((y + 1) * plate.width + x + 1) * 4;
  for (const s of [...sheet.stand].sort((a, b) => a.foot - b.foot)) {
    const [u, v] = [x - s.at[0], y - s.at[1]];
    const own = ((s.frame[1] + v) * plate.width + s.frame[0] + u) * 4;
    if (u >= 0 && v >= 0 && u < s.frame[2] && v < s.frame[3] && plate.data[own + 3]! > 128) at = own;
  }
  return [plate.data[at]!, plate.data[at + 1]!, plate.data[at + 2]!];
};
const cuts = cutsOf(sheet.objects, (x, y) => masks.data[(y * masks.width + x) * 4]! > 128);
const started = Date.now();
const made: Made[] = bake(sheet, cuts, floorTopOf(sheet), colour);
const n = AIR_TILE + 2;
made.push({ name: 'noise', box: [0, 0, 0, 0], w: n, h: n, rgba: Float32Array.from({ length: n * n * 4 }, (_, i) => (i % 4 === 3 ? 1 : tileAt(i % 4, ((i >> 2) % n) - 1, Math.floor((i >> 2) / n) - 1))) });
made.push({ name: 'speck', box: [0, 0, 0, 0], w: 16, h: 16, rgba: Float32Array.from({ length: 16 * 16 * 4 }, (_, i) => {
  if (i % 4 < 3) return 1;
  const r = Math.hypot(((i >> 2) % 16) - 7.5, Math.floor((i >> 2) / 16) - 7.5) / 7.5;
  return r >= 1 ? 0 : (1 - r * r) ** 2;
}) });
const { w, h, frames, data }: Lit = packed(made);
const png = new PNG({ width: w, height: h });
png.data.set(data);
writeFileSync(`${file}.light.png`, PNG.sync.write(png, { deflateLevel: 9 }));
const rows = JSON.parse(text) as Record<string, unknown>;
delete rows.light;
const row = `"light": ${JSON.stringify({ of: sheetMark(rows), wall: floorTopOf(sheet), frames })}`;
// the file keeps one row a line, and every other row as it is written
const without = text.replace(/,\n "light": .*\n/, '\n');
writeFileSync(`${file}.json`, without.replace(/\n\}\s*$/, `,\n ${row}\n}\n`));
console.log(`${id}: ${made.length} pictures in ${w} x ${h}, ${Date.now() - started} ms`);
