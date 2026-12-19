/**
 * The CI browser groups while the 3D door is out (the owner, 29.11.2026; DECISIONS 2026-11-29): no group builds game/dist-3d (a group plays /play3d/ only then), and
 * the group that used to carry the door is named for what it plays now (the required check is the gate "Check, test, build and play", not a group). Turning the door back on
 * is `DOOR_3D_IN_CI` in game/e2e/run.ts, and this test changes with it.
 */
import { describe, expect, it } from 'vitest';
import { listGroups } from '../../game/e2e/run';

const groups = listGroups();

describe('the CI browser groups with the 3D door out', () => {
  it('builds the 3D door for no group', () => {
    expect(groups.filter((g) => g.build3d).map((g) => g.group)).toEqual([]);
  });

  it('names each group for the scripts it holds', () => {
    expect(groups.map((g) => g.group).sort()).toEqual([
      'effects-phone', 'jump-phone', 'load-camera-tending-controls', 'map-and-shop', 'opening-desktop', 'opening-phone',
      'sea-and-clips', 'shop-rooms-and-signin', 'stealth-hud-tree-landscape', 'stones-phone',
    ]);
  });
});
