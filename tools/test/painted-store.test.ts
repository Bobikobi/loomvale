import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { type BlobSource, type Manifest, fetchAll, fetchPainted, makeManifest, manifestProblems, placeRooms, readSet, sha256, storeSource } from '../src/painted-store';

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});
function tmp(): string {
  const r = mkdtempSync(join(tmpdir(), 'painted-store-'));
  roots.push(r);
  return r;
}
function put(path: string, data: string | Uint8Array): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, data);
}

/** a scene folder cut into units: what a page reads, plus whole layers and retired drawings */
function scene(root: string, tiled = true): string {
  const dir = join(root, 'scene');
  put(join(dir, 'scene.json'), JSON.stringify({ id: 'test-vale', ...(tiled ? { tiles: { format: 1 } } : {}) }));
  put(join(dir, 'water.json'), '[1,2,3]');
  put(join(dir, 'figures', 'lynx.json'), '{}');
  put(join(dir, 'figures', 'slim_jog_down.png'), new Uint8Array([1, 2, 3, 4]));
  put(join(dir, 'tiles', 'ground-0-0.webp'), new Uint8Array(3000).map((_, i) => i % 251));
  put(join(dir, 'tiles', 'alpha-0-0.bin'), new Uint8Array([9, 9, 9]));
  put(join(dir, 'ground.png'), new Uint8Array(500).fill(7));
  put(join(dir, 'objects.png'), new Uint8Array(400).fill(8));
  return dir;
}

/** a source that counts its reads */
function counted(src: BlobSource): { source: BlobSource; reads: () => number } {
  let n = 0;
  return {
    source: async (sum) => {
      n++;
      return src(sum);
    },
    reads: () => n,
  };
}

describe('the read set and the manifest', () => {
  it('a land cut into units lists the scene, water and units', () => {
    const dir = scene(tmp());
    expect(readSet(dir)).toEqual(['scene.json', 'tiles/alpha-0-0.bin', 'tiles/ground-0-0.webp', 'water.json']);
  });

  it('a land laid whole lists the whole layers and skips retired drawings', () => {
    const dir = scene(tmp(), false);
    expect(readSet(dir)).toEqual(['ground.png', 'objects.png', 'scene.json', 'tiles/alpha-0-0.bin', 'tiles/ground-0-0.webp', 'water.json']);
  });

  it('every line holds the file\'s own size and sha256, and the store holds each file under its sha256', () => {
    const root = tmp();
    const dir = scene(root);
    const store = join(root, 'store');
    const m = makeManifest(dir, store);
    expect(m.scene).toBe('test-vale');
    expect(manifestProblems(m)).toEqual([]);
    for (const f of m.files) {
      const buf = readFileSync(join(dir, f.path));
      expect([f.bytes, f.sha256]).toEqual([buf.length, sha256(buf)]);
      expect(readFileSync(join(store, f.sha256)).equals(buf)).toBe(true);
    }
    expect(readdirSync(store)).toHaveLength(m.files.length);
  });

  it('a broken manifest is named line by line', () => {
    const bad = { format: 1, scene: 'Vale', files: [{ path: '../x', bytes: -1, sha256: 'abc' }, { path: 'a', bytes: 1, sha256: 'f'.repeat(64) }, { path: 'a', bytes: 1, sha256: 'f'.repeat(64) }] };
    expect(manifestProblems(bad)).toEqual([
      'scene must be lowercase letters, digits and dashes',
      '../x: a path inside the scene folder, with forward slashes',
      '../x: sha256 must be 64 lowercase hex',
      '../x: bytes must be a whole number',
      'a: listed twice',
    ]);
    expect(manifestProblems({ format: 2 })).toEqual(['format must be 1']);
  });
});

describe('the fetch', () => {
  function setup(): { root: string; m: Manifest; store: string; cache: string; out: string } {
    const root = tmp();
    const store = join(root, 'store');
    const m = makeManifest(scene(root), store);
    return { root, m, store, cache: join(root, 'cache'), out: join(root, 'public', 'painted') };
  }

  it('places every file beside the page byte for byte, then takes them from what is in place and from the cache, never the store again', async () => {
    const { m, store, cache, out } = setup();
    const src = counted(storeSource(store));
    const first = await fetchPainted(m, { source: src.source, cache, out });
    expect(first).toMatchObject({ files: 4, fetched: 4, cached: 0, kept: 0, removed: 0 });
    for (const f of m.files) expect(sha256(readFileSync(join(out, 'test-vale', f.path)))).toBe(f.sha256);
    const again = await fetchPainted(m, { source: src.source, cache, out });
    expect(again).toMatchObject({ fetched: 0, kept: 4 });
    // the page's folder cleared: everything comes back from the cache, the store is not read
    rmSync(out, { recursive: true });
    const fromCache = await fetchPainted(m, { source: src.source, cache, out });
    expect(fromCache).toMatchObject({ fetched: 0, cached: 4 });
    expect(src.reads()).toBe(4);
  });

  it('one changed byte in the store fails the run naming the file, and the file is neither placed nor cached', async () => {
    const { m, store, cache, out } = setup();
    const unit = m.files.find((f) => f.path === 'tiles/ground-0-0.webp')!;
    const blob = readFileSync(join(store, unit.sha256));
    blob[1234] = (blob[1234]! + 1) % 256;
    writeFileSync(join(store, unit.sha256), blob);
    await expect(fetchPainted(m, { source: storeSource(store), cache, out, atOnce: 1 })).rejects.toThrow(/^tiles\/ground-0-0\.webp: the store gave 3000 bytes/);
    expect(existsSync(join(out, 'test-vale', 'tiles', 'ground-0-0.webp'))).toBe(false);
    expect(existsSync(join(cache, unit.sha256))).toBe(false);
  });

  it('a changed byte in the cache or in place is not trusted: the file is read again', async () => {
    const { m, store, cache, out } = setup();
    await fetchPainted(m, { source: storeSource(store), cache, out });
    const unit = m.files.find((f) => f.path === 'tiles/ground-0-0.webp')!;
    const placed = join(out, 'test-vale', 'tiles', 'ground-0-0.webp');
    const spoiled = readFileSync(placed);
    spoiled[0] = (spoiled[0]! + 1) % 256;
    writeFileSync(placed, spoiled);
    writeFileSync(join(cache, unit.sha256), spoiled);
    const src = counted(storeSource(store));
    expect(await fetchPainted(m, { source: src.source, cache, out })).toMatchObject({ fetched: 1, kept: 3 });
    expect(sha256(readFileSync(placed))).toBe(unit.sha256);
    expect(sha256(readFileSync(join(cache, unit.sha256)))).toBe(unit.sha256);
  });

  it('the scene\'s folder holds exactly the manifest: a stale file goes, another scene\'s folder stays', async () => {
    const { m, store, cache, out } = setup();
    put(join(out, 'test-vale', 'tiles', 'old-9-9.webp'), 'old');
    put(join(out, 'test-vale', 'gone', 'deep.png'), 'old');
    put(join(out, 'another', 'scene.json'), '{}');
    expect(await fetchPainted(m, { source: storeSource(store), cache, out })).toMatchObject({ removed: 2 });
    expect(existsSync(join(out, 'test-vale', 'gone'))).toBe(false);
    expect(existsSync(join(out, 'another', 'scene.json'))).toBe(true);
  });

  it('a store that is an address serves the same blobs', async () => {
    const { m, store, cache, out } = setup();
    const server = createServer((req, res) => {
      const sum = (req.url ?? '').split('/').pop() ?? '';
      const path = join(store, sum);
      if (!/^[0-9a-f]{64}$/.test(sum) || !existsSync(path)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200);
      res.end(readFileSync(path));
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/store/`;
      expect(await fetchPainted(m, { source: storeSource(base), cache, out })).toMatchObject({ fetched: 4 });
      const missing = { ...m, files: [{ path: 'x.png', bytes: 1, sha256: 'a'.repeat(64) }] };
      await expect(fetchPainted(missing, { source: storeSource(base), cache, out })).rejects.toThrow('the store answered 404');
    } finally {
      server.close();
    }
  });

  it('a 5xx from the store is retried 3 times with 2, 4 and 8 s waits and logged; a 4xx or a fourth 5xx still fails', async () => {
    const answers: number[] = [504, 503, 200];
    const server = createServer((_req, res) => {
      const code = answers.shift() ?? 504;
      res.writeHead(code);
      res.end(code === 200 ? 'blob' : '');
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      const waits: number[] = [];
      const logs: string[] = [];
      const source = storeSource(base, { wait: async (ms) => void waits.push(ms), log: (l) => logs.push(l) });
      expect(new TextDecoder().decode(await source('a'.repeat(64)))).toBe('blob');
      expect(waits).toEqual([2000, 4000]);
      expect(logs).toHaveLength(2);
      expect(logs[0]).toContain('answered 504');
      expect(logs[0]).toContain('retry 1 of 3 in 2 s');
      expect(logs[1]).toContain('answered 503');
      expect(logs[1]).toContain('retry 2 of 3 in 4 s');
      waits.length = 0;
      answers.push(504, 504, 504, 504, 200);
      await expect(source('b'.repeat(64))).rejects.toThrow('the store answered 504');
      expect(waits).toEqual([2000, 4000, 8000]);
      answers.length = 0;
      answers.push(404, 200);
      waits.length = 0;
      await expect(source('c'.repeat(64))).rejects.toThrow('the store answered 404');
      expect(waits).toEqual([]);
    } finally {
      server.close();
    }
    // no answer at all (nothing listens): retried the same way, then fails as unreachable
    const waits: number[] = [];
    await expect(storeSource('http://127.0.0.1:1', { wait: async (ms) => void waits.push(ms), log: () => undefined })('d'.repeat(64))).rejects.toThrow('could not be reached');
    expect(waits).toEqual([2000, 4000, 8000]);
  });

  it('with no store named, the run says so and places nothing; required, it fails', async () => {
    const { root, m, store, cache, out } = setup();
    const manifests = join(root, 'manifests');
    put(join(manifests, 'test-vale.json'), JSON.stringify(m));
    expect(await fetchAll({ manifestDir: manifests, cache, out })).toEqual([`painted test-vale: no store named (PAINTED_STORE or the manifest's store), so its 6 pictures are not placed`]);
    expect(existsSync(out)).toBe(false);
    await expect(fetchAll({ manifestDir: manifests, cache, out, required: true })).rejects.toThrow('no store named');
    expect(await fetchAll({ manifestDir: manifests, cache, out, store })).toEqual(['painted test-vale: 6 files, 0.0 MB (0 in place, 0 from the cache, 6 from the store)']);
    // the manifest's own store, when nothing overrides it
    put(join(manifests, 'test-vale.json'), JSON.stringify({ ...m, store }));
    expect(await fetchAll({ manifestDir: manifests, cache, out })).toEqual(['painted test-vale: 6 files, 0.0 MB (6 in place, 0 from the cache, 0 from the store)']);
    // no manifests folder: nothing to do
    expect(await fetchAll({ manifestDir: join(root, 'none'), cache, out })).toEqual([]);
  });

  it('the land\'s side files go beside its pictures: occluders, footings, woods, grass (a json and its sheet) pieces, emitters, openings, heights and ground, and a woods, grass, pieces, emitters, openings, heights or ground file is never read as a manifest', async () => {
    const { root, m, store, cache, out } = setup();
    const manifests = join(root, 'manifests');
    put(join(manifests, 'test-vale.json'), JSON.stringify({ ...m, store }));
    put(join(manifests, 'test-vale.occluders.json'), '{"o":1}');
    put(join(manifests, 'test-vale.woods.json'), '{"format":1,"trees":[]}');
    put(join(manifests, 'test-vale.woods.png'), new Uint8Array([137, 80, 78, 71]));
    put(join(manifests, 'test-vale.grass.json'), '{"format":2,"pieces":[]}');
    put(join(manifests, 'test-vale.grass.png'), new Uint8Array([137, 80, 78, 71]));
    put(join(manifests, 'test-vale.pieces.json'), '{"format":1,"scene":"test-vale","pieces":{}}');
    put(join(manifests, 'test-vale.emitters.json'), '{"format":1,"scene":"test-vale","emitters":{}}');
    put(join(manifests, 'test-vale.openings.json'), '{"format":1,"scene":"test-vale","openings":{}}');
    put(join(manifests, 'test-vale.heights.json'), '{"format":1,"scene":"test-vale","pieces":{}}');
    put(join(manifests, 'test-vale.walls.json'), '{"format":1}');
    put(join(manifests, 'test-vale.ground.json'), '{"format":1}');
    put(join(manifests, 'test-vale.shelter.json'), '{"format":1}');
    const lines = await fetchAll({ manifestDir: manifests, cache, out });
    expect(lines.filter((l) => l.includes('placed'))).toEqual([
      'painted test-vale: occluders.json placed (7 bytes)',
      'painted test-vale: woods.json placed (23 bytes)',
      'painted test-vale: grass.json placed (24 bytes)',
      'painted test-vale: pieces.json placed (44 bytes)',
      'painted test-vale: emitters.json placed (46 bytes)',
      'painted test-vale: openings.json placed (46 bytes)',
      'painted test-vale: heights.json placed (44 bytes)',
      'painted test-vale: walls.json placed (12 bytes)',
      'painted test-vale: ground.json placed (12 bytes)',
      'painted test-vale: shelter.json placed (12 bytes)',
      'painted test-vale: grass.png placed (4 bytes)',
      'painted test-vale: woods.png placed (4 bytes)',
    ]);
    expect(readFileSync(join(out, 'test-vale', 'woods.json'), 'utf8')).toBe('{"format":1,"trees":[]}');
    expect(readFileSync(join(out, 'test-vale', 'grass.json'), 'utf8')).toBe('{"format":2,"pieces":[]}');
    expect([...readFileSync(join(out, 'test-vale', 'woods.png'))]).toEqual([137, 80, 78, 71]);
    expect([...readFileSync(join(out, 'test-vale', 'grass.png'))]).toEqual([137, 80, 78, 71]);
    expect(existsSync(join(out, 'test-vale', 'footings.json'))).toBe(false);
  });

  it('a walls file made from other pictures is not placed, and the line names the command', async () => {
    const { root, m, store, cache, out } = setup();
    const manifests = join(root, 'manifests');
    const picture = m.files.find((f) => f.path === 'tiles/ground-0-0.webp')!;
    put(join(manifests, 'test-vale.json'), JSON.stringify({ ...m, store }));
    const placed = join(out, 'test-vale', 'walls.json');
    put(join(manifests, 'test-vale.walls.json'), JSON.stringify({ format: 1, plates: { [picture.path]: picture.sha256 } }));
    await fetchAll({ manifestDir: manifests, cache, out });
    expect(existsSync(placed)).toBe(true);
    put(join(manifests, 'test-vale.walls.json'), JSON.stringify({ format: 1, plates: { [picture.path]: 'f'.repeat(64) } }));
    const lines = await fetchAll({ manifestDir: manifests, cache, out });
    expect(existsSync(placed)).toBe(false);
    expect(lines.join('\n')).toContain('walls.json NOT placed, tiles/ground-0-0.webp changed since it was made: run pnpm painted:walls');
  });

  it('a manifest that names its store fails the run on any picture the store does not give whole, with no PAINTED_REQUIRED', async () => {
    const { root, m, store, cache, out } = setup();
    const manifests = join(root, 'manifests');
    const unit = m.files.find((f) => f.path === 'tiles/ground-0-0.webp')!;
    const blob = readFileSync(join(store, unit.sha256));
    const run = () => fetchAll({ manifestDir: manifests, cache, out });
    put(join(manifests, 'test-vale.json'), JSON.stringify({ ...m, store }));
    // one blob missing from the store
    rmSync(join(store, unit.sha256));
    await expect(run()).rejects.toThrow(`the store has no ${unit.sha256}`);
    // one byte changed in it
    const spoiled = Uint8Array.from(blob);
    spoiled[7] = (spoiled[7]! + 1) % 256;
    writeFileSync(join(store, unit.sha256), spoiled);
    await expect(run()).rejects.toThrow(/^tiles\/ground-0-0\.webp: the store gave 3000 bytes/);
    expect(existsSync(join(out, 'test-vale', unit.path))).toBe(false);
    // an address that does not answer (a closed port), as a build with no way to the store meets it
    const server = createServer();
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    const port = (server.address() as { port: number }).port;
    await new Promise<void>((ok) => server.close(() => ok()));
    put(join(manifests, 'test-vale.json'), JSON.stringify({ ...m, store: `http://127.0.0.1:${port}/store` }));
    rmSync(cache, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
    await expect(run()).rejects.toThrow(`the store http://127.0.0.1:${port}/store could not be reached`);
    // whole again, the same run passes
    writeFileSync(join(store, unit.sha256), blob);
    put(join(manifests, 'test-vale.json'), JSON.stringify({ ...m, store }));
    expect(await run()).toEqual(['painted test-vale: 6 files, 0.0 MB (0 in place, 0 from the cache, 6 from the store)']);
  });
});

describe('the painted rooms', () => {
  it('are placed beside the lands, sheet and rows; a folder without them places nothing', () => {
    const root = tmp();
    const from = join(root, 'painted');
    const out = join(root, 'out');
    expect(placeRooms(from, out)).toEqual([]);
    put(join(from, 'rooms', 'a-house.json'), '{}');
    put(join(from, 'rooms', 'a-house.png'), new Uint8Array([1]));
    put(join(from, 'rooms', 'notes.txt'), 'x');
    expect(placeRooms(from, out)).toEqual(['painted rooms: 2 files placed']);
    expect(readdirSync(join(out, 'rooms')).sort()).toEqual(['a-house.json', 'a-house.png']);
  });
});
