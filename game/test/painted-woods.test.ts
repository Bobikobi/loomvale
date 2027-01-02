import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PaintedWoods, readWoods, shadeBox, shadeBoxAt, woodsFeet, type WoodsData, type WoodsLoad } from '../src/painted-woods';
import { windowSort } from '../src/see-waist';

// painted-woods.ts takes Phaser's classes and constants at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const dir = join(__dirname, '..', 'painted');
const data = JSON.parse(readFileSync(join(dir, 'valley-v1.woods.json'), 'utf8')) as WoodsData;
const png = readFileSync(join(dir, 'valley-v1.woods.png'));
const scene = { width: 2483, height: 1792 };

afterEach(() => vi.unstubAllGlobals());

type Cut = { i: number; kind: string; x0: number; y0: number; w: number; h: number; fy: number };
/** The cut pieces (trees aside: their box is mostly air) whose box holds a tree's trunk and whose foot row lies in front of the trunk's by `by` rows or fewer: drawn over the trunk by a hair, not because they stand before it. */
const overByAHair = (trees: WoodsData['trees'], cuts: readonly Cut[], by = 4): string[] =>
  trees.flatMap((t) => cuts.filter((o) => !/oak|pine/.test(o.kind) && o.fy + 1 - t.y >= 0 && o.fy + 1 - t.y <= by && o.x0 < t.x + t.r && o.x0 + o.w > t.x - t.r && o.y0 < t.y).map((o) => `${o.i} over ${t.id}`));

describe('the valley\'s woods file', () => {
  it('has no trunk under a cut piece that ends in the same row (a new cut made the stones by the beach 3 rows taller, and they lay over an oak)', () => {
    const cuts = (JSON.parse(readFileSync(join(dir, '..', 'public', 'painted', 'valley-v1', 'scene.json'), 'utf8')) as { objects: Cut[] }).objects;
    expect(overByAHair(data.trees, cuts)).toEqual([]);
    expect(overByAHair(data.trees.map((t) => (t.id === 'w09' ? { ...t, y: 579 } : t)), cuts)).toEqual(['153 over w09']);
  });
  it('is a sheet of its own size with every tree\'s frame inside it and its foot inside the frame', () => {
    expect(data.format).toBe(1);
    expect(data.scene).toBe('valley-v1');
    // the PNG's header names the sheet's size
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([data.sheet.w, data.sheet.h]);
    const ids = new Set<string>();
    for (const t of data.trees) {
      expect(ids.has(t.id)).toBe(false);
      ids.add(t.id);
      expect(t.sx).toBeGreaterThanOrEqual(0);
      expect(t.sy).toBeGreaterThanOrEqual(0);
      expect(t.sx + t.w).toBeLessThanOrEqual(data.sheet.w);
      expect(t.sy + t.h).toBeLessThanOrEqual(data.sheet.h);
      expect(t.fx).toBeGreaterThan(0);
      expect(t.fx).toBeLessThan(t.w);
      expect(t.fy).toBeLessThanOrEqual(t.h);
      expect(t.cw).toBeLessThanOrEqual(t.w);
      expect(t.x).toBeGreaterThan(0);
      expect(t.y).toBeLessThan(scene.height);
      expect(t.x).toBeLessThan(scene.width);
    }
  });

  it('keeps the owner\'s notes of 06.12 as numbers: no trunk north of scene row 390 (none up toward the town), no two trunks in one spot', () => {
    expect(Math.min(...data.trees.map((t) => t.y))).toBeGreaterThanOrEqual(390);
    const feet = woodsFeet(data);
    for (let i = 0; i < feet.length; i++) {
      for (let j = i + 1; j < feet.length; j++) {
        const [ax, ay, ar] = feet[i]!;
        const [bx, by, br] = feet[j]!;
        expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(ar + br);
      }
    }
  });

  it('sets no tree within 5 tiles of its own copy (half the view; the owner\'s rule of 07.12: no recognisable object twice close together)', () => {
    const near: string[] = [];
    data.trees.forEach((a, i) => {
      for (const b of data.trees.slice(i + 1)) if (a.src === b.src && Math.hypot(a.x - b.x, a.y - b.y) <= 5 * 64) near.push(`${a.id} ${b.id}: plate piece ${a.src}`);
    });
    expect(near).toEqual([]);
  });

  it('is a thinned wood of every age, not a wall: the plate\'s own trees young most, a few mid, an old one or two', () => {
    const by = (a: string): number => data.trees.filter((t) => typeof t.src === 'number' && t.age === a).length;
    expect(by('young')).toBeGreaterThan(by('mid'));
    expect(by('mid')).toBeGreaterThan(0);
    expect(by('old')).toBeGreaterThan(0);
    expect(by('old')).toBeLessThan(by('mid'));
  });

  it('has young growth among the new trees too, and shows nearly every drawing once', () => {
    const fresh = data.trees.filter((t) => t.kind === 'props/new_tree');
    expect(fresh.some((t) => t.age === 'young')).toBe(true);
    expect(fresh.length - new Set(fresh.map((t) => t.src)).size).toBeLessThanOrEqual(2);
  });
});

describe('the low pines (the owner\'s yes of 28.12: drawn for the valley, in its own pines\' colours)', () => {
  const pines = data.trees.filter((t) => t.kind === 'props/low_pine');

  it('are one drawing, set once: a shape this plain to know has no twin in the valley (the other two went with the old wood, 2027-01-02)', () => {
    expect(pines.map((t) => t.id)).toEqual(['low-pine-spreading']);
    // the size the owner chose, art px
    expect(pines.map((t) => [t.w, t.h])).toEqual([[145, 112]]);
  });

  it('replace no tree: the plate\'s own stand beside it', () => {
    expect(data.trees.filter((t) => typeof t.src === 'number')).toHaveLength(21);
  });

  it('stop her by a trunk as every tree of the woods does', () => {
    const feet = woodsFeet(data);
    for (const t of pines) expect(feet).toContainEqual([t.x, t.y - 1, t.r]);
  });
});

describe('the stones laid again from the plate', () => {
  const stones = data.stones ?? [];

  it('lie on the sheet beside the trees, no two frames over one another, and each sorts over its lowest row', () => {
    expect(stones.map((s) => s.id)).toEqual(['arch-fall-north', 'arch-fall-seam', 'arch-fall-west', 'arch-fall-east', 'arch-loose-head', 'arch-loose-west', 'arch-loose-east', 'arch-loose-corner', 'nook-w', 'nook-c', 'nook-e', 'moor-fall', 'terr-fall', 'wood-rubble']);
    // the two before the rubble (the blocks that lay inside an old oak's picture) are two of the nook's laid a second time, from the same frame
    const again = stones.slice(11, 13).map((s) => stones.findIndex((o) => o.sx === s.sx && o.sy === s.sy && o.w === s.w && o.h === s.h));
    expect(again).toEqual([8, 9]);
    const frames = [...data.trees, ...stones.filter((_, i) => i !== 11 && i !== 12)];
    for (const s of stones) {
      expect(s.sx + s.w).toBeLessThanOrEqual(data.sheet.w);
      expect(s.sy + s.h).toBeLessThanOrEqual(data.sheet.h);
      expect(s.fy).toBeLessThan(s.h);
      for (const o of frames) if (o !== s && !(o.sx === s.sx && o.sy === s.sy)) expect(s.sx >= o.sx + o.w || o.sx >= s.sx + s.w || s.sy >= o.sy + o.h || o.sy >= s.sy + s.h, `${s.id} ${o.id}`).toBe(true);
    }
    // the sheet stays inside one 1024 x 256 texture
    expect(data.sheet.w * data.sheet.h).toBeLessThanOrEqual(1024 * 256);
  });

  it('the fall is drawn from the north to the south, and no picture\'s lowest row lies under one drawn after it', () => {
    const fall = stones.filter((s) => s.id.startsWith('arch-fall'));
    const low = fall.map((s) => s.y - s.fy + s.h);
    expect(low).toEqual([618, 658, 687, 692]);
    // the game draws them in the order of `y`: the nearer over the farther
    expect(fall.map((s) => s.y)).toEqual([...fall.map((s) => s.y)].sort((a, b) => a - b));
  });

  it('stop nobody by a trunk of their own', () => {
    expect(woodsFeet(data)).toHaveLength(data.trees.length);
  });

  it('leave the picture with the restore that clears them, and stay without it', () => {
    const woods = new PaintedWoods({ data } as WoodsLoad, 4);
    const shown: boolean[] = [];
    const pieces = [...data.trees, ...stones];
    // the sprites as build() makes them, without the engine
    Object.assign(woods, { sprites: pieces.map((_, k) => ({ setVisible: (v: boolean) => void (shown[k] = v) })), feetOf: pieces });
    const lit = (): boolean => true;
    woods.step(lit, new Set());
    expect(shown.every((v) => v)).toBe(true);
    // a part of the fall goes alone, and all of it goes together
    for (const gone of [['arch-fall-west'], ['arch-fall-north', 'arch-fall-seam', 'arch-fall-west', 'arch-fall-east']]) {
      woods.step(lit, new Set(gone));
      expect(pieces.filter((_, k) => !shown[k]).map((p) => p.id)).toEqual(gone);
    }
    // behind stones the window is stone's, behind a tree it is leaves'
    expect(woods.sprites.map((s) => windowSort(woods.windowKind(s)))).toEqual(pieces.map((p) => (stones.includes(p as (typeof stones)[number]) ? 'waist' : 'leaves')));
    expect(woods.sprites.map((s) => woods.lies(s))).toEqual(pieces.map((p) => stones.includes(p as (typeof stones)[number])));
  });
});

describe('the pure parts', () => {
  it('a trunk disc sits one row above the foot, with the tree\'s own radius', () => {
    const t = data.trees[0]!;
    expect(woodsFeet(data)[0]).toEqual([t.x, t.y - 1, t.r]);
    expect(woodsFeet(data)).toHaveLength(data.trees.length);
  });

  it('the shade under a crown is one ellipse for every tree: wider than the crown, low, a little toward the sun', () => {
    expect(shadeBox(100, 50, 20)).toEqual({ x: 101.2, y: 48.8, w: 25, h: 12.4 });
  });

  it('L12: at the reference sun a crown\'s shade is exactly the plain one and level; the morning slides it left, the evening right and long, turned along the shadow', () => {
    const plain = shadeBox(100, 50, 20);
    expect(shadeBoxAt(100, 50, 20)).toEqual({ ...plain, rot: 0 });
    // the valley's own sun (the shadow's shear at 13:00, 09:00 and 17:00 as the game's table gives it)
    const ref = { sx: 0.13, sy: -0.3, length: Math.hypot(0.13, 0.3) };
    const am = { sx: -0.35, sy: -0.395, length: Math.hypot(0.35, 0.395) };
    const pm = { sx: 0.76, sy: -0.41, length: Math.hypot(0.76, 0.41) };
    expect(shadeBoxAt(100, 50, 20, ref, ref)).toEqual({ ...plain, rot: 0 });
    const a = shadeBoxAt(100, 50, 20, am, ref);
    const p = shadeBoxAt(100, 50, 20, pm, ref);
    expect(a.x).toBeLessThan(plain.x);
    expect(p.x).toBeGreaterThan(plain.x);
    // longer toward evening than at noon, the same height, and the long side leans with the shadow (clockwise in the morning, counter-clockwise in the evening)
    expect(p.w).toBeGreaterThan(plain.w * 1.3);
    expect(p.w).toBeGreaterThan(a.w);
    expect(a.w).toBeGreaterThanOrEqual(plain.w);
    expect(p.h).toBe(plain.h);
    expect(a.rot).toBeGreaterThan(0);
    expect(p.rot).toBeLessThan(0);
    // a shadow shorter than the reference's never shrinks the shade
    expect(shadeBoxAt(100, 50, 20, { sx: 0, sy: -0.1, length: 0.1 }, ref).w).toBe(plain.w);
  });

  it('a land with no woods, or a page that asks for the plain land, reads none', async () => {
    const answers = vi.fn(async () => ({ ok: false, status: 404 }));
    vi.stubGlobal('fetch', answers);
    expect(await readWoods('painted/x')).toBeUndefined();
    expect(answers).toHaveBeenCalledWith('painted/x/woods.json');
    answers.mockClear();
    expect(await readWoods('painted/x', true)).toBeUndefined();
    expect(answers).not.toHaveBeenCalled();
  });

  it('a woods file whose sheet is missing reads none: the land draws as it did', async () => {
    vi.stubGlobal('fetch', async (url: string) => (url.endsWith('.json') ? { ok: true, json: async () => data } : { ok: false, status: 404 }));
    expect(await readWoods('painted/x')).toBeUndefined();
  });
});

describe('the woods in the night\'s pool', () => {
  // a canvas of w x h whose pixels are `px` (RGBA), counting how often it is read
  const canvasOf = (w: number, h: number, px: number[]) => {
    const reads = { n: 0 };
    const c = { width: w, height: h, getContext: () => ({ getImageData: () => (reads.n++, { data: new Uint8ClampedArray(px) }) }) };
    return { c: c as unknown as HTMLCanvasElement, reads };
  };
  const tiny: WoodsData = { format: 1, scene: 'x', sheet: { w: 2, h: 1 }, trees: [], shade: { objects: [], strength: 0.3 } };

  it('a tree is lit by the sheet\'s own normal map, its alpha and colours the sheet\'s, read once', () => {
    const sheet = canvasOf(2, 1, [200, 180, 40, 255, 0, 0, 0, 0]);
    const normal = canvasOf(2, 1, [128, 128, 255, 255, 90, 128, 230, 255]);
    const woods = new PaintedWoods({ data: tiny, sheet: sheet.c, normal: normal.c } as WoodsLoad, 4);
    const m = woods.maps()!;
    expect([m.nw, m.nh, m.aw, m.ah]).toEqual([2, 1, 2, 1]);
    expect([...m.alpha]).toEqual([255, 0]);
    expect([...m.normal]).toEqual([128, 128, 255, 255, 90, 128, 230, 255]);
    expect(m.colours).toBeDefined();
    // one normal a sheet pixel: the pool reads the map at the texel's own place, not at half (pool-casters.ts `full`)
    expect(m.full).toBe(true);
    expect(woods.maps()).toBe(m);
    expect([sheet.reads.n, normal.reads.n]).toEqual([1, 1]);
  });

  it('a sheet with no normal map gives none: its trees stay in the ground\'s light as before', () => {
    const sheet = canvasOf(2, 1, [200, 180, 40, 255, 0, 0, 0, 0]);
    const woods = new PaintedWoods({ data: tiny, sheet: sheet.c } as WoodsLoad, 4);
    expect(woods.maps()).toBeUndefined();
    expect(woods.maps()).toBeUndefined();
    expect(sheet.reads.n).toBe(1);
  });
});

describe('the soft shade under a kit tree\'s crown', () => {
  const tiny: WoodsData = { format: 1, scene: 'x', sheet: { w: 2, h: 1 }, trees: [], shade: { objects: [], strength: 0.3 } };

  /** A land with one kit tree; `run` draws `ms` of game time in frames of 10 and gives the shade's alpha. */
  function land(first = 'oak') {
    let alpha = 1;
    const im: Record<string, unknown> = new Proxy({}, { get: (_t, k) => (k === 'setAlpha' ? (a: number) => ((alpha = a), im) : k === 'x' || k === 'y' ? 0 : () => im) });
    const world = { textures: { addCanvas: () => ({ add: () => undefined, setFilter: () => undefined }), exists: () => true }, add: { image: () => im }, noCast: new Set() };
    const woods = new PaintedWoods({ data: tiny, sheet: {} } as unknown as WoodsLoad, 4);
    woods.build(world as never, 0, 0);
    const tree = { active: true, texture: { key: first }, getBounds: () => ({ centerX: 10, bottom: 20, width: 24 }) };
    woods.shadeKit(tree as never, (key) => /^(oak|fig|fig-picked)$/.test(key));
    const run = (ms: number, cloud: (() => number) | null = null): number => {
      for (let t = 0; t < ms; t += 10) woods.stepCrowns(10);
      woods.fade(cloud);
      return alpha;
    };
    return { tree, run, woods };
  }

  it('goes with the felled crown: whole at the last blow, half gone while the crown lies, nothing after it', () => {
    const { tree, run } = land();
    expect(run(500)).toBe(1);
    tree.texture.key = 'stump';
    expect(run(200)).toBe(1);
    const lying = run(570);
    expect(lying).toBeGreaterThan(0.4);
    expect(lying).toBeLessThan(0.6);
    // the crown's picture is gone 1270 ms after the blow
    expect(run(520)).toBe(0);
    // the stump and the young tree keep nothing, under a cloud too
    expect(run(60_000, () => 0.3)).toBe(0);
    tree.texture.key = 'young';
    expect(run(5000)).toBe(0);
  });

  it('comes back when the tree stands grown again', () => {
    const { tree, run } = land();
    tree.texture.key = 'stump';
    run(2000);
    tree.texture.key = 'oak';
    const half = run(500);
    expect(half).toBeGreaterThan(0.4);
    expect(half).toBeLessThan(0.6);
    expect(run(800)).toBe(1);
    expect(run(10, () => 0.25)).toBeCloseTo(0.75, 5);
  });

  it('is not there at all on a land met with the stump, and comes back there too', () => {
    const { tree, run, woods } = land();
    tree.texture.key = 'stump';
    woods.crownsStand();
    expect(run(10)).toBe(0);
    tree.texture.key = 'oak';
    expect(run(1300)).toBe(1);
  });

  it('stays under a picked fig, which keeps its crown', () => {
    const { tree, run } = land('fig');
    tree.texture.key = 'fig-picked';
    expect(run(5000)).toBe(1);
  });
});

it('the soft crown shade moves and shrinks about the foot', () => {
  const image = {
    setPosition: vi.fn().mockReturnThis(),
    setDisplaySize: vi.fn().mockReturnThis(),
    setRotation: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
  };
  const q = { im: image, x: 60, y: 40, width: 24, plate: 7 };
  const woods = new PaintedWoods({ data } as WoodsLoad, 4);
  Object.assign(woods, { shades: [q], plateShades: new Map([[7, q]]) });
  woods.plateShade(7, 0.5, [40, 80]);
  const expected = shadeBoxAt(50, 60, 12);
  expect(image.setPosition).toHaveBeenCalledWith(expected.x, expected.y);
  expect(image.setDisplaySize).toHaveBeenCalledWith(expected.w, expected.h);
});
