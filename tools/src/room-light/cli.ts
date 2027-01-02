/**
 * Works out the light and the shades of a painted room from its sheet and the shapes its objects were cut by (bake.ts), and writes them: game/painted/rooms/<sheet>.light.png; the sheet
 * itself with its things lit by their own form beside it (<sheet>.formed.png); and the rows `light` and `formed` of the sheet's own rows. Run it again after the sheet, its objects or its flames change; tools/test/room-light.test.ts says when they have.
 *
 *   pnpm exec tsx tools/src/room-light/cli.ts maru-house
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { type Colour, bake, cutsOf, flameNames, floorTopOf, laid } from './bake';
import { outlines } from './form';
import { sheetWith } from './formed';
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
const painted = readFileSync(`${file}.png`);
const plate = PNG.sync.read(painted);
const spotOf = (x: number, y: number): number => {
  let at = ((y + 1) * plate.width + x + 1) * 4;
  for (const s of [...sheet.stand].sort((a, b) => a.foot - b.foot)) {
    const [u, v] = [x - s.at[0], y - s.at[1]];
    const own = ((s.frame[1] + v) * plate.width + s.frame[0] + u) * 4;
    if (u >= 0 && v >= 0 && u < s.frame[2] && v < s.frame[3] && plate.data[own + 3]! > 128) at = own;
  }
  return at;
};
const colour: Colour = (x, y) => { const at = spotOf(x, y); return [plate.data[at]!, plate.data[at + 1]!, plate.data[at + 2]!]; };
const cuts = cutsOf(sheet.objects, (x, y) => masks.data[(y * masks.width + x) * 4]! > 128);
const started = Date.now();
const floorTop = floorTopOf(sheet);
const room = laid(sheet, cuts, floorTop, colour);
const [W, H] = sheet.size;
// the ring round each thing in its own darker colour, in the copy of the sheet alone: the painted one stays as it was approved
const rings = sheet.outline === 'soft' ? outlines(room.shaped, room.shown, W, H, colour) : undefined;
if (rings) {
  const { t, own } = rings;
  t.forEach((v, i) => {
    if (v <= 0) return;
    const at = spotOf(i % W, Math.floor(i / W));
    for (let c = 0; c < 3; c++) plate.data[at + c] = Math.round(plate.data[at + c]! * (1 - v) + own[i * 3 + c]! * v);
  });
}
const { made, formed } = bake(sheet, room, floorTop, colour);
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
const whole = sheetWith(plate, formed, flameNames(sheet), [W, H], colour, rings);
writeFileSync(`${file}.formed.png`, PNG.sync.write(whole.png, { deflateLevel: 9 }));
const rows = JSON.parse(text) as Record<string, unknown>;
const light = `"light": ${JSON.stringify({ of: sheetMark(rows), wall: floorTop, frames })}`;
const form = `"formed": ${JSON.stringify({ of: sheetMark(rows, painted), frames: whole.frames })}`;
// the file keeps one row a line, and every other row as it is written
const without = text.split('\n').filter((l) => !/^ "(?:light|formed)": /.test(l)).join('\n').replace(/,?\n\}\s*$/, '');
writeFileSync(`${file}.json`, `${without},\n ${light},\n ${form}\n}\n`);
console.log(`${id}: ${made.length} pictures in ${w} x ${h}, ${Object.keys(whole.frames).length} under the sheet in ${whole.png.width} x ${whole.png.height}, ${Date.now() - started} ms`);
