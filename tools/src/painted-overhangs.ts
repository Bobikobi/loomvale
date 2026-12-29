/**
 * What hangs over a painted land's still water: reads the baked field and ramp of the land and writes, into `game/painted/<scene>.overhangs.json`, the texels that differ when the water goes on under the
 * things the file draws round (game/src/water-overhang-bake.ts). The outlines are drawn by hand and stay as they are.
 *
 *   pnpm painted:overhangs
 *
 * Run it when an outline changes or the still water is baked anew (water-overhang.test.ts then fails on the pictures' sha256).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { Overhangs } from '../../game/src/water-overhang';
import { reopenedOf } from '../../game/src/water-overhang-bake';
import { REPO_ROOT } from './load';
import { openPaintedScene } from './painted-store';

const SCENE = 'valley-v1';
const ART = 4;

const file = join(REPO_ROOT, 'game/painted', `${SCENE}.overhangs.json`);
const land = JSON.parse(readFileSync(file, 'utf8')) as Overhangs;
const read = openPaintedScene(SCENE);
const [field, ramp] = (await Promise.all(['tiles/still-field.png', 'tiles/still-ramp.png'].map((f) => read(f)))).map((b) => ({ sha: createHash('sha256').update(b).digest('hex'), png: PNG.sync.read(Buffer.from(b)) }));
const { width: w, height: h } = field!.png;
const open = reopenedOf(new Uint8ClampedArray(field!.png.data), new Uint8ClampedArray(ramp!.png.data), w, h, land.hangs, ART);
// the lists of numbers stay on a line each
const flat = (_: string, v: unknown): unknown => (Array.isArray(v) && !v.some((x) => x && typeof x === 'object' && !Array.isArray(x)) ? `@${JSON.stringify(v)}@` : v);
const text = JSON.stringify({ ...land, from: { field: field!.sha, ramp: ramp!.sha, pts: createHash('sha256').update(JSON.stringify(land.hangs.map((o) => o.pts))).digest('hex') }, open }, flat, 1).replace(/"@|@"/g, '');
writeFileSync(file, `${text}\n`);
console.log(`${open.skip.length} texels of ${w} x ${h} reopened under ${land.hangs.map((o) => o.id).join(' and ')}`);
