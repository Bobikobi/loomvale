/** A home's door is a tile of its own: the build refuses two doors on one tile, and a door off the map (public #1521). */
import { describe, expect, it } from 'vitest';
import { HOME_NOTE_MAX, assemble } from '../src/assemble';
import { loadAll } from '../src/load';

function withHome(change: (home: Record<string, unknown>) => void) {
  const files = loadAll().files;
  const f = files.find((x) => x.rel.endsWith('npcs/elder.json'))!;
  const data = JSON.parse(JSON.stringify(f.data));
  change(data.npc.home);
  return assemble(files.map((x) => (x === f ? { ...f, data } : x))).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);
}

const withDoor = (door: [number, number]) => withHome((h) => { h.door = door; });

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

describe("a home's note in the build", () => {
  it('passes at the longest it may be', () => {
    expect(withHome((h) => { h.note = 'x'.repeat(HOME_NOTE_MAX); })).toEqual([]);
  });
  it('refuses a note past one box', () => {
    expect(withHome((h) => { h.note = 'x'.repeat(HOME_NOTE_MAX + 1); }).join('\n')).toContain('at most 80');
  });
});
