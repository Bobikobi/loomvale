import { newState, step, walkableFor } from '@game/kernel';
import { describe, expect, test } from 'vitest';
import { ART_PX } from '../../game/e2e/walk';
import { chooseRoute } from '../src/feel-record';
import { anchorOf, SCENE_NAMES, SCENES, SQUARE_ANCHOR, type Scene } from '../src/feel-scenes';
import { loadBundle } from './helpers/world';

/**
 * Every scene the recorder walks needs a start tile whose leg is free enough on the SHIPPED map (no browser): a map change that closes a scene's ground is red here the day it lands,
 * not the first night a recorder refuses it ("no free ground for the route near the town-noon place"). The map's own tiles are read here (the kernel's walk rule, kit feet left to the
 * page); the page adds the trunk and kit-foot circles, so a start that passes here can still be refused there, but a start that fails here always is.
 *
 * Not read here, each for its own reason (a new scene must be put in one list or the other):
 *   art places  - the tile is made in the page from the painted land's origin (x0, y0), which the kernel's map does not have;
 *   cross       - the walk across the valley has no band and no start to choose.
 */
const UNREAD_HERE: Record<string, string> = { 'camp-night': 'art place', 'camp-fire-night': 'art place', 'meadow-wind': 'art place', 'cross-valley': 'the walk across the valley' };

function openTiles(): (x: number, y: number) => boolean {
  const b = loadBundle();
  const r = step(b, newState(b, 930), { t: 'start', race: 'core/human', name: 'Eye' }, 0);
  if (!r.ok) throw new Error(r.error);
  const free = walkableFor(b, true);
  return (x, y) => free(x, y, r.state.player);
}

/** The least blocked share a scene's start tiles give from `anchor`, the way the recorder searches (it stops at the first one at or under the limit). */
function bestStart(scene: Scene, anchor: readonly [number, number], open: (x: number, y: number) => boolean): { tile: string; blocked: number } {
  let best = { tile: 'none', blocked: Infinity };
  for (const [dx, dy] of scene.starts) {
    const t: [number, number] = [anchor[0] + dx, anchor[1] + dy];
    if (!open(t[0], t[1])) continue;
    const c = chooseRoute([(t[0] + 0.5) * ART_PX, (t[1] + 0.5) * ART_PX], open, []);
    if (c.blocked < best.blocked) best = { tile: t.join(','), blocked: c.blocked };
    if (c.blocked <= scene.max_blocked) break;
  }
  return best;
}

describe('every scene has a free start on the shipped map', () => {
  const open = openTiles();

  test('each scene is read here or named as not read, never neither', () => {
    for (const name of SCENE_NAMES) {
      const read = SCENES[name].place.kind !== 'art' && SCENES[name].route === 'band';
      expect(read !== (name in UNREAD_HERE), `${name}`).toBe(true);
    }
  });

  for (const name of SCENE_NAMES) {
    const scene = SCENES[name];
    if (name in UNREAD_HERE) continue;
    test(`${name}: a start tile at or under ${scene.max_blocked * 100}% blocked`, () => {
      const anchor = scene.place.kind === 'tile' ? ([scene.place.tx, scene.place.ty] as const) : anchorOf(scene, [0, 0]);
      const best = bestStart(scene, anchor, open);
      expect(best.blocked, `from ${anchor.join(',')} the least blocked start is ${best.tile}`).toBeLessThanOrEqual(scene.max_blocked);
    });
  }

  test('the square scenes count their start tiles from the fixed tile, wherever she stands', () => {
    for (const standing of [[18, 2], [18, 3], [19, 2], [30, 9]] as const) {
      for (const name of SCENE_NAMES) {
        const scene = SCENES[name];
        const got = anchorOf(scene, standing);
        if (scene.place.kind === 'square' && scene.route === 'band') expect(got).toEqual([...SQUARE_ANCHOR]);
        else expect(got).toEqual([standing[0], standing[1]]);
      }
    }
  });

  test('town-noon: from the fixed tile the band is free (the tile 18,3 of every good run), which is what the refused run did not have from 18,2', () => {
    const noon = SCENES['town-noon'];
    expect(bestStart(noon, SQUARE_ANCHOR, open).blocked).toBeLessThanOrEqual(noon.max_blocked);
  });
});
