/** A slot may name the tiles its nodes or dig spots stand on (`tiles`, for a slot whose picture hides some of its ground): the check holds each one. */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { CONTENT_DIR } from '../src/load';

const root = mkdtempSync(join(tmpdir(), 'loomvale-tiles-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
cpSync(join(CONTENT_DIR, 'core'), join(root, 'core'), { recursive: true });
cpSync(join(CONTENT_DIR, 'kit'), join(root, 'kit'), { recursive: true });
const FILE = join(root, 'core', 'map.json');
const shipped = readFileSync(FILE, 'utf8');
interface Slot { id: string; x: number; y: number; w: number; h: number; tiles?: { x: number; y: number }[] }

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
  const good: [number, number][] = [[26, 14], [25, 14], [24, 13], [27, 17], [27, 14], [28, 14]];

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
    const lines = said([[26, 12], [24, 14], [28, 16], [28, 16], [27, 14], [28, 14]]);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('lies outside the slot "core/ruins-hall"');
    expect(lines[1]).toContain('24,14 is a path or shut ground');
    expect(lines[2]).toContain('28,16 is named twice');
  });
  it('are where a slot\'s nodes stand too, and the scattered ones after them keep their numbers', () => {
    const b = runCheck().assembled.bundle!;
    expect([0, 1, 2].map((i) => b.instances[`core/forest-mushrooms#${i}`])).toEqual([[18, 24], [19, 27], [17, 27]].map(([x, y]) => ({ source: 'core/forest-mushrooms', kind: 'resource', x, y })));
    expect(said(good, (slot) => slot('core/forest-mushrooms').tiles!.pop())).toEqual([expect.stringContaining('names 1 tiles for the 2 spots of core/forest-mushrooms')]);
    // two of one kind on one tile: a scattered patch sent to the tile the slot's second one stands on
    expect(said(good, (slot) => Object.assign(slot('core/lone-mushrooms-0'), { x: 19, tiles: [{ x: 19, y: 27 }] }))).toEqual(Array(2).fill(expect.stringContaining('19,27 already holds core/forest-mushrooms#')));
    // a slot that takes one scattered mushroom patch
    expect(said(good, (slot) => Object.assign(slot('core/lone-mushrooms-0'), { tiles: [{ x: 17, y: 27 }] }))).toEqual([]);
  });
  it('are refused on a tile where another node stands, and in a slot nothing fills', () => {
    // the hill lantern's one-tile slot laid over the hall's second spot
    expect(said(good, (slot) => Object.assign(slot('core/lantern-foot'), { x: 27, y: 17 }))).toEqual([expect.stringContaining('27,17 already holds core/lantern-foot#0')]);
    expect(said(good, (slot) => Object.assign(slot('core/tangle-heart'), { tiles: [{ x: 25, y: 18 }] }))).toEqual([expect.stringContaining('no node or treasure fills it')]);
  });
});
