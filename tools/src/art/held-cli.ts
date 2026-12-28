/**
 * `pnpm art:held`: the table of #874 (clip, frame, the held object's size as a share of its size in the world) for every clip of the core kit
 * that draws an object in the hands, and the rule's verdict (tools/src/kit/held.ts). Also measures tool pictures
 * with grips, which the overlay draws at exactly their ground scale. Read-only.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Kit } from '@game/schema';
import { CONTENT_DIR } from '../load';
import { GROUND_FIND } from '../../../game/src/contact';
import { buildCast, opaqueHeight, opaqueWidth } from '../kit/cast-scale';
import { heldProblems, heldRows, sizeOf } from '../kit/held';
import { readPng } from '../pngcache';

const dir = join(CONTENT_DIR, 'kit', 'core');
type Picture = Parameters<typeof heldRows>[1][string] & Pick<Kit['sprites'][string], 'grip' | 'cols'>;
const kit = JSON.parse(readFileSync(join(dir, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Picture> } };
const rows = heldRows(dir, kit.kit.sprites);
const lines = ['clip | frame | ratio'];
for (const r of rows) lines.push(`${r.clip} | ${r.frame} | ${r.ratio === undefined ? 'no stone found' : r.ratio.toFixed(2)}`);
console.log(lines.join('\n'));
const problems = heldProblems(rows);
console.log(`\n${rows.length} frames in ${new Set(rows.map((r) => r.clip)).size} clips; ${problems.length} clips out of the rule`);
for (const p of problems) console.log(`${p.clip}: ${p.message}`);

const tools = Object.entries(kit.kit.sprites).filter(([, s]) => s.grip !== undefined);
if (tools.length > 0) {
  const cast = Object.fromEntries(Object.entries(kit.kit.sprites)
    .filter(([name, s]) => s.grip !== undefined || name === GROUND_FIND.source)
    .map(([name, s]) => [name, { url: s.file, w: s.w, h: s.h, density: s.density ?? 1, cols: s.cols, frames: s.frames ?? 1 }]));
  const { overlay } = buildCast(cast, dir);
  console.log('\ntool picture | classic ground and hand (world px) | painted ground and hand (world px)');
  for (const [name, s] of tools) {
    const png = readPng(join(dir, s.file));
    // The overlay uses the picture's first frame. Padding and sprite rotation do not enter the measurement.
    const body = { w: opaqueWidth(png, s.w, s.h, 1, 1), h: opaqueHeight(png, s.w, s.h, 1, 1) };
    const classic = sizeOf(body, 1, s.density ?? 1);
    const painted = sizeOf(body, (overlay[name]?.ground_permille ?? 1000) / 1000, overlay[name]?.density ?? s.density ?? 1);
    console.log(`${name} | ${classic.toFixed(2)} | ${painted.toFixed(2)}`);
  }
}
