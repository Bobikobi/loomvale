// The kit's stones and bushes among the painting's own (public #1660): a kit piece keeps no near-black ring, and no kit stone stands in the painted valley in the kit's own grey-violet without being
// named here. The numbers come from the kit's pictures through the same recolour the game runs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import barkData from '../../game/src/painted-bark.json';
import { barkNameOf, kindOf, labOf, readBarkSet, recolour, type RawBarkSet } from '../../game/src/painted-bark-core';

const ROOT = join(import.meta.dirname, '..', '..');
const set = readBarkSet((barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!);
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

/** The median, over a piece's edge pixels, of the darkest L* within 2 px inside the edge: how dark its outline reads. */
function rim(data: Uint8ClampedArray, w: number, h: number): number {
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h || data[(y * w + x) * 4 + 3]! < 128 ? -1 : y * w + x);
  const L = (i: number): number => labOf(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!)[0];
  const out: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (at(x, y) < 0 || [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].every((i) => i >= 0)) continue;
    let low = 100;
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (at(x + u, y + v) >= 0) low = Math.min(low, L(at(x + u, y + v)));
    out.push(low);
  }
  return out.sort((a, b) => a - b)[out.length >> 1]!;
}

/** The same number on the painting's own pieces, uncut: 8 land boulders 25 to 39 (median 31); 20 bushes, median 24 on the upper rim and 21 on the lower. A band with two sides: a ring too dark is ink, one too light has no form. */
const BAND: Readonly<Record<string, readonly [number, number]>> = { stone: [25, 39], loose: [25, 39], boulder: [25, 39], bush: [21, 32] };

/** Placed pieces drawn in a stone ramp that keep the kit's colours, each with its reason. */
const KEEPS: Readonly<Record<string, string>> = {
  broken_statue: 'the statue keeps its own grey (the manager, 2026-12-06)',
  campfire_unlit: 'a hearth people built, with its own light',
  hazard_pit: 'a hole in the ground, not a stone on it',
};

describe('the outline of a kit piece in the painting\'s colours', () => {
  for (const [piece, kind] of Object.entries(set.pieces).filter(([, k]) => BAND[k])) {
    it(`${piece}: its rim is as dark as the painted ${kind}'s, and the kit's own is not`, () => {
      const png = PNG.sync.read(readFileSync(join(ROOT, 'content', 'kit', 'core', barkNameOf(`items/${piece}`) ? 'items' : 'props', `${piece}.png`)));
      const px = new Uint8ClampedArray(png.data);
      const dressed = recolour(px, png.width, png.height, piece, set).data;
      const [low, high] = BAND[kind]!;
      expect(rim(px, png.width, png.height)).toBeLessThan(low);
      expect(rim(dressed, png.width, png.height)).toBeGreaterThanOrEqual(low);
      expect(rim(dressed, png.width, png.height)).toBeLessThanOrEqual(high);
      for (let i = 3; i < px.length; i += 4) if (dressed[i] !== px[i]) throw new Error(`alpha moved at ${i}`);
    });
  }
});

describe('the kit stones of the valley', () => {
  // by the painted boulders at noon in the game (look lead, 2026-12-23): ranked evenly these pieces were a broad pale face among shaded boulders
  it('the lying stones are as dark as the painted boulders beside them, and ranked evenly they were not', () => {
    const flat = { ...set, kinds: { ...set.kinds, loose: { ...set.kinds['loose']!, tone: 1 }, boulder: { ...set.kinds['boulder']!, tone: 1 } } };
    const loose = Object.entries(set.pieces).filter(([, k]) => k === 'loose' || k === 'boulder').map(([p]) => p);
    expect(loose.sort()).toEqual(['rock_mossy', 'rock_stones', 'rubble', 'stone', 'stone_small']);
    for (const piece of loose) {
      const png = PNG.sync.read(readFileSync(join(ROOT, 'content', 'kit', 'core', barkNameOf(`items/${piece}`) ? 'items' : 'props', `${piece}.png`)));
      const px = new Uint8ClampedArray(png.data);
      const mean = (s: typeof set): number => {
        const d = recolour(px, png.width, png.height, piece, s).data;
        const L: number[] = [];
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]! >= 128 && (d[i] !== px[i] || d[i + 1] !== px[i + 1] || d[i + 2] !== px[i + 2])) L.push(labOf(d[i]!, d[i + 1]!, d[i + 2]!)[0]);
        return L.reduce((a, b) => a + b, 0) / L.length;
      };
      expect(mean(set), piece).toBeGreaterThan(39);
      expect(mean(set), piece).toBeLessThan(50);
      expect(mean(flat), piece).toBeGreaterThan(52);
    }
  });

  // look lead, 2026-12-23: beside the marked stone the large one's cracks had washed out into its lit face, and its specks were dark dots on it
  it('the large stone keeps its cracks dark and its specks near its face, and nothing else of it changes', () => {
    const png = PNG.sync.read(readFileSync(join(ROOT, 'content', 'kit', 'core', 'items', 'stone.png')));
    const px = new Uint8ClampedArray(png.data);
    const plain = recolour(px, png.width, png.height, 'stone', { ...set, pieces: { ...set.pieces, stone: 'loose' } }).data;
    const now = recolour(px, png.width, png.height, 'stone', set).data;
    const L = (d: Uint8ClampedArray, i: number): number => labOf(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!)[0];
    const moved = [...Array(png.width * png.height).keys()].filter((i) => [0, 1, 2].some((k) => plain[i * 4 + k] !== now[i * 4 + k]));
    const cracks = moved.filter((i) => L(now, i) < 33);
    expect(cracks.length).toBeGreaterThan(100);
    for (const i of cracks) expect(L(now, i)).toBeLessThan(L(plain, i));
    // what else moved is a speck and the pixels beside it: none is a dark dot any more
    for (const i of moved.filter((q) => !cracks.includes(q))) expect(L(now, i)).toBeGreaterThan(38);
    expect(moved.length).toBeLessThan((png.width * png.height) / 8);
    expect(rim(now, png.width, png.height)).toBe(rim(plain, png.width, png.height));
  });

  it('no kind lifts its ink so far that the dark half of the piece becomes one colour', () => {
    for (const [name, kind] of Object.entries(set.kinds)) expect((kind as { inkFloor?: number }).inkFloor ?? 0, name).toBeLessThanOrEqual(0.4);
  });

  it('the darkest quarter of a lying stone keeps its steps: its creases and its shaded side do not fall on one colour', () => {
    for (const [piece] of Object.entries(set.pieces).filter(([, k]) => k === 'loose' || k === 'boulder')) {
      const png = PNG.sync.read(readFileSync(join(ROOT, 'content', 'kit', 'core', barkNameOf(`items/${piece}`) ? 'items' : 'props', `${piece}.png`)));
      const px = new Uint8ClampedArray(png.data);
      const d = recolour(px, png.width, png.height, piece, set).data;
      const L: number[] = [];
      for (let i = 0; i < d.length; i += 4) if (d[i + 3]! >= 128 && (d[i] !== px[i] || d[i + 1] !== px[i + 1] || d[i + 2] !== px[i + 2])) L.push(labOf(d[i]!, d[i + 1]!, d[i + 2]!)[0]);
      L.sort((a, b) => a - b);
      expect(L[L.length >> 2]! - L[0]!, piece).toBeGreaterThan(5); // the power alone, without the half of the ranking beside it, gave 2
    }
  });

  it('each placed piece drawn in a stone ramp takes the painting\'s stone colours, or is named in KEEPS', () => {
    const sprites = (JSON.parse(read('content/kit/core/kit.json')) as { kit: { sprites: Record<string, { ramps?: string[] }> } }).kit.sprites;
    const map = (JSON.parse(read('content/core/map.json')) as { map: { props: { sprite: string }[] } }).map;
    const placed = new Set(map.props.map((p) => p.sprite));
    const dir = 'content/core/resources';
    for (const f of readdirSync(join(ROOT, dir))) for (const m of read(`${dir}/${f}`).matchAll(/core\/base-kit:props\/\w+/g)) placed.add(m[0]);
    const stones = [...placed].filter((s) => s.startsWith('core/base-kit:props/') && sprites[s.slice('core/base-kit:'.length)]?.ramps?.includes('stone')).map((s) => s.slice(s.lastIndexOf('/') + 1));
    expect(stones.length).toBeGreaterThanOrEqual(4);
    expect(stones.filter((s) => !kindOf(set, s) && !KEEPS[s])).toEqual([]);
  });

  it('each loose stone that lies in the valley or is thrown takes them too, by the picture the stone layer draws', () => {
    const { params } = JSON.parse(read('content/core/params.json')) as { params: { liftables: Record<string, { sprite: string }> } };
    const map = (JSON.parse(read('content/core/map.json')) as { map: { stones: { spots: { kind: string }[] } } }).map;
    const lying = [...new Set(map.stones.spots.map((s) => params.liftables[s.kind]!.sprite))];
    expect(lying.length).toBeGreaterThanOrEqual(2);
    expect(lying.filter((s) => !kindOf(set, barkNameOf(s) ?? ''))).toEqual([]);
    // the layer asks the painted land for the picture wherever it makes one: a direct kitImage of a ref would be the kit's grey again
    const layer = read('game/src/scenes/stones.ts');
    expect(layer.match(/kitImage\(this\.scene/g)!.length).toBe(layer.match(/kitImage\(this\.scene[^;]*skinAt\(/g)!.length);
  });
});
