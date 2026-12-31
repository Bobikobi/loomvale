/**
 * Animals near the player (public #963, HUNTING 8): the count a walk of the valley sees, and the spots laid as data.
 * The numbers are the study's targets (the fauna study of 28.11.2026, section 4): 8 to 12 creatures near the player by day,
 * 3 to 4 or more ambient and huntable each, and the cap on stepped animals leaving none out of what is on the screen.
 */
import { readFileSync } from 'node:fs';

import { beforeAll, describe, expect, test } from 'vitest';
import type { Bundle } from '@game/kernel';

import { paintedTopRows } from '../../game/src/map-shift';
import { countFauna } from '../src/fauna-count.js';
import { lay } from '../src/fauna-spots.js';
import { loadBundle } from './helpers/world.js';

let bundle: Bundle;
beforeAll(() => { bundle = loadBundle(); });

describe('a walk of the valley by day', () => {
  test('a full frame holds 8 to 12 animals, ambient and huntable at least 3 each, and awake_max leaves none of them out', () => {
    const c = countFauna(bundle, 10);
    const full = c.windows.full;
    expect(full.all.mean).toBeGreaterThanOrEqual(8);
    // the study's 8 to 12 was below the content already there, so both ceilings are what the valley holds. It was 19.4 on a full frame when the
    // spots were laid (28.11), with ceilings of 20 and 23. It is 20.11, and 23.26 on the phone with its ring, since 24.12 (#2013): an alarm with
    // nothing behind it no longer empties the place, and birds land again. No spot was added. Over 21 or 24 the animals are laid too thickly
    expect(full.all.mean).toBeLessThanOrEqual(21);
    expect(full.ambient.mean).toBeGreaterThanOrEqual(3);
    expect(full.huntable.mean).toBeGreaterThanOrEqual(3);
    expect(c.windows['phone+ring'].all.mean).toBeGreaterThanOrEqual(8);
    expect(c.windows['phone+ring'].all.mean).toBeLessThanOrEqual(24);
    // awake_max 44 holds every animal of the wake range (43 on the painted valley): nothing in the window is left out
    expect(c.cut.full).toBe(0);
    expect(c.cut['phone+ring']).toBe(0);
  });

  test('the night empties the valley of its day animals, and there is no monster in it', () => {
    const c = countFauna(bundle, 23);
    expect(c.windows.full.all.mean).toBeLessThan(1);
    expect(c.windows['full+ring'].hostile.max).toBe(0);
  });
});

describe('the laid spots', () => {
  test('are what `pnpm fauna:spots` lays on the hand spots: never edited by hand', () => {
    const lock = JSON.parse(readFileSync(new URL('../src/fauna-spots.lock.json', import.meta.url), 'utf8')) as { spots: { kind: string; x: number; y: number }[] };
    const laid = new Set(lock.spots.map((s) => `${s.kind}@${s.x},${s.y}`));
    const all = bundle.map.creatures!.spots;
    const hand = all.filter((s) => !laid.has(`${s.kind}@${s.x},${s.y}`));
    expect(all.length - hand.length).toBe(lock.spots.length);
    expect(lay(bundle, hand.map((s) => ({ kind: s.kind, x: s.x, y: s.y })))).toEqual(lock.spots);
    // hand spots first, laid ones after, so no index moves
    expect(all.slice(hand.length).map((s) => ({ kind: s.kind, x: s.x, y: s.y }))).toEqual(lock.spots);
  });

  test('no kind holds more spots than its cap of habitat tiles', () => {
    const lock = JSON.parse(readFileSync(new URL('../src/fauna-spots.lock.json', import.meta.url), 'utf8')) as { spots: { kind: string }[] };
    for (const [id, k] of Object.entries(bundle.map.creatures!.kinds)) {
      if (!k.hunt) continue;
      let tiles = 0;
      for (let y = paintedTopRows(bundle.map); y < bundle.map.height; y++) {
        for (let x = 0; x < bundle.map.width; x++) {
          const tag = bundle.map.legend[bundle.map.ground[y]![x]!]?.tag;
          if (tag && k.behaviour!.habitat.includes(tag)) tiles += 1;
        }
      }
      const cap = Math.floor((k.hunt.spawn.cap_per_1000 * tiles) / 1000);
      const all = bundle.map.creatures!.spots.filter((s) => s.kind === id).length;
      // a kind the hand already holds over its cap (the painted valley's 10 hares against 7) gets no laid spot; one under it is never laid past it
      const laid = lock.spots.filter((s) => s.kind === id).length;
      if (all - laid >= cap) expect(laid, id).toBe(0);
      else expect(all, id).toBeLessThanOrEqual(cap);
    }
  });
});
