/** A treasure may name the tiles its spots stand on (`dig.place.tiles`, for a slot whose picture hides some of its ground): the check holds each one. */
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
const FILE = join(root, 'core', 'treasures', 'ruins-hall.json');
const shipped = readFileSync(FILE, 'utf8');

/** What the check says of the hall's spots standing on these tiles. */
function said(tiles: [number, number][]): string[] {
  const json = JSON.parse(shipped);
  json.dig.place.tiles = tiles.map(([x, y]) => ({ x, y }));
  writeFileSync(FILE, JSON.stringify(json, null, 2));
  return runCheck(root).issues.filter((i) => i.where.startsWith('dig.place.tiles')).map((i) => `${i.where}: ${i.message}`);
}

describe('the tiles a treasure names', () => {
  const good: [number, number][] = [[26, 14], [25, 14], [28, 16], [27, 17], [27, 14], [28, 14]];

  it('are where its spots stand, in their order', () => {
    const b = runCheck().assembled.bundle!;
    const { place, count } = b.treasures['core/ruins-hall']!;
    expect(place.tiles).toHaveLength(count);
    expect(place.tiles!.map((_, i) => b.instances[`core/ruins-hall#${i}`])).toEqual(place.tiles!.map(({ x, y }) => ({ source: 'core/ruins-hall', kind: 'treasure', x, y })));
  });
  it('pass as they ship', () => expect(said(good)).toEqual([]));
  it('are refused when there is not one for each spot', () => {
    expect(said(good.slice(1))).toEqual([expect.stringContaining('names 5 tiles for 6 spots')]);
  });
  it('are refused outside the slot, on shut ground and named twice', () => {
    const lines = said([[26, 13], [24, 14], [28, 16], [28, 16], [27, 14], [28, 14]]);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('lies outside the slot "core/ruins-hall"');
    expect(lines[1]).toContain('24,14 is a path or shut ground');
    expect(lines[2]).toContain('28,16 is named twice');
  });
  it('are refused on a tile where another node stands', () => {
    const b = runCheck().assembled.bundle!;
    const hall = b.map.slots.find((s) => s.id === 'core/ruins-hall')!;
    const map = JSON.parse(readFileSync(join(root, 'core', 'map.json'), 'utf8'));
    // the hill lantern's one-tile slot laid over the hall's first spot
    const lantern = map.map.slots.find((s: { id: string }) => s.id === 'core/lantern-foot');
    [lantern.x, lantern.y] = [hall.x + 2, hall.y];
    writeFileSync(join(root, 'core', 'map.json'), JSON.stringify(map));
    expect(said(good)).toEqual([expect.stringContaining('26,14 already holds core/lantern-foot#0')]);
  });
});
