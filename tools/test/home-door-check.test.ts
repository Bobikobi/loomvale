/** A home's door is a tile of its own: the build refuses two doors on one tile, and a door off the map (public #1521). */
import { describe, expect, it } from 'vitest';
import { HOME_NOTE_MAX, WALK_AWAITED, assemble } from '../src/assemble';
import { walkMissing } from '../../game/src/home-hours';
import { loadAll } from '../src/load';
import { npcTile } from '@game/kernel';

function withHome(change: (home: Record<string, unknown>) => void) {
  const files = loadAll().files;
  const f = files.find((x) => x.rel.endsWith('npcs/elder.json'))!;
  const data = JSON.parse(JSON.stringify(f.data));
  change(data.npc.home);
  return assemble(files.map((x) => (x === f ? { ...f, data } : x))).issues.filter((i) => i.level === 'error').map((i) => `${i.where}: ${i.message}`);
}

/** the door Maru's content names, and the tile Pell's shop opens on */
const world = assemble(loadAll().files).bundle!;
const MARU = world.npcs['core/elder']!.home!.door as [number, number];
const PELL = npcTile(world, 'core/trader') as [number, number];
const withDoor = (door: [number, number]) => withHome((h) => { h.door = door; });

describe("an NPC's home door in the build", () => {
  it("passes as Maru's content has it", () => {
    expect(withDoor(MARU)).toEqual([]);
  });
  it("refuses Pell's door tile, which is already a door", () => {
    expect(withDoor(PELL).join('\n')).toContain('already the door of "core/trader"');
  });
  it("refuses a door whose step is not beside its owner's place: no work could be handed in inside", () => {
    expect(withDoor([25, 2]).join('\n')).toContain('is not beside their place');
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

describe("a home's hours in the build", () => {
  it('passes with hours of its own, over midnight or in one day', () => {
    expect(withHome((h) => { h.hours = [21, 6]; })).toEqual([]);
    expect(withHome((h) => { h.hours = [12, 14]; })).toEqual([]);
  });
  it('refuses hours that hold no time', () => {
    expect(withHome((h) => { h.hours = [6, 6]; }).join('\n')).toContain('no time at all');
  });
});

describe('nobody gets a home before their walk to its door is drawn', () => {
  /** Pell's house for the check: a character off the waiting list, on the free door 25,2. */
  function housed() {
    const files = loadAll().files;
    const f = files.find((x) => x.rel.endsWith('npcs/trader.json'))!;
    const data = JSON.parse(JSON.stringify(f.data));
    delete data.npc.shop;
    data.npc.home = { room: 'cottage', door: [25, 2] };
    return assemble(files.map((x) => (x === f ? { ...f, data } : x))).issues.filter((i) => i.where === 'npc.home');
  }

  it('refuses a home whose owner lacks a sheet', () => {
    const told = housed().filter((i) => i.level === 'error');
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toContain('they have no walk to their door yet');
  });

  it('names each sheet and the pace that is missing, and nothing once all are there', () => {
    const elder = 'core/base-kit:chars/elder';
    const [left, back, front] = ['left', 'back', 'front'].map((v) => `core/base-kit:chars/maru_walk_${v}`);
    expect(walkMissing(elder, () => false).slice(0, 3)).toEqual([left, back, front]);
    expect(walkMissing(elder, (ref) => ref !== back)).toContain(back);
    // someone in the way stops them, and then they stand: a standing sheet from each side is needed too
    const stand = back!.replace('_walk_', '_idle_');
    expect(walkMissing(elder, (ref) => ref !== stand)).toContain(stand);
    expect(walkMissing(elder, () => true).filter((m) => m.includes('chars/'))).toEqual([]);
    expect(walkMissing('core/base-kit:chars/nobody', () => true)).toHaveLength(1);
  });

  it('tells of a walk still being drawn as a warning, for the names on the list alone', () => {
    const { issues, bundle } = assemble(loadAll().files);
    const told = issues.filter((i) => i.where === 'npc.home');
    for (const id of WALK_AWAITED) expect(bundle!.npcs[id]?.home).toBeDefined();
    expect(told.map((i) => i.level)).toEqual([...WALK_AWAITED].map(() => 'warning'));
  });
});
