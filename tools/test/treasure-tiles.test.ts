/** A slot may name the tiles its nodes or dig spots stand on (`tiles`, for a slot whose picture hides some of its ground): the check holds each one. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { layoutInstances, npcTile } from '@game/kernel';
import { runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';

const root = mkdtempSync(join(tmpdir(), 'loomvale-tiles-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
const FILE = join(root, 'core', 'map.json');
const shipped = readFileSync(FILE, 'utf8');
interface Slot { id: string; x: number; y: number; w: number; h: number; tiles?: { x: number; y: number; dx?: number }[]; tiles_for?: string }

/** What the check says of the hall's spots standing on these tiles, with anything else done to the map's slots first. */
function said(tiles: [number, number][], change: (slot: (id: string) => Slot) => void = () => {}): string[] {
  const json = JSON.parse(shipped);
  const slot = (id: string): Slot => json.map.slots.find((s: Slot) => s.id === id);
  slot('core/ruins-hall').tiles = tiles.map(([x, y]) => ({ x, y }));
  change(slot);
  writeFileSync(FILE, JSON.stringify(json, null, 2));
  return runCheck(root).issues.filter((i) => /^map\.slots\.\d+\.tiles/.test(i.where)).map((i) => i.message);
}

describe('the tiles a slot names', () => {
  const good: [number, number][] = [[23, 19], [25, 19], [24, 18], [27, 22], [27, 19], [28, 19]];

  it('are where its spots stand, in their order', () => {
    const b = runCheck().assembled.bundle!;
    const { tiles } = b.map.slots.find((o) => o.id === 'core/ruins-hall')!;
    expect(tiles).toHaveLength(b.treasures['core/ruins-hall']!.count);
    expect(tiles!.map((_, i) => b.instances[`core/ruins-hall#${i}`])).toEqual(tiles!.map(({ x, y }) => ({ source: 'core/ruins-hall', kind: 'treasure', x, y })));
  });
  it('pass as they ship', () => expect(said(good)).toEqual([]));
  it('are refused when there is not one for each spot', () => {
    expect(said(good.slice(1))).toEqual([expect.stringContaining('names 5 tiles for the 6 spots')]);
  });
  it('are refused outside the slot, on shut ground and named twice', () => {
    const lines = said([[29, 18], [25, 18], [28, 21], [28, 21], [27, 19], [28, 19]]);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('lies outside the slot "core/ruins-hall"');
    expect(lines[1]).toContain('25,18 is a path or shut ground');
    expect(lines[2]).toContain('28,21 is named twice');
  });
  it('are where a slot\'s nodes stand too, and the scattered ones after them keep their numbers', () => {
    const b = runCheck().assembled.bundle!;
    expect([0, 1, 2].map((i) => b.instances[`core/forest-mushrooms#${i}`])).toEqual([[18, 29], [19, 32], [17, 32]].map(([x, y]) => ({ source: 'core/forest-mushrooms', kind: 'resource', x, y })));
    expect(said(good, (slot) => slot('core/forest-mushrooms').tiles!.pop())).toEqual([expect.stringContaining('names 1 tiles for the 2 spots of core/forest-mushrooms')]);
    // two of one kind on one tile: a scattered patch sent to the tile the slot's second one stands on
    expect(said(good, (slot) => Object.assign(slot('core/lone-mushrooms-0'), { x: 19, tiles: [{ x: 19, y: 32 }] }))).toEqual(Array(2).fill(expect.stringContaining('19,32 already holds core/forest-mushrooms#')));
    // a slot that takes one scattered mushroom patch
    expect(said(good, (slot) => Object.assign(slot('core/lone-mushrooms-0'), { tiles: [{ x: 17, y: 32 }] }))).toEqual([]);
  });
  it('are refused on a tile where another node stands, and in a slot nothing fills', () => {
    // the hill lantern's one-tile slot laid over the hall's second spot
    expect(said(good, (slot) => Object.assign(slot('core/lantern-foot'), { x: 27, y: 22 }))).toEqual([expect.stringContaining('27,22 already holds core/lantern-foot#0')]);
    expect(said(good, (slot) => Object.assign(slot('core/tangle-heart'), { tiles: [{ x: 25, y: 23 }] }))).toEqual([expect.stringContaining('no node, treasure or character fills it')]);
  });
  it('name the one tile a character stands on, which may be shut, with open ground beside it', () => {
    const b = runCheck().assembled.bundle!;
    const { tiles } = b.map.slots.find((o) => o.id === 'core/elder-house')!;
    expect(npcTile(b, 'core/elder')).toEqual([tiles![0]!.x, tiles![0]!.y]);
    const bare = structuredClone(b);
    delete bare.map.slots.find((o) => o.id === 'core/elder-house')!.tiles;
    expect(npcTile(bare, 'core/elder'), 'without one, the middle of the slot').toEqual([12, 7]);
    const at = (...named: [number, number][]): string[] => said(good, (slot) => { slot('core/elder-house').tiles = named.map(([x, y]) => ({ x, y })); });
    expect(at([13, 8])).toEqual([]);
    expect(at([13, 8], [13, 7])).toEqual([expect.stringContaining('names 2 tiles for "core/elder"')]);
    expect(at([14, 8])).toEqual([expect.stringContaining('lies outside the slot "core/elder-house"')]);
    // beside the middle of the tile is for a figure; a node is laid on its tile
    expect(said(good, (slot) => { slot('core/ruins-hall').tiles = good.map(([x, y], i) => ({ x, y, ...(i === 0 ? { dx: 4 } : {}) })); })).toEqual([expect.stringContaining('only a character is drawn beside')]);
    // the whole of the slot's surroundings shut: nobody could speak to them
    const json = JSON.parse(shipped);
    json.map.ground = (json.map.ground as string[]).map((row, y) => (y >= 7 && y <= 9 ? `${row.slice(0, 12)}^^^${row.slice(15)}` : row));
    writeFileSync(FILE, JSON.stringify(json, null, 2));
    expect(runCheck(root).issues.filter((i) => /^map\.slots\.\d+\.tiles/.test(i.where)).map((i) => i.message)).toEqual([expect.stringContaining('nobody can come up to "core/elder" on 13,8')]);
  });
  it("hold for the extension's node they are named for, and for no other", () => {
    const { bundle: b } = runCheck().assembled;
    expect([0, 1, 2].map((i) => b!.instances[`ceosisrael/glade-figs#${i}`])).toEqual([[1, 16], [2, 17], [4, 17]].map(([x, y]) => ({ source: 'ceosisrael/glade-figs', kind: 'resource', x, y })));
    // another creator's node in the slot is laid by itself, inside it
    const { 'ceosisrael/glade-figs': figs, ...others } = b!.resources;
    const resources: NonNullable<typeof b>['resources'] = { ...others, 'tester/plums': { ...figs! } };
    const laid = Object.values(layoutInstances(b!.map, resources, b!.treasures)).filter((o) => o.source === 'tester/plums');
    expect(laid).toHaveLength(3);
    for (const o of laid) expect(o.x >= 2 && o.x <= 4 && o.y >= 17 && o.y <= 20, `${o.x},${o.y}`).toBe(true);
    // this folder has no extensions: tiles named for one that is not here are no fault
    expect(said(good)).toEqual([]);
    expect(said(good, (slot) => Object.assign(slot('core/ruins-hall'), { tiles_for: 'core/ruins-hall' }))).toEqual([expect.stringContaining("is the core's")]);
    expect(said(good, (slot) => { delete slot('core/west-glade').tiles; })).toEqual([expect.stringContaining('names no tiles')]);
  });
  it('are not named for a node their creator does not have there', () => {
    cpSync(join(CONTENT_DIR, 'extensions'), join(root, 'extensions'), { recursive: true });
    expect(said(good)).toEqual([]);
    expect(said(good, (slot) => Object.assign(slot('core/west-glade'), { tiles_for: 'ceosisrael/glade-fig' }))).toEqual([expect.stringContaining('no node or treasure called "ceosisrael/glade-fig" fills')]);
  });
  it("are refused in the margin where it is another slot's ground", () => {
    cpSync(join(CONTENT_DIR, 'extensions'), join(root, 'extensions'), { recursive: true });
    expect(said(good, (slot) => Object.assign(slot('core/sun-bank'), { x: 1 }))).toEqual([expect.stringContaining('1,16 lies in the slot "core/sun-bank"')]);
  });
});
