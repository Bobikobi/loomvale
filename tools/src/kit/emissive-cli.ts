/**
 * `pnpm kit:emissive [sprite names...]`: writes the emissive mask (`<name>_e.png`, tools/src/kit/emissive.ts) of the named sprites; with no names, writes again every mask
 * the kits already have, after a picture changed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { emissiveFileOf, emissiveMask } from './emissive';
import { kitsOf } from './normals-cli';

const names = process.argv.slice(2);
let written = 0;
for (const kit of kitsOf()) {
  const files = new Set(Object.values(kit.sprites).map((s) => s.file));
  for (const [name, s] of Object.entries(kit.sprites)) {
    const out = join(kit.dir, emissiveFileOf(s.file));
    if (names.length ? !names.includes(name) : !existsSync(out)) continue;
    // a mask is never written over another sprite's picture (`tiles/shore_e` is the shore's east edge)
    if (files.has(emissiveFileOf(s.file))) {
      if (names.length) throw new Error(`${name}: ${emissiveFileOf(s.file)} is another sprite's picture`);
      continue;
    }
    writeFileSync(out, PNG.sync.write(emissiveMask(PNG.sync.read(readFileSync(join(kit.dir, s.file))))));
    written++;
  }
}
console.log(`emissive masks written: ${written}`);
