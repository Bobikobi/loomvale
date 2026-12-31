import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, test } from 'vitest';
import { CROWN_LEAN, LEAF_MARK, LEAF_RELIEF, NORMALS, DOMED_CROWNS, crownLean, domeProblem, isCrown, mapClash, normalFileOf, normalFrame, normalProblem, normalRects, normalSheet, normalsCover, paintedSheetsOf, pieceOf, readNormalsLock, reliefOf, openEdgesOf } from '../src/kit/normals';
import { kitsOf, refreshNormals } from '../src/kit/normals-cli';
import { checkPaintedNormals, runCheck } from '../src/check';
import { CONTENT_DIR, REPO_ROOT } from '../src/load';

/** A w x h picture with an opaque disc of radius r in the middle, one flat colour. */
function disc(w: number, h: number, r: number): PNG {
  const p = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) <= r;
      p.data[i] = 180;
      p.data[i + 1] = 120;
      p.data[i + 2] = 90;
      p.data[i + 3] = inside ? 255 : 0;
    }
  }
  return p;
}

const dec = (v: number) => v / 127.5 - 1;

describe('a normal map from the silhouette', () => {
  const w = 40;
  const n = normalFrame(disc(w, w, 15).data, w, w);
  const at = (x: number, y: number) => [dec(n[(y * w + x) * 4]!), dec(n[(y * w + x) * 4 + 1]!), dec(n[(y * w + x) * 4 + 2]!)] as const;

  test('the middle of a disc faces the viewer', () => {
    const [x, y, z] = at(20, 20);
    expect(Math.abs(x)).toBeLessThan(0.1);
    expect(Math.abs(y)).toBeLessThan(0.1);
    expect(z).toBeGreaterThan(0.95);
  });

  test('its rim faces out: right on the right, up at the top (y up, as the light reads it)', () => {
    expect(at(33, 20)[0]).toBeGreaterThan(0.3);
    expect(at(6, 20)[0]).toBeLessThan(-0.3);
    expect(at(20, 6)[1]).toBeGreaterThan(0.3);
    expect(at(20, 33)[1]).toBeLessThan(-0.3);
  });

  test('a transparent pixel is the flat normal at alpha 0', () => {
    expect([...n.subarray(0, 4)]).toEqual([128, 128, 255, 0]);
  });

  test('painted detail inside the body makes no bump: a one-pixel dark line moves the normals beside it by little', () => {
    const plain = disc(w, w, 15);
    const lined = disc(w, w, 15);
    for (let y = 12; y < 28; y++) {
      const i = (y * w + 17) * 4;
      lined.data[i] = 20;
      lined.data[i + 1] = 15;
      lined.data[i + 2] = 10;
    }
    const a = normalFrame(plain.data, w, w);
    const b = normalFrame(lined.data, w, w);
    let most = 0;
    for (let y = 12; y < 28; y++) for (const x of [16, 17, 18]) most = Math.max(most, Math.abs(dec(a[(y * w + x) * 4]!) - dec(b[(y * w + x) * 4]!)));
    expect(most).toBeLessThan(0.12);
  });
});

describe('a sheet map', () => {
  test('is half the sheet each side, each frame measured on its own', () => {
    const sheet = new PNG({ width: 80, height: 40 });
    const one = disc(40, 40, 15);
    for (let y = 0; y < 40; y++) for (let f = 0; f < 2; f++) one.data.copy(sheet.data, (y * 80 + f * 40) * 4, y * 40 * 4, (y + 1) * 40 * 4);
    const m = normalSheet(sheet, 40, 40);
    expect([m.width, m.height]).toEqual([40, 20]);
    // the two frames' maps are the same: no dome leans on the neighbour
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) for (let c = 0; c < 3; c++) expect(m.data[(y * 40 + x) * 4 + c]).toBe(m.data[(y * 40 + x + 20) * 4 + c]);
  });
});

describe('the maps the kit carries', () => {
  let root = '';
  afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
  });

  test('cover the figure and the three races, the town\'s people, the animals, and every kit sprite that stands', () => {
    expect(normalsCover('core/base-kit', 'chars/human_down')).toBe(true);
    expect(normalsCover('core/base-kit', 'chars/elf_jog_front')).toBe(true);
    expect(normalsCover('core/base-kit', 'chars/skeleton_left')).toBe(true);
    expect(normalsCover('core/base-kit', 'creatures/wolf_walk_left')).toBe(true);
    expect(normalsCover('core/base-kit', 'creatures/roe')).toBe(true);
    // the town's people and their blink sheets (night-face-backlit, #1204); a sheet of theirs that is not a pose they stand in stays without
    for (const name of ['chars/elder', 'chars/elder_blink', 'chars/trader', 'chars/trader_blink']) expect(normalsCover('core/base-kit', name), name).toBe(true);
    expect(normalsCover('core/base-kit', 'chars/elder_old')).toBe(false);
    expect(normalsCover('ceosisrael/kit', 'chars/human_down')).toBe(false);
    // every person the content places (an NPC's sprite and its blink sheet) is covered, so a new one is lit as a body and never by the ground under it (review of #1311)
    const npcs = readdirSync(CONTENT_DIR, { recursive: true, encoding: 'utf8' }).filter((f) => /(^|[\\/])npcs[\\/][^\\/]+\.json$/.test(f));
    expect(npcs.length).toBeGreaterThan(0);
    for (const f of npcs) {
      const ref = (JSON.parse(readFileSync(join(CONTENT_DIR, f), 'utf8')) as { sprite?: string }).sprite;
      if (!ref) continue;
      const [kit, name] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
      for (const n of [name, `${name}_blink`]) expect(normalsCover(kit, n), `${f}: ${kit}:${n}`).toBe(true);
    }
    // what stands: trees, rocks, plants, houses, walls, fences, lamps, the camp fire's ring, in any kit; and the old bridge's pieces, the one kind of tile
    for (const name of ['props/tree_oak', 'props/rock_mossy', 'props/bush_berry', 'props/house_small', 'props/ruin_wall', 'props/fence', 'props/lantern_post', 'props/campfire_lit']) expect(normalsCover('core/base-kit', name)).toBe(true);
    expect(normalsCover('ceosisrael/kit', 'props/fig_tree')).toBe(true);
    for (const name of ['tiles/bridge', 'tiles/bridge_broken', 'tiles/bridge_north', 'tiles/bridge_south', 'tiles/bridge_broken_north', 'tiles/bridge_broken_south']) expect(normalsCover('core/base-kit', name), name).toBe(true);
    // a map is never a piece's name: no bridge piece's map would be written over another sprite
    for (const name of ['tiles/bridge', 'tiles/bridge_broken', 'tiles/bridge_north', 'tiles/bridge_south']) expect(normalsCover('core/base-kit', `${name}_n`), name).toBe(false);
    // what lies flat or is no object, and the ground
    for (const name of ['props/door_mat', 'props/runner', 'props/crossing_mark', 'props/fog', 'props/canopy_1', 'props/hazard_pit', 'tiles/grass', 'items/axe']) expect(normalsCover('core/base-kit', name)).toBe(false);
  });

  test('are written beside each covered sprite with the lock, kept while current, and a changed sprite is stale until written again', () => {
    root = mkdtempSync(join(tmpdir(), 'normals-'));
    const kit = join(root, 'content', 'kit', 'core');
    mkdirSync(join(kit, 'chars'), { recursive: true });
    mkdirSync(join(root, 'tools', 'src', 'kit'), { recursive: true });
    writeFileSync(join(kit, 'kit.json'), JSON.stringify({ id: 'core/base-kit', kit: { sprites: { 'chars/human_down': { file: 'chars/human_down.png', w: 40, h: 40, frames: 1 }, 'props/door_mat': { file: 'props/door_mat.png', w: 40, h: 40 } } } }));
    writeFileSync(join(kit, 'chars', 'human_down.png'), PNG.sync.write(disc(40, 40, 15)));
    mkdirSync(join(kit, 'props'));
    writeFileSync(join(kit, 'props', 'door_mat.png'), PNG.sync.write(disc(40, 40, 10)));

    expect(refreshNormals({ root })).toEqual({ written: 1, current: 0 });
    const map = PNG.sync.read(readFileSync(join(kit, 'chars', 'human_down_n.png')));
    expect([map.width, map.height]).toEqual([20, 20]);
    const lock = readNormalsLock(root);
    expect(lock.version).toBe(NORMALS.version);
    expect(Object.keys(lock.maps)).toEqual(['core/base-kit:chars/human_down']);
    const problem = () => normalProblem(readNormalsLock(root), 'core/base-kit:chars/human_down', join(kit, 'chars', 'human_down.png'), join(kit, 'chars', 'human_down_n.png'), 'chars/human_down_n.png', { width: 40, height: 40 });
    expect(problem()).toBeUndefined();
    expect(refreshNormals({ root })).toEqual({ written: 0, current: 1 });

    writeFileSync(join(kit, 'chars', 'human_down.png'), PNG.sync.write(disc(40, 40, 12)));
    expect(problem()).toMatch(/changed after its normal map was made/);
    expect(refreshNormals({ root })).toEqual({ written: 1, current: 0 });
    expect(problem()).toBeUndefined();

    rmSync(join(kit, 'chars', 'human_down_n.png'));
    expect(problem()).toMatch(/has no normal map/);
  });
});

describe("a bridge half's lock row (#1204: the bridge pieces)", () => {
  test('folds in its partner: a change to the south half makes the north half stale, and naming one half writes both', () => {
    const root = mkdtempSync(join(tmpdir(), 'normals-pair-'));
    try {
      const kit = join(root, 'content', 'kit', 'core');
      mkdirSync(join(kit, 'tiles'), { recursive: true });
      mkdirSync(join(root, 'tools', 'src', 'kit'), { recursive: true });
      const sprites = { 'tiles/bridge_north': { file: 'tiles/bridge_north.png', w: 16, h: 16 }, 'tiles/bridge_south': { file: 'tiles/bridge_south.png', w: 16, h: 16 } };
      writeFileSync(join(kit, 'kit.json'), JSON.stringify({ id: 'core/base-kit', kit: { sprites } }));
      writeFileSync(join(kit, 'tiles', 'bridge_north.png'), PNG.sync.write(disc(16, 16, 7)));
      writeFileSync(join(kit, 'tiles', 'bridge_south.png'), PNG.sync.write(disc(16, 16, 7)));
      expect(refreshNormals({ root })).toEqual({ written: 2, current: 0 });
      const north = () => normalProblem(readNormalsLock(root), 'core/base-kit:tiles/bridge_north', join(kit, 'tiles', 'bridge_north.png'), join(kit, 'tiles', 'bridge_north_n.png'), 'tiles/bridge_north_n.png', { width: 16, height: 16 }, join(kit, 'tiles', 'bridge_south.png'));
      expect(north()).toBeUndefined();
      expect(readNormalsLock(root).maps['core/base-kit:tiles/bridge_north']).toMatch(/^[^+]+\+[^+]+$/);

      writeFileSync(join(kit, 'tiles', 'bridge_south.png'), PNG.sync.write(disc(16, 16, 5)));
      expect(north()).toMatch(/or the piece beside it changed/);
      expect(refreshNormals({ root, names: ['tiles/bridge_south'] })).toEqual({ written: 2, current: 0 });
      expect(north()).toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('a new standing sprite', () => {
  test('is refused by the check until its map is written, with no list to add it to', () => {
    const root = mkdtempSync(join(tmpdir(), 'normals-check-'));
    try {
      cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
      cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
      const kitPath = join(root, 'kit', 'core', 'kit.json');
      const kit = JSON.parse(readFileSync(kitPath, 'utf8')) as { kit: { sprites: Record<string, Record<string, unknown>> } };
      // a fresh stump in props/, drawn as the kit's own stump, with no map beside it
      kit.kit.sprites['props/stump_fresh'] = { ...kit.kit.sprites['props/stump']!, file: 'props/stump_fresh.png' };
      writeFileSync(kitPath, JSON.stringify(kit));
      cpSync(join(root, 'kit', 'core', 'props', 'stump.png'), join(root, 'kit', 'core', 'props', 'stump_fresh.png'));
      const normals = runCheck(root).issues.filter((i) => i.where.startsWith('normals.'));
      expect(normals.map((i) => [i.where, i.level])).toEqual([['normals.props/stump_fresh', 'error']]);
      expect(normals[0]!.message).toMatch(/has no normal map/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('a map beside its sprite', () => {
  test('is never written over another sprite\'s picture', () => {
    expect(mapClash('tiles/bridge.png', new Set(['tiles/bridge.png', 'tiles/bridge_n.png']))).toMatch(/written over the sprite tiles\/bridge_n.png/);
    expect(mapClash('props/stump.png', new Set(['props/stump.png']))).toBeUndefined();
  });
});

describe("the woods' trees carry a normal map (#1204 step 4c: the plate's pieces)", () => {
  test('the valley woods sheet has a current map, and the check holds it', () => {
    expect(checkPaintedNormals()).toEqual([]);
  });

  test('each tree is its own frame: a tree is lit from its own outline, and the sheet between the trees is flat', () => {
    const sheet = PNG.sync.read(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.png')));
    const data = JSON.parse(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.json'), 'utf8')) as Record<'trees' | 'stones', { sx: number; sy: number; w: number; h: number; kind?: string }[]>;
    const map = PNG.sync.read(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods_n.png')));
    expect([map.width, map.height]).toEqual([sheet.width, sheet.height]);
    expect(map.data.equals(normalRects(sheet, [...data.trees, ...data.stones], 'painted:valley-v1.woods').data)).toBe(true);
    // a tree's left edge turns left and its right edge right
    const t = data.trees[1]!;
    const row = t.sy + Math.floor(t.h / 2);
    const opaque = (x: number) => sheet.data[(row * sheet.width + x) * 4 + 3]! > 127;
    let l = t.sx;
    while (!opaque(l)) l++;
    let r = t.sx + t.w - 1;
    while (!opaque(r)) r--;
    expect(map.data[(row * map.width + l) * 4]!).toBeLessThan(110);
    expect(map.data[(row * map.width + r) * 4]!).toBeGreaterThan(146);
  });

  test('a sheet without its map is refused', () => {
    const root = mkdtempSync(join(tmpdir(), 'loomvale-woods-'));
    try {
      mkdirSync(join(root, 'game', 'painted'), { recursive: true });
      cpSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.png'), join(root, 'game/painted/valley-v1.woods.png'));
      cpSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.json'), join(root, 'game/painted/valley-v1.woods.json'));
      expect(checkPaintedNormals(root).map((i) => i.where)).toEqual(['normals.painted:valley-v1.woods']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("the old bridge's maps run on from tile to tile (#1204: the bridge pieces)", () => {
  const sprite = (name: string) => PNG.sync.read(readFileSync(join(CONTENT_DIR, `kit/core/tiles/${name}.png`)));
  const map = (name: string) => PNG.sync.read(readFileSync(join(CONTENT_DIR, `kit/core/tiles/${name}_n.png`)));
  // pictures laid side by side (`across`) or one over another, as the world lays the bridge's tiles
  const lay = (parts: PNG[], across: boolean) => {
    const w = across ? parts.reduce((a, p) => a + p.width, 0) : parts[0]!.width;
    const h = across ? parts[0]!.height : parts.reduce((a, p) => a + p.height, 0);
    const out = new PNG({ width: w, height: h });
    let o = 0;
    for (const p of parts) {
      for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) for (let c = 0; c < 4; c++) out.data[((across ? y : y + o) * w + (across ? x + o : x)) * 4 + c] = p.data[(y * p.width + x) * 4 + c]!;
      o += across ? p.width : p.height;
    }
    return out;
  };
  // the most a normal's byte of `m` differs from the same pixel of `big` at (ox, oy), over the deck
  const apart = (m: PNG, big: PNG, ox: number, oy: number) => {
    let most = 0;
    for (let y = 0; y < m.height; y++) {
      for (let x = 0; x < m.width; x++) {
        const i = (y * m.width + x) * 4;
        const j = ((y + oy) * big.width + x + ox) * 4;
        for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(m.data[i + c]! - big.data[j + c]!));
      }
    }
    return most;
  };

  test('the open sides by name: left and right on every piece, down from a north half, up from a south half', () => {
    expect(openEdgesOf('tiles/bridge')).toEqual({ left: true, right: true, bottom: false, top: false });
    expect(openEdgesOf('tiles/bridge_broken_north')).toEqual({ left: true, right: true, bottom: true, top: false });
    expect(openEdgesOf('tiles/bridge_south')).toEqual({ left: true, right: true, bottom: false, top: true });
    expect(openEdgesOf('props/fence')).toBeUndefined();
  });

  test('a piece reads as the middle of three laid side by side: no rim where one tile meets the next', () => {
    // the whole pieces; the halves are read with the half beside them (the next test)
    for (const name of ['bridge', 'bridge_broken']) {
      const p = sprite(name);
      const row = normalSheet(lay([p, p, p], true), 3 * p.width, p.height, { left: true, right: true });
      const m = map(name);
      expect(apart(m, row, m.width, 0), name).toBeLessThanOrEqual(2);
    }
  });

  test('a north half over its south half reads as one deck, three across, whole and broken', () => {
    for (const kind of ['bridge', 'bridge_broken']) {
      const n = sprite(`${kind}_north`);
      const s = sprite(`${kind}_south`);
      const deck = normalSheet(lay([lay([n, n, n], true), lay([s, s, s], true)], false), 3 * n.width, n.height + s.height, { left: true, right: true });
      expect(apart(map(`${kind}_north`), deck, n.width / 2, 0), kind).toBeLessThanOrEqual(2);
      expect(apart(map(`${kind}_south`), deck, n.width / 2, n.height / 2), kind).toBeLessThanOrEqual(2);
    }
  });
});

describe('a crown of leaves carries no dome', () => {
  const pic = (abs: string): PNG => PNG.sync.read(readFileSync(abs));
  const fix = (name: string): PNG => pic(join(__dirname, 'fixtures', 'crown-map', `${name}.png`));

  test('a fig with the old map fails, the painting\'s own round oak beside it passes', () => {
    expect(crownLean(fix('fig-domed'), fix('fig-domed_n'))).toBeGreaterThan(1.5 * CROWN_LEAN);
    expect(Math.abs(crownLean(fix('oak-painted'), fix('oak-painted_n')))).toBeLessThan(0.05);
    expect(domeProblem('x/kit:props/fig', fix('fig-domed'), fix('fig-domed_n'))).toContain('dome');
    expect(domeProblem('x/kit:props/oak', fix('oak-painted'), fix('oak-painted_n'))).toBeUndefined();
  });

  test('a stone with a dome fails too; a barrel may be round, and so may a green dress', () => {
    const rock = disc(40, 40, 15);
    for (const name of ['rock_mossy', 'stone', 'standing_stone', 'rubble']) expect(domeProblem(`x/kit:props/${name}`, rock, normalSheet(rock))).toContain('dome');
    expect(domeProblem('x/kit:props/barrel', rock, normalSheet(rock))).toBeUndefined();
    expect(domeProblem('x/kit:props/lantern_post_stone', rock, normalSheet(rock))).toBeUndefined();
    for (const name of ['ruin_pillar', 'potted_herb']) expect(reliefOf(`x/kit:props/${name}`, fix('fig-domed')), name).toBe(NORMALS);
    expect(domeProblem('core/base-kit:chars/elf_left', fix('fig-domed'), fix('fig-domed_n'))).toBeUndefined();
  });

  test('a new leafy prop gets the leaf relief by its picture alone: no dome, relief on the leaves', () => {
    const fig = fix('fig-domed');
    expect(reliefOf('x/kit:props/plum_bush', fig)).toBe(LEAF_RELIEF);
    expect(reliefOf('x/kit:props/barrel', disc(40, 40, 15))).toBe(NORMALS);
    const map = normalSheet(fig, fig.width, fig.height, undefined, LEAF_RELIEF);
    expect(Math.abs(crownLean(fig, map))).toBeLessThan(0.1);
    let bent = 0;
    for (let i = 0; i < map.data.length; i += 4) if (Math.abs(dec(map.data[i]!)) > 0.2) bent++;
    expect(bent).toBeGreaterThan(100);
  });

  test('a sheet of pieces: a leafy piece takes the leaf relief under the sheet\'s key, and a stone by its kind', () => {
    const fig = fix('fig-domed');
    const all = { sx: 0, sy: 0, w: fig.width, h: fig.height };
    expect(Math.abs(crownLean(fig, normalRects(fig, [{ ...all, kind: 'props/plum' }], 'painted:x.cuts')))).toBeLessThan(0.1);
    const rock = disc(40, 40, 15);
    const own = { sx: 0, sy: 0, w: 40, h: 40 };
    expect(crownLean(rock, normalRects(rock, [{ ...own, kind: 'props/rubble' }], 'painted:x.cuts'))).toBeLessThan(0.1);
    expect(crownLean(rock, normalRects(rock, [{ ...own, kind: 'props/log_fallen' }], 'painted:x.cuts'))).toBeGreaterThan(0.25);
  });

  test('the leaf relief has a version of its own in the lock: a map made under another one is stale', () => {
    const kit = kitsOf().find((k) => k.id === 'ceosisrael/kit')!;
    const abs = join(kit.dir, kit.sprites['props/fig_tree']!.file);
    const lock = readNormalsLock(REPO_ROOT);
    const key = 'ceosisrael/kit:props/fig_tree';
    const problem = (row: string) => normalProblem({ ...lock, maps: { [key]: row } }, key, abs, abs.replace(/\.png$/, '_n.png'), 'x_n.png', undefined);
    expect(lock.maps[key]).toMatch(new RegExp(`\\${LEAF_MARK}$`));
    expect(problem(lock.maps[key]!)).toBeUndefined();
    expect(problem(lock.maps[key]!.replace(LEAF_MARK, '+leaf0'))).toContain('changed');
  });

  test('three trees wait with the map they had, and every other crown is refused a dome', () => {
    expect([...DOMED_CROWNS].sort()).toEqual(['core/base-kit:props/tree_oak', 'core/base-kit:props/young_tree', 'painted:valley-v1.woods']);
    const fig = fix('fig-domed');
    for (const key of [...DOMED_CROWNS, 'painted:valley-v1.woods#oak']) {
      expect(reliefOf(key, fig), key).toBe(NORMALS);
      expect(domeProblem(key, fig, fix('fig-domed_n')), key).toBeUndefined();
    }
    // the stones on the woods' sheet are stones, whatever its trees wait for
    expect(reliefOf('painted:valley-v1.woods#props/rubble', fig)).toBe(LEAF_RELIEF);
    // and its low pines, drawn after the list, never had a dome
    expect(reliefOf('painted:valley-v1.woods#props/low_pine', fig)).toBe(LEAF_RELIEF);
    expect(domeProblem('painted:valley-v1.woods#props/low_pine', fig, fix('fig-domed_n'))).toContain('dome');
    for (const key of ['x/kit:props/tree_oak', 'core/base-kit:props/tree_oak_b', 'core/base-kit:props/bush_berry', 'painted:valley-v1.cuts#props/bush_berry']) {
      expect(domeProblem(key, fig, fix('fig-domed_n')), key).toContain('dome');
    }
  });

  test('a waiting tree is a crown the land has, with a dome still on it: one that is gone or mended leaves the list', () => {
    const kit = kitsOf().find((k) => k.id === 'core/base-kit')!;
    const domed = (key: string, p: PNG, map: PNG) => isCrown(key, p) && crownLean(p, map) > CROWN_LEAN;
    const woods = paintedSheetsOf(REPO_ROOT).find((p) => p.key === 'painted:valley-v1.woods')!;
    const { trees } = JSON.parse(readFileSync(woods.data, 'utf8')) as { trees: { sx: number; sy: number; w: number; h: number }[] };
    for (const key of DOMED_CROWNS) {
      const s = kit.sprites[key.replace('core/base-kit:', '')];
      const still = s ? domed(key, pic(join(kit.dir, s.file)), pic(join(kit.dir, normalFileOf(s.file)))) : trees.some((q) => domed(key, pieceOf(pic(woods.sheet), q), pieceOf(pic(woods.map), q)));
      expect(still, key).toBe(true);
    }
  });

  test('no crown and no stone of the kit or of a painted land has a dome left, but the trees that wait', () => {
    const domed: string[] = [];
    let seen = 0;
    const look = (key: string, p: PNG, map: PNG) => {
      if (reliefOf(key, p).flat) seen++;
      if (domeProblem(key, p, map)) domed.push(key);
    };
    for (const kit of kitsOf()) for (const [name, k] of Object.entries(kit.sprites)) if (name.startsWith('props/') && normalsCover(kit.id, name)) look(`${kit.id}:${name}`, pic(join(kit.dir, k.file)), pic(join(kit.dir, normalFileOf(k.file))));
    for (const p of paintedSheetsOf(REPO_ROOT)) {
      const d = JSON.parse(readFileSync(p.data, 'utf8')) as Record<'trees' | 'pieces', { kind?: string; sx: number; sy: number; w: number; h: number }[] | undefined>;
      for (const q of d.trees ?? d.pieces ?? []) look(`${p.key}#${q.kind ?? ''}`, pieceOf(pic(p.sheet), q), pieceOf(pic(p.map), q));
    }
    expect(domed).toEqual([]);
    expect(seen).toBeGreaterThan(30);
  });
});
