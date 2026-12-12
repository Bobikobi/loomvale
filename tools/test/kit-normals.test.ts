import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, test } from 'vitest';
import { NORMALS, mapClash, normalFrame, normalProblem, normalRects, normalSheet, normalsCover, readNormalsLock } from '../src/kit/normals';
import { refreshNormals } from '../src/kit/normals-cli';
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

  test('cover the figure and the three races, the animals, and every kit sprite that stands', () => {
    expect(normalsCover('core/base-kit', 'chars/human_down')).toBe(true);
    expect(normalsCover('core/base-kit', 'chars/elf_jog_front')).toBe(true);
    expect(normalsCover('core/base-kit', 'chars/skeleton_left')).toBe(true);
    expect(normalsCover('core/base-kit', 'creatures/wolf_walk_left')).toBe(true);
    expect(normalsCover('core/base-kit', 'creatures/roe')).toBe(true);
    expect(normalsCover('core/base-kit', 'chars/elder')).toBe(false);
    expect(normalsCover('ceosisrael/kit', 'chars/human_down')).toBe(false);
    // what stands: trees, rocks, plants, houses, walls, fences, lamps, the camp fire's ring, in any kit (the bridge waits for its pieces' names: mapClash)
    for (const name of ['props/tree_oak', 'props/rock_mossy', 'props/bush_berry', 'props/house_small', 'props/ruin_wall', 'props/fence', 'props/lantern_post', 'props/campfire_lit']) expect(normalsCover('core/base-kit', name)).toBe(true);
    expect(normalsCover('ceosisrael/kit', 'props/fig_bush')).toBe(true);
    // what lies flat or is no object, and the ground
    for (const name of ['tiles/bridge', 'props/door_mat', 'props/runner', 'props/crossing_mark', 'props/fog', 'props/canopy_1', 'props/hazard_pit', 'tiles/grass', 'items/axe', 'chars/elder']) expect(normalsCover('core/base-kit', name)).toBe(false);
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
    const data = JSON.parse(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods.json'), 'utf8')) as { trees: { sx: number; sy: number; w: number; h: number }[] };
    const map = PNG.sync.read(readFileSync(join(REPO_ROOT, 'game/painted/valley-v1.woods_n.png')));
    expect([map.width, map.height]).toEqual([sheet.width, sheet.height]);
    expect(map.data.equals(normalRects(sheet, data.trees).data)).toBe(true);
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
