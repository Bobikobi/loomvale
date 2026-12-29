/**
 * `pnpm kit:normals [--force] [sprite names...]`: writes the normal map (`<name>_n.png`, tools/src/kit/normals.ts) beside every sprite the
 * maps cover whose map is missing or stale, and records each sprite's hash in tools/src/kit/normals.lock.json. With names, only those of them;
 * with --force, every covered one again. `pnpm anim sheets` and `art:pick` call the same refresh after they write a sprite, and `kit:gen`
 * writes a map beside each sprite of its gallery.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { LEAF_MARK, NORMALS, encodeNormal, fileHash, mapClash, normalFileOf, normalRects, normalSheet, normalsCover, normalsLockPath, paintedMapProblem, paintedSheetsOf, readNormalsLock, mapHash, openEdgesOf, partnerOf, rootKindSheet, leafMark, reliefOf, type OpenEdges } from './normals';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

interface KitSprite {
  file: string;
  w: number;
  h: number;
}

/** Every kit under content/kit: its id, its folder and its sprites. */
export function kitsOf(root = ROOT): { id: string; dir: string; sprites: Record<string, KitSprite> }[] {
  const base = join(root, 'content', 'kit');
  if (!existsSync(base)) return [];
  const out: { id: string; dir: string; sprites: Record<string, KitSprite> }[] = [];
  for (const k of readdirSync(base, { withFileTypes: true })) {
    const f = join(base, k.name, 'kit.json');
    if (!k.isDirectory() || !existsSync(f)) continue;
    const d = JSON.parse(readFileSync(f, 'utf8')) as { id: string; kit: { sprites: Record<string, KitSprite> } };
    out.push({ id: d.id, dir: join(base, k.name), sprites: d.kit.sprites });
  }
  return out;
}

/** A covered sprite's open sides (openEdgesOf), with the picture of the piece beyond one up or down when the kit has it (partnerOf). */
function withPartner(dir: string, sprites: Record<string, KitSprite>, name: string): OpenEdges | undefined {
  const open = openEdgesOf(name);
  const p = partnerOf(name);
  const f = p && sprites[p.name] ? join(dir, sprites[p.name]!.file) : undefined;
  if (!open || !p || !f || !existsSync(f)) return open;
  return { ...open, [p.side]: PNG.sync.read(readFileSync(f)) };
}

/** Writes the map of one picture beside it (`x.png` -> `x_n.png`), cut into frames of w x h; `key` (`<kit>:<sprite name>`) says which relief it takes (reliefOf). */
export function writeNormalBeside(abs: string, w: number, h: number, key: string, open?: OpenEdges): void {
  const src = PNG.sync.read(readFileSync(abs));
  writeFileSync(normalFileOf(abs), encodeNormal(rootKindSheet(key, src) ?? normalSheet(src, w, h, open, reliefOf(key, src))));
}

/**
 * Writes the map of every covered sprite (or of the named ones) whose map is missing or stale, and the lock with them.
 * Returns how many were written and how many were current.
 */
export function refreshNormals(opts: { root?: string; names?: readonly string[]; force?: boolean } = {}): { written: number; current: number } {
  const root = opts.root ?? ROOT;
  const names = opts.names ?? [];
  const lock = readNormalsLock(root);
  const stale = lock.version !== NORMALS.version;
  // a new generator remakes every map: the old rows go, unless only some names were asked for
  const maps: Record<string, string> = stale && names.length === 0 ? {} : { ...lock.maps };
  let written = 0;
  let current = 0;
  for (const kit of kitsOf(root)) {
    const files = new Set(Object.values(kit.sprites).map((s) => s.file));
    for (const [name, s] of Object.entries(kit.sprites)) {
      // a named half brings its partner: the partner's map reads it, so its lock row changes with it (partnerOf)
      const asked = names.length === 0 || names.includes(name) || (partnerOf(name) !== undefined && names.includes(partnerOf(name)!.name));
      if (!normalsCover(kit.id, name) || !asked) continue;
      // a map is never written over another sprite's picture (the check names the pair)
      if (mapClash(s.file, files)) continue;
      const key = `${kit.id}:${name}`;
      const abs = join(kit.dir, s.file);
      if (!existsSync(abs)) continue;
      const p = partnerOf(name);
      const hash = mapHash(abs, p && kit.sprites[p.name] ? join(kit.dir, kit.sprites[p.name]!.file) : undefined) + leafMark(key, abs);
      if (!opts.force && !stale && existsSync(normalFileOf(abs)) && lock.maps[key] === hash) {
        current++;
        continue;
      }
      writeNormalBeside(abs, s.w, s.h, key, withPartner(kit.dir, kit.sprites, name));
      maps[key] = hash;
      written++;
    }
  }
  if (written > 0 || stale) {
    const sorted = Object.fromEntries(Object.entries(maps).sort(([a], [b]) => a.localeCompare(b)));
    if (existsSync(dirname(normalsLockPath(root)))) writeFileSync(normalsLockPath(root), `${JSON.stringify({ version: NORMALS.version, maps: sorted }, null, 1)}\n`);
  }
  return { written, current };
}

/**
 * Writes the map of every painted land's sheet of plate pieces (the woods and the cuts: normalRects, one frame a piece) that is missing or stale, and its row of the lock
 * (`painted:<scene>.woods`, the sheet's and the trees' rectangles' hashes).
 */
export function refreshPaintedNormals(opts: { root?: string; force?: boolean } = {}): { written: number; current: number } {
  const root = opts.root ?? ROOT;
  const lock = readNormalsLock(root);
  let written = 0;
  let current = 0;
  for (const p of paintedSheetsOf(root)) {
    if (!opts.force && lock.version === NORMALS.version && !paintedMapProblem(lock, p)) {
      current++;
      continue;
    }
    type Rect = { sx: number; sy: number; w: number; h: number; kind?: string };
    const data = JSON.parse(readFileSync(p.data, 'utf8')) as { trees?: Rect[]; stones?: Rect[]; pieces?: Rect[] };
    writeFileSync(p.map, encodeNormal(normalRects(PNG.sync.read(readFileSync(p.sheet)), [...(data.trees ?? data.pieces ?? []), ...(data.stones ?? [])], p.key)));
    lock.maps[p.key] = `${fileHash(p.sheet)}+${fileHash(p.data)}${LEAF_MARK}`;
    written++;
  }
  if (written > 0 && existsSync(dirname(normalsLockPath(root)))) {
    const sorted = Object.fromEntries(Object.entries(lock.maps).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(normalsLockPath(root), `${JSON.stringify({ version: NORMALS.version, maps: sorted }, null, 1)}\n`);
  }
  return { written, current };
}

function main(argv: string[]): void {
  const t0 = Date.now();
  const r = refreshNormals({ names: argv.filter((a) => !a.startsWith('--')), force: argv.includes('--force') });
  // the painted lands' plate pieces too, when no names were asked for
  if (!argv.some((a) => !a.startsWith('--'))) {
    const q = refreshPaintedNormals({ force: argv.includes('--force') });
    r.written += q.written;
    r.current += q.current;
  }
  console.log(`kit:normals: ${r.written} written, ${r.current} current, generator v${NORMALS.version}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) main(process.argv.slice(2));
