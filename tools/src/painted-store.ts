/**
 * The painted lands' pictures stay out of git (DECISIONS 2026-11-22, "the painted pictures go out through our own store"): the repo keeps a
 * manifest per scene, `game/painted/<scene id>.json`, that lists every file the game reads with its size and sha256, and the store keeps the
 * files themselves, each under its own sha256 (a flat folder of blobs, the form Git LFS and DVC use). `pnpm bundle` (so `pnpm dev`, `pnpm build`
 * and CI's e2e job alike) runs `fetchPainted`: every file comes from a cache keyed by its checksum, or from the store when the cache lacks it,
 * is verified byte for byte, and is placed beside the page at `game/public/painted/<scene id>/<path>`, where the game reads it
 * (`PAINTED_BASE`, game/src/painted.ts). A file whose bytes do not match its line fails the run: nothing half-checked reaches a page.
 *
 * The store is a local folder or an http(s) address that serves `<store>/<sha256>`: `PAINTED_STORE` names it, or the manifest's own `store`.
 * With neither, the run says so and places nothing (a page without the pictures cannot mount the valley, which every page mounts: game/src/trial.ts),
 * unless `PAINTED_REQUIRED=1`, which fails the run. `LOOMVALE_BLOB_DIR` names one store for every checkout of a machine: the files
 * are hard links into it, read-only (blob-store.ts). Without it, or where it cannot be used, each checkout holds plain files of its own.
 */
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { BLOB_SHA, placeBlob, putBlob, replaceFile, sha256, writableBlobStore } from './blob-store';
import { REPO_ROOT } from './load';

export { sha256 };

/** the manifests, in git */
export const PAINTED_MANIFESTS = join(REPO_ROOT, 'game', 'painted');
/** the files by checksum, out of git (CI caches it by the manifests' hash) */
export const PAINTED_CACHE = join(REPO_ROOT, 'tools', '.cache', 'painted');
/** beside the page: Vite serves `game/public` in `pnpm dev` and copies it into `game/dist` */
export const PAINTED_OUT = join(REPO_ROOT, 'game', 'public', 'painted');

export interface ManifestFile {
  /** the file's path inside the scene folder, with forward slashes */
  path: string;
  bytes: number;
  /** 64 lowercase hex */
  sha256: string;
}

export interface Manifest {
  format: 1;
  /** the scene's id: the folder beside the page is `painted/<scene>` and the page asks `?painted=<scene>` */
  scene: string;
  /** where the blobs are read from, when a public store holds them; `PAINTED_STORE` overrides it */
  store?: string;
  files: ManifestFile[];
}

function walk(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...walk(abs, base));
    else out.push(relative(base, abs).split(sep).join('/'));
  }
  return out;
}

/**
 * The files a page reads from a scene folder. A land cut into units (`scene.json` carries `tiles` of format 1) is read as the scene, its water's
 * means and its units (game/src/painted.ts `mountPainted` and the stream). An uncut land keeps its whole layers.
 * The old trial drawings in figures/ are retired in both formats.
 */
export function readSet(sceneDir: string): string[] {
  const scene = JSON.parse(readFileSync(join(sceneDir, 'scene.json'), 'utf8')) as { tiles?: { format?: number } };
  const all = walk(sceneDir).filter((p) => !p.startsWith('figures/'));
  if (scene.tiles?.format !== 1) return all;
  return all.filter((p) => p === 'scene.json' || p === 'water.json' || p.startsWith('tiles/'));
}

/** The manifest of a scene folder's read set, and, with `storeDir`, every one of its files written into that folder under its sha256 (a stand-in store, or what a release then carries). */
export function makeManifest(sceneDir: string, storeDir?: string): Manifest {
  const scene = JSON.parse(readFileSync(join(sceneDir, 'scene.json'), 'utf8')) as { id?: unknown };
  if (typeof scene.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(scene.id)) throw new Error(`${sceneDir}/scene.json: the scene needs an id of lowercase letters, digits and dashes`);
  if (storeDir) mkdirSync(storeDir, { recursive: true });
  const files = readSet(sceneDir).map((path) => {
    const buf = readFileSync(join(sceneDir, path));
    const sum = sha256(buf);
    if (storeDir && !existsSync(join(storeDir, sum))) writeWhole(join(storeDir, sum), buf);
    return { path, bytes: buf.length, sha256: sum };
  });
  return { format: 1, scene: scene.id, files };
}

/** What is wrong with a manifest, one line each; empty when it is sound. */
export function manifestProblems(m: unknown): string[] {
  const p: string[] = [];
  const o = m as Partial<Manifest> | null;
  if (!o || o.format !== 1) return ['format must be 1'];
  if (typeof o.scene !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(o.scene)) p.push('scene must be lowercase letters, digits and dashes');
  if (o.store !== undefined && typeof o.store !== 'string') p.push('store must be a string');
  if (!Array.isArray(o.files) || o.files.length === 0) return [...p, 'files must list at least one file'];
  const seen = new Set<string>();
  for (const f of o.files) {
    const path = String(f?.path ?? '');
    if (!path || isAbsolute(path) || path.split('/').some((s) => s === '' || s === '.' || s === '..') || path.includes('\\')) p.push(`${path || '(no path)'}: a path inside the scene folder, with forward slashes`);
    if (seen.has(path)) p.push(`${path}: listed twice`);
    seen.add(path);
    if (!BLOB_SHA.test(String(f?.sha256 ?? ''))) p.push(`${path}: sha256 must be 64 lowercase hex`);
    if (!Number.isInteger(f?.bytes) || f.bytes < 0) p.push(`${path}: bytes must be a whole number`);
  }
  return p;
}

/** Reads one blob from a store: a folder, or an http(s) address serving `<store>/<sha256>`. */
export type BlobSource = (sum: string) => Promise<Uint8Array>;

/** Waits before the 1st, 2nd and 3rd retry of a store that answered 5xx (a gateway timeout is the store's hiccup, 16.12: twice in a day, a rerun passed). */
export const STORE_RETRY_WAIT_MS = [2000, 4000, 8000];

export interface StoreOptions {
  /** waits before a retry (tests pass a fake) */
  wait?: (ms: number) => Promise<void>;
  /** where a retry is told */
  log?: (line: string) => void;
}

export function storeSource(store: string, options: StoreOptions = {}): BlobSource {
  const wait = options.wait ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)));
  const log = options.log ?? ((line: string) => console.warn(line));
  if (/^https?:\/\//.test(store)) {
    const base = store.replace(/\/+$/, '');
    return async (sum) => {
      for (let attempt = 0; ; attempt++) {
        let res: Response | undefined;
        let failure: string;
        let cause: unknown;
        try {
          res = await fetch(`${base}/${sum}`, { redirect: 'follow' });
          if (res.ok) return new Uint8Array(await res.arrayBuffer());
          await res.body?.cancel().catch(() => undefined);
          // a 4xx (the blob is not there) fails at once; a 5xx is the store's hiccup
          if (res.status < 500) throw new Error(`the store answered ${res.status} for ${sum}`);
          failure = `answered ${res.status}`;
        } catch (e) {
          if (res) throw e;
          // no answer at all (a reset connection, a socket timeout): retried the same way
          failure = `could not be reached (${e instanceof Error ? e.message : String(e)})`;
          cause = e;
        }
        if (attempt >= STORE_RETRY_WAIT_MS.length) {
          throw new Error(res ? `the store answered ${res.status} for ${sum}` : `the store ${base} ${failure} for ${sum}`, cause ? { cause } : undefined);
        }
        const ms = STORE_RETRY_WAIT_MS[attempt]!;
        log(`the store ${failure} for ${sum}; retry ${attempt + 1} of ${STORE_RETRY_WAIT_MS.length} in ${ms / 1000} s`);
        await wait(ms);
      }
    };
  }
  const dir = resolve(store);
  return async (sum) => {
    const path = join(dir, sum);
    if (!existsSync(path)) throw new Error(`the store has no ${sum}`);
    return readFileSync(path);
  };
}

export interface FetchReport {
  scene: string;
  files: number;
  bytes: number;
  /** files taken from the cache */
  cached: number;
  /** files read from the store */
  fetched: number;
  /** files already in place with the right bytes */
  kept: number;
  /** files in the scene's folder beside the page that the manifest does not list, removed */
  removed: number;
}

/** Writes through a name of its own and renames, so a run that stops halfway never leaves a short file under the real name. */
function writeWhole(path: string, buf: Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  replaceFile(path, (temp) => writeFileSync(temp, buf, { flag: 'wx' }));
}

function verifiedBytes(path: string, f: ManifestFile): Buffer | undefined {
  if (!existsSync(path) || statSync(path).size !== f.bytes) return undefined;
  const bytes = readFileSync(path);
  return sha256(bytes) === f.sha256 ? bytes : undefined;
}

function check(buf: Uint8Array, f: ManifestFile, where: string): void {
  if (buf.length !== f.bytes || sha256(buf) !== f.sha256) {
    throw new Error(`${f.path}: the ${where} gave ${buf.length} bytes with sha256 ${sha256(buf).slice(0, 12)}..., the manifest says ${f.bytes} bytes and ${f.sha256.slice(0, 12)}...`);
  }
}

/** A refused machine store leaves the original placement path available. */
function sharedBlob(store: string | undefined, sum: string, bytes: Uint8Array): string | undefined {
  if (!store) return undefined;
  try {
    return putBlob(store, sum, bytes);
  } catch {
    return undefined;
  }
}

function tryPlaceBlob(blob: string | undefined, path: string): boolean {
  if (!blob) return false;
  try {
    mkdirSync(dirname(path), { recursive: true });
    placeBlob(blob, path);
    return true;
  } catch {
    return false;
  }
}

function sharedBytes(store: string | undefined, f: ManifestFile): Buffer | undefined {
  if (!store) return undefined;
  try {
    return verifiedBytes(join(store, f.sha256), f);
  } catch {
    return undefined;
  }
}

async function fromCacheOrStore(f: ManifestFile, cache: string, source: BlobSource, store: string | undefined): Promise<{
  bytes: Uint8Array; cached: boolean; blob?: string;
}> {
  const path = join(cache, f.sha256);
  const cached = verifiedBytes(path, f);
  const shared = cached ?? sharedBytes(store, f);
  const bytes = shared ?? await source(f.sha256);
  if (!shared) check(bytes, f, 'store');
  const blob = sharedBlob(store, f.sha256, bytes);
  if (!tryPlaceBlob(blob, path) && !cached) writeWhole(path, bytes);
  return { bytes, cached: !!shared, blob };
}

export type PaintedReader = (path: string) => Promise<Uint8Array>;

/** Reads the named files of one shipped scene, in place or through the same verified cache and store as the bundle. */
export function openPaintedScene(scene: string, opts: { manifests: string; cache: string; out: string; store?: string } = {
  manifests: PAINTED_MANIFESTS, cache: PAINTED_CACHE, out: PAINTED_OUT, store: process.env.PAINTED_STORE,
}): PaintedReader {
  const manifest = readManifests(opts.manifests).find((m) => m.scene === scene);
  if (!manifest) throw new Error(`no painted manifest for ${scene}`);
  const problems = manifestProblems(manifest);
  if (problems.length) throw new Error(`manifest ${scene}: ${problems.join('; ')}`);
  const files = new Map(manifest.files.map((f) => [f.path, f]));
  const store = opts.store || manifest.store;
  const blobs = writableBlobStore(process.env.LOOMVALE_BLOB_DIR, opts.cache);
  const source = store ? storeSource(store) : () => { throw new Error(`no painted store for ${scene}`); };
  return async (path) => {
    const file = files.get(path);
    if (!file) throw new Error(`${scene}: ${path} is missing from the painted manifest`);
    return verifiedBytes(join(opts.out, scene, path), file) ?? (await fromCacheOrStore(file, opts.cache, source, blobs)).bytes;
  };
}

/**
 * Places every file of the manifest at `out/<scene>/<path>`: kept when it is already there with the right bytes, else copied from the cache
 * (`cache/<sha256>`, verified), else read from the store, verified, cached and placed. Throws on the first file whose bytes do not match, before
 * it is placed. Files in `out/<scene>` that the manifest does not list are removed (the folder holds exactly the manifest), nothing outside it.
 */
export async function fetchPainted(m: Manifest, opts: { source: BlobSource; cache: string; out: string; atOnce?: number }): Promise<FetchReport> {
  const problems = manifestProblems(m);
  if (problems.length > 0) throw new Error(`manifest ${String((m as { scene?: unknown }).scene)}: ${problems.join('; ')}`);
  const root = join(opts.out, m.scene);
  const store = writableBlobStore(process.env.LOOMVALE_BLOB_DIR, opts.out);
  const report: FetchReport = { scene: m.scene, files: m.files.length, bytes: 0, cached: 0, fetched: 0, kept: 0, removed: 0 };
  mkdirSync(opts.cache, { recursive: true });
  const one = async (f: ManifestFile): Promise<void> => {
    report.bytes += f.bytes;
    const dest = join(root, ...f.path.split('/'));
    const placed = verifiedBytes(dest, f);
    if (placed) {
      if (store) {
        const blob = sharedBlob(store, f.sha256, placed);
        tryPlaceBlob(blob, join(opts.cache, f.sha256));
        tryPlaceBlob(blob, dest);
      }
      report.kept++;
      return;
    }
    const { bytes, cached, blob } = await fromCacheOrStore(f, opts.cache, opts.source, store);
    if (!tryPlaceBlob(blob, dest)) writeWhole(dest, bytes);
    if (cached) report.cached++;
    else report.fetched++;
  };
  const queue = [...m.files];
  const workers = Array.from({ length: Math.max(1, opts.atOnce ?? 6) }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) await one(f);
  });
  await Promise.all(workers);
  // the scene's folder holds exactly the manifest's files
  if (existsSync(root)) {
    const listed = new Set(m.files.map((f) => f.path));
    for (const path of walk(root)) {
      if (listed.has(path)) continue;
      rmSync(join(root, ...path.split('/')));
      report.removed++;
    }
    const prune = (dir: string): void => {
      for (const name of readdirSync(dir)) if (statSync(join(dir, name)).isDirectory()) prune(join(dir, name));
      if (dir !== root && readdirSync(dir).length === 0) rmdirSync(dir);
    };
    prune(root);
  }
  return report;
}

/** The manifests in a folder (`game/painted/*.json`), sorted by name. */
export function readManifests(dir: string): Manifest[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => n.endsWith('.json') && !/\.(occluders|standing|footings|blocks|woods|cuts|grass|rests|pieces|emitters|openings|heights|stand|walls|crowns|ground|notstone|overhangs|shelter|solids|crown-mends|crown-joins|trees)\.json$/.test(n))
    .sort()
    .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as Manifest);
}

/** One line for a run, the way `pnpm bundle` prints its own. */
export function reportLine(r: FetchReport): string {
  return `painted ${r.scene}: ${r.files} files, ${(r.bytes / 1e6).toFixed(1)} MB (${r.kept} in place, ${r.cached} from the cache, ${r.fetched} from the store${r.removed ? `, ${r.removed} stale removed` : ''})`;
}

/** The pictures a land's walls file was made from that are no longer the manifest's, by sha256 (painted-walls.ts writes the list). */
export function staleWalls(m: Pick<Manifest, 'files'>, text: string): string[] {
  const { plates } = JSON.parse(text) as { plates?: Record<string, string> };
  const now = new Map(m.files.map((f) => [f.path, f.sha256]));
  return Object.entries(plates ?? {}).filter(([path, sha]) => now.get(path) !== sha).map(([path]) => path);
}

/**
 * The run `pnpm bundle` and `pnpm painted:fetch` make: every manifest in `manifestDir`, each from `PAINTED_STORE` or its own `store`. A manifest
 * with no store is reported and skipped, or fails the run with `required` (`PAINTED_REQUIRED=1`). A manifest that names a store always fails the
 * run on a picture the store does not give whole (missing, a changed byte, an address that does not answer), `required` or not: a build that
 * cannot reach the store (CI, Vercel, a laptop) stops instead of shipping a valley with no pictures. Returns the lines to print.
 */
export async function fetchAll(opts: { manifestDir: string; cache: string; out: string; store?: string; required?: boolean }): Promise<string[]> {
  const lines: string[] = [];
  for (const m of readManifests(opts.manifestDir)) {
    const store = opts.store || m.store;
    if (!store) {
      const line = `painted ${m.scene}: no store named (PAINTED_STORE or the manifest's store), so its ${m.files.length} pictures are not placed`;
      if (opts.required) throw new Error(line);
      lines.push(line);
      continue;
    }
    lines.push(reportLine(await fetchPainted(m, { source: storeSource(store), cache: opts.cache, out: opts.out })));
    // the land's occluders (game/painted/<scene>.occluders.json, committed: 60 KB of rectangles, generated from its walls plate) and its footings (written by hand) go beside the pictures
    // and its woods (the trees the land's own plate gives again, placed as data; game/painted/<scene>.woods.json with the sheet <scene>.woods.png beside it)
    // and its cuts (the painting's own things in place of the kit's pieces: game/painted/<scene>.cuts.json with the sheet <scene>.cuts.png beside it)
    // and its blades (the owner's liked grass blades laid in the plate's greens: game/painted/<scene>.grass.json with the sheet <scene>.grass.png beside it)
    // and its rests (which pieces lie along the ground or are sunk into it: game/painted/<scene>.rests.json, written from the object library's index)
    // and its pieces (which picture each object is: game/painted/<scene>.pieces.json, one 12-hex id per scene number, written by the land's exporter)
    // and its emitters (the lights those pictures draw, by piece id: game/painted/<scene>.emitters.json, written from the object library's index)
    // and its openings (the doors and windows those pictures draw, by piece id: game/painted/<scene>.openings.json, written from the object library's index)
    // and its heights (where each of those pictures meets the ground, per column, and its greatest height, by piece id: game/painted/<scene>.heights.json, written from the object library's index)
    // and its stand readings (where a yard, the walls and the parts of some pieces meet the ground, by piece id: game/painted/<scene>.stand.json, written from the object library's index)
    // and its ground (what the ground is under each cell, for where rain lands: game/painted/<scene>.ground.json, read off the picture)
    // and its rocks that are no stone (by piece id, for the see-through window: game/painted/<scene>.notstone.json, a bridge until the land's kinds are right)
    // and what hangs over its still water (the bridge, a jetty's planks: game/painted/<scene>.overhangs.json, drawn round by hand)
    // and its trees the animals shelter at from the rain (game/painted/<scene>.shelter.json, written by `pnpm painted:shelter`)
    // and the pieces that hold one crown between them (by piece id: game/painted/<scene>.crown-joins.json, written by `pnpm painted:crown-joins`)
    // and its walls' rectangles (where the walls pictures hold wall: game/painted/<scene>.walls.json, written by `pnpm painted:walls`)
    for (const side of ['occluders', 'footings', 'blocks', 'woods', 'cuts', 'grass', 'rests', 'pieces', 'emitters', 'openings', 'heights', 'stand', 'walls', 'ground', 'notstone', 'overhangs', 'shelter', 'trees', 'crown-joins']) {
      const file = join(opts.manifestDir, `${m.scene}.${side}.json`);
      if (!existsSync(file)) continue;
      const old = side === 'walls' ? staleWalls(m, readFileSync(file, 'utf8')) : [];
      if (old.length) {
        // the game then draws whole units, as a land without the file: more work, never a wrong picture
        rmSync(join(opts.out, m.scene, 'walls.json'), { force: true });
        lines.push(`painted ${m.scene}: walls.json NOT placed, ${old.join(', ')} changed since it was made: run pnpm painted:walls`);
        continue;
      }
      copyPainted(file, join(opts.out, m.scene, `${side}.json`));
      lines.push(`painted ${m.scene}: ${side}.json placed (${statSync(file).size} bytes)`);
    }
    const grassSheet = join(opts.manifestDir, `${m.scene}.grass.png`);
    if (existsSync(grassSheet)) {
      copyPainted(grassSheet, join(opts.out, m.scene, 'grass.png'));
      lines.push(`painted ${m.scene}: grass.png placed (${statSync(grassSheet).size} bytes)`);
    }
    // the woods' sheet and the cuts' sheet, and the normal map beside each (tools/src/kit/normals.ts normalRects, #1204 step 4c)
    for (const [from, to] of [[`${m.scene}.woods.png`, 'woods.png'], [`${m.scene}.woods_n.png`, 'woods_n.png'], [`${m.scene}.cuts.png`, 'cuts.png'], [`${m.scene}.cuts_n.png`, 'cuts_n.png']] as const) {
      const file = join(opts.manifestDir, from);
      if (!existsSync(file)) continue;
      copyPainted(file, join(opts.out, m.scene, to));
      lines.push(`painted ${m.scene}: ${to} placed (${statSync(file).size} bytes)`);
    }
    const crownMends = join(opts.manifestDir, `${m.scene}.crown-mends.json`);
    if (existsSync(crownMends)) {
      const { applyCrownMends } = await import('./painted-crown-mends');
      const how = await applyCrownMends(join(opts.out, m.scene), crownMends, writeWhole, { dir: opts.cache, manifest: join(opts.manifestDir, `${m.scene}.json`) });
      lines.push(`painted ${m.scene}: crown mends ${how === 'kept' ? 'copied from the cache' : 'made'}`);
    }
  }
  lines.push(...placeRooms(opts.manifestDir, opts.out));
  return lines;
}

function copyPainted(from: string, to: string): void {
  const store = writableBlobStore(process.env.LOOMVALE_BLOB_DIR, to);
  if (store) {
    const bytes = readFileSync(from);
    if (tryPlaceBlob(sharedBlob(store, sha256(bytes), bytes), to)) return;
  }
  replaceFile(to, (temp) => copyFileSync(from, temp, constants.COPYFILE_EXCL));
}

/** The painted rooms (game/painted/rooms: a house's sheet and its rows, both committed) beside the lands' pictures, where the game reads them (game/src/house-room.ts). */
export function placeRooms(manifestDir: string, out: string): string[] {
  const from = join(manifestDir, 'rooms');
  if (!existsSync(from)) return [];
  const names = readdirSync(from).filter((n) => /\.(json|png)$/.test(n)).sort();
  mkdirSync(join(out, 'rooms'), { recursive: true });
  for (const n of names) copyPainted(join(from, n), join(out, 'rooms', n));
  return [`painted rooms: ${names.length} files placed`];
}
