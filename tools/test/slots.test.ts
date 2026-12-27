/** pnpm slots: the map's slots, one per line, from the same listing the MCP `slots` tool answers (tools/src/hub/content.ts). */
import { describe, expect, it } from 'vitest';
import { assembleCore } from '../src/check';
import { mapSlots } from '../src/hub/content';
import { makeWalkable, npcTile } from '@game/kernel';

// the lists below are pinned, so they are read from core content alone: a creator who fills a place turns no test red
const bundle = assembleCore().bundle;

describe('mapSlots', () => {
  it('lists the free townsperson places', () => {
    const slots = mapSlots(bundle!);
    const freeNpc = slots
      .filter((s) => s.kind === 'npc' && s.filled_by === null && s.reserved === undefined)
      .map((s) => s.id)
      .sort();
    expect(freeNpc).toEqual(['core/trainers-stall']);
  });

  it('names who fills each occupied npc slot', () => {
    const slots = mapSlots(bundle!);
    const filled = Object.fromEntries(slots.filter((s) => s.kind === 'npc' && s.filled_by !== null).map((s) => [s.id, s.filled_by]));
    expect(filled).toEqual({
      'core/elder-house': 'core/elder',
      'core/trader-stall': 'core/trader',
    });
  });

  it('counts every place a scattered kind takes as filled, so no free place is refused by the check', () => {
    const slots = new Map(mapSlots(bundle!).map((s) => [s.id, s.filled_by]));
    expect(slots.get('core/lone-oak-1')).toBe('core/oak-trees');
    const taken = Object.values(bundle!.resources).flatMap((r) => [r.place.slot, ...(r.place.scatter ?? [])]);
    expect(taken.length).toBeGreaterThan(Object.keys(bundle!.resources).length);
    expect(taken.filter((s) => slots.get(s) === null)).toEqual([]);
  });

  it('marks the two decided slots reserved, not free', () => {
    const slots = mapSlots(bundle!);
    const reserved = Object.fromEntries(slots.filter((s) => s.reserved !== undefined).map((s) => [s.id, s.reserved]));
    expect(reserved).toEqual({
      'core/grove-clearing': 'The grove clearing is the traveller\'s ember camp (decision 35 of 22.10)',
      'core/town-corner': 'A player places a stall at the town\'s free corner (the owner\'s answer)',
    });
  });

  it('carries id, kind and a filler or null for every slot', () => {
    for (const s of mapSlots(bundle!)) {
      expect(typeof s.id).toBe('string');
      expect(typeof s.kind).toBe('string');
      expect(s.filled_by === null || typeof s.filled_by === 'string').toBe(true);
    }
  });

  it("Maru stands beside his door's step, so the step is free and the door above it blocks (a door that opens needs both)", () => {
    // the painted door is drawn at the step (13, 7); the house tile above it (13, 6) is solid, as Pell's door tile (18, 6) is above her step (18, 7)
    const walkable = makeWalkable(bundle!);
    const view = { restored: [], camp: [] };
    const maru = npcTile(bundle!, 'core/elder')!;
    expect(maru).not.toEqual([13, 7]);
    expect(Math.abs(maru[0] - 13) + Math.abs(maru[1] - 7)).toBe(1);
    expect(walkable(maru[0], maru[1], view)).toBe(false);
    expect(walkable(13, 7, view)).toBe(true);
    // come to from the side: the tile under the step is the town wall's (DECISIONS 2026-12-27)
    expect(walkable(14, 7, view)).toBe(true);
    expect(walkable(13, 8, view)).toBe(false);
    expect(walkable(13, 6, view)).toBe(false);
  });
});
