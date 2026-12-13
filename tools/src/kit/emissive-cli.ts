/**
 * `pnpm kit:emissive [sprite names...]`: writes the emissive mask (`<name>_e.png`, tools/src/kit/emissive.ts) of the named sprites; with no names, writes again every mask
 * the kits already have, after a picture changed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { emissiveFileOf, emissiveMask, glowOf } from './emissive';
import { kitsOf } from './normals-cli';

const names = process.argv.slice(2);
const unmatched = new Set(names);
let written = 0;
for (const kit of kitsOf()) {
  const files = new Set(Object.values(kit.sprites).map((s) => s.file));
  for (const [name, s] of Object.entries(kit.sprites)) {
    const out = join(kit.dir, emissiveFileOf(s.file));
    if (names.length ? !names.includes(name) : !existsSync(out)) continue;
    unmatched.delete(name);
    // a mask is never written over another sprite's picture (`tiles/shore_e` is the shore's east edge)
    if (files.has(emissiveFileOf(s.file))) {
      if (names.length) throw new Error(`${name}: ${emissiveFileOf(s.file)} is another sprite's picture`);
      continue;
    }
    const picture = PNG.sync.read(readFileSync(join(kit.dir, s.file)));
    if (!glowOf(picture.data, picture.width * picture.height).includes(1)) throw new Error(`${name}: the picture draws no pixel in the fire ramp, so there is no mask to write`);
    writeFileSync(out, PNG.sync.write(emissiveMask(picture)));
    written++;
  }
}
console.log(`emissive masks written: ${written}`);
if (unmatched.size) throw new Error(`no sprite is named ${[...unmatched].join(', ')} (a name as in kit.json, for one: props/lantern_post)`);
