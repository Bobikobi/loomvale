/** A home's door is a tile of its own: the build refuses two doors on one tile, and a door off the map (public #1521). */
import { describe, expect, it } from 'vitest';
import { assemble } from '../src/assemble';
import { loadAll } from '../src/load';

function withDoor(door: [number, number]) {
  const files = loadAll().files;
  const f = files.find((x) => x.rel.endsWith('npcs/elder.json'))!;
  const data = JSON.parse(JSON.stringify(f.data));
  data.npc.home.door = door;
  return assemble(files.map((x) => (x === f ? { ...f, data } : x))).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);
}

describe("an NPC's home door in the build", () => {
  it("passes as Maru's content has it", () => {
    expect(withDoor([13, 1])).toEqual([]);
  });
  it("refuses Pell's door tile, which is already a door", () => {
    expect(withDoor([18, 1]).join('\n')).toContain('already the door of "core/trader"');
  });
  it('refuses a door off the map', () => {
    expect(withDoor([1000, 1000]).join('\n')).toContain('must lie on the map');
  });
});
