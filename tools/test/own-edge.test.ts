// The thin edge of the things on the ground (the owner's pick of 28.12, record hub:object-lines-1227:edge): made by the bundle on the copies, refused by the check when dark or thick.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import barkData from '../../game/src/painted-bark.json';
import zoneData from '../../game/src/painted-carried.json';
import { readBarkSet, recolour, type RawBarkSet } from '../../game/src/painted-bark-core';
import { carriedTones, dressCarried, type CarriedZones } from '../../game/src/painted-carried-core';
import type { Assembled } from '../src/assemble';
import { checkOwnEdge } from '../src/ink-check';
import { edgePixels, isInk } from '../src/kit/ink';
import { besideIn, edgeProblem, measureEdge, ownEdge, wearsOwnEdge } from '../src/kit/own-edge';

const KITS = join(import.meta.dirname, '..', '..', 'content', 'kit');
interface Row { file: string; w: number; h: number; cols?: number; density: number; clip?: unknown }
const spritesOf = (kit: string): Record<string, Row> => (JSON.parse(readFileSync(join(KITS, kit, 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, Row> } }).kit.sprites;
const core = spritesOf('core');
const load = (name: string, kit = 'core'): PNG => PNG.sync.read(readFileSync(join(KITS, kit, spritesOf(kit)[name]!.file)));
const problemOf = (png: PNG, s: Row): string | undefined => {
  const m = measureEdge(png, s.w, s.cols === undefined ? png.height : s.h);
  return m && edgeProblem(m);
};
const light = (d: Uint8Array | Buffer, p: number): number => d[p * 4]! + d[p * 4 + 1]! + d[p * 4 + 2]!;

describe('the bad cases: the line the owner turned down', () => {
  it('today\'s bag, with its ink line, is refused', () => {
    expect(problemOf(load('items/satchel'), core['items/satchel']!)).toMatch(/still the dark ink line/);
  });

  it('a line of three pixels with only its outer one mended is refused as thick', () => {
    const png = load('props/counter');
    const s = core['props/counter']!;
    for (const p of edgePixels(png, s.w, s.h)) png.data.set([110, 70, 40], p * 4);
    expect(problemOf(png, s)).toMatch(/thick/);
  });

  it('a line that is near-black along four tenths of its length is refused, though its middle pixel is not dark', () => {
    const png = load('items/satchel');
    const s = core['items/satchel']!;
    ownEdge(png, s.w, s.h);
    const edge = edgePixels(png, s.w, s.h);
    for (const p of edge.slice(0, Math.floor(edge.length * 0.4))) png.data.set([16, 16, 24], p * 4);
    expect(problemOf(png, s)).toMatch(/dark in part/);
  });

  it('a near-black line that is not the ink is refused as dark', () => {
    const png = load('items/satchel');
    const s = core['items/satchel']!;
    ownEdge(png, s.w, s.h);
    for (const p of edgePixels(png, s.w, s.h)) png.data.set([16, 16, 24], p * 4);
    expect(problemOf(png, s)).toMatch(/dark/);
  });
});

describe('the thin edge', () => {
  for (const kit of ['core', 'ceosisrael']) {
    it(`${kit}: every prop and item passes, and no pixel is added or cleared`, () => {
      const bad: string[] = [];
      for (const [name, s] of Object.entries(spritesOf(kit))) {
        if (!wearsOwnEdge(name, s)) continue;
        const png = load(name, kit);
        const before = Buffer.from(png.data);
        ownEdge(png, s.w, s.cols === undefined ? png.height : s.h);
        for (let i = 3; i < before.length; i += 4) if (before[i] !== png.data[i]) throw new Error(`${name}: alpha moved`);
        const problem = problemOf(png, s);
        if (problem) bad.push(`${name}: ${problem}`);
      }
      expect(bad).toEqual([]);
    });
  }

  it('a post drawn in solid ink gets a coloured rim, never one darker than the ink', () => {
    const png = load('props/jar_shelf');
    const s = core['props/jar_shelf']!;
    const inked = edgePixels(png, s.w, s.h).filter((p) => isInk(png, p));
    ownEdge(png, s.w, s.h);
    // the trial made the ink deeper than the line the colour of its rim: half the ink's own light
    const ink = 0x1b + 0x1a + 0x2e;
    expect(inked.filter((p) => light(png.data, p) <= ink / 2 + 2).length).toBe(0);
  });

  it('animals, flames, things of the air, figures, tiles and clips keep what they have', () => {
    const rich = { density: 4 };
    for (const n of ['props/shop_cat', 'props/flame_licking_a', 'props/torch_flame_14', 'props/air_leaf', 'props/air_butterfly', 'props/mira_flame_a', 'props/candle_flame', 'chars/human_idle_front', 'creatures/crow_idle_left', 'tiles/grass']) expect(wearsOwnEdge(n, rich), n).toBe(false);
    expect(wearsOwnEdge('props/hazard_wolf', { density: 1 })).toBe(false);
    expect(wearsOwnEdge('items/satchel', { density: 4, clip: {} })).toBe(false);
    for (const n of ['props/campfire_lit', 'props/tree_oak', 'items/satchel', 'items/torch', 'props/wolf_den', 'props/stairs']) expect(wearsOwnEdge(n, rich), n).toBe(true);
  });

  it('the check names a prop whose line the bundle cannot mend, and passes the same prop in ink', () => {
    const s = core['items/satchel']!;
    const dir = mkdtempSync(join(tmpdir(), 'own-edge-'));
    const at = (file: string): Assembled => ({ kits: { t: { dir, rel: 'content/kit/t', sprites: { 'props/x': { file, w: s.w, h: s.h, frames: 1, density: 4 } } } } }) as unknown as Assembled;
    const png = load('items/satchel');
    writeFileSync(join(dir, 'ink.png'), PNG.sync.write(png));
    for (const p of edgePixels(png, s.w, s.h)) png.data.set([16, 16, 24], p * 4);
    writeFileSync(join(dir, 'other.png'), PNG.sync.write(png));
    expect(checkOwnEdge(at('ink.png'))).toEqual([]);
    expect(checkOwnEdge(at('other.png')).map((i) => [i.level, i.where])).toEqual([['error', 'art.edge.t:props/x']]);
    // the same drawing, its spec entry asking for no outline: it has no line to thin
    const asked = at('other.png');
    const kit = asked.kits.t as unknown as { dir: string; sprites: Record<string, { source?: unknown }> };
    kit.dir = join(dir, 'content/kit/t');
    mkdirSync(kit.dir, { recursive: true });
    writeFileSync(join(kit.dir, 'other.png'), readFileSync(join(dir, 'other.png')));
    writeFileSync(join(dir, 'spec.json'), JSON.stringify({ entries: [{ name: 'x', outline: false }] }));
    writeFileSync(join(dir, 'made.jsonl'), `${JSON.stringify({ name: 'x', spec: 'spec.json' })}\n`);
    expect(checkOwnEdge(asked)).toHaveLength(1);
    kit.sprites['props/x']!.source = { spec: 'spec.json', manifest: 'made.jsonl:1' };
    expect(checkOwnEdge(asked)).toEqual([]);
    rmSync(dir, { recursive: true });
  });
});

describe('the stone in the hands keeps the land\'s colours when the ground\'s stone wears the thin edge', () => {
  const zones = zoneData as unknown as CarriedZones;
  const valley = (barkData as unknown as Record<string, RawBarkSet>)['valley-v1']!;
  // one land has a painting's colours today; the second is the same data with its red and blue changed over, a cold land
  const swap = (hex: string): string => hex.replace(/([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/gi, '$3$2$1');
  const cold: RawBarkSet = { ...valley, ramps: Object.fromEntries(Object.entries(valley.ramps).map(([k, v]) => [k, swap(v as unknown as string)])) as unknown as RawBarkSet['ramps'] };
  const s = core['items/stone']!;
  const inked = load('items/stone');
  const thin = load('items/stone');
  ownEdge(thin, s.w, s.h);
  const tonesOn = (png: PNG, raw: RawBarkSet): Map<number, number> | undefined => {
    const px = new Uint8ClampedArray(png.data);
    return carriedTones(px, recolour(px, png.width, png.height, 'stone', readBarkSet(raw)).data, png.width);
  };

  it('the thin stone has no ink on its edge, and the tones are still all there', () => {
    expect(edgePixels(thin, s.w, s.h).filter((p) => isInk(thin, p))).toEqual([]);
    for (const land of [valley, cold]) expect(tonesOn(thin, land)?.size).toBe(3);
  });

  it('lifted on two lands: each gives its own colours, near the ones the inked stone gave', () => {
    const sheet = PNG.sync.read(readFileSync(join(KITS, 'core', 'chars', 'elf_carry_front.png')));
    const px = new Uint8ClampedArray(sheet.data);
    const warmOf = (land: RawBarkSet): number => {
      const tones = tonesOn(thin, land)!;
      const was = tonesOn(inked, land)!;
      for (const grey of [0x8f94a8, 0x5d6177]) for (const k of [16, 8, 0]) expect(Math.abs(((tones.get(grey)! >> k) & 255) - ((was.get(grey)! >> k) & 255))).toBeLessThan(24);
      const out = dressCarried(px, sheet.width, sheet.height, 192, zones['elf_carry_front']!, tones);
      let sum = 0;
      let n = 0;
      for (let i = 0; i < px.length / 4; i++) if (light(px as unknown as Uint8Array, i) !== light(out as unknown as Uint8Array, i)) {
        sum += out[i * 4]! - out[i * 4 + 2]!;
        n++;
      }
      expect(n).toBeGreaterThan(5000);
      return sum / n;
    };
    expect(warmOf(valley)).toBeGreaterThan(0);
    expect(warmOf(cold)).toBeLessThan(0);
  });

  it('the pixels beside the clear ones are the edge the tone is read from', () => {
    expect(edgePixels(thin, s.w, s.h).every((p) => besideIn(thin, p, s.w, s.h).length < 4)).toBe(true);
  });
});
