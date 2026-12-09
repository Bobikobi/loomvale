/** The figure standing on the painted page is the race's base body B, read against tools/kit-gen/bases/bases.json (DECISIONS 2026-11-28). */
import { describe, expect, test } from 'vitest';
import { loadBases, raceOfSheet } from '../../tools/src/kit/bases';
import { BASE_FRAME, standSheet } from '../src/figure-base';

const PREFIX = 'core/base-kit:';
const data = loadBases();
const VIEWS: [string, 'front' | 'left' | 'back', boolean][] = [
  ['down', 'front', false],
  ['left', 'left', false],
  ['right', 'left', true],
  ['up', 'back', false],
];

describe('the painted page stands on B', () => {
  test('the base frame is the one bases.json names', () => {
    expect(BASE_FRAME).toBe(data.base_frame);
  });

  for (const race of Object.keys(data.bases)) {
    test(`${race}: every facing stands on the sheet bases.json names as the base, never on a retired walk sheet`, () => {
      for (const [dir, view, flip] of VIEWS) {
        const got = standSheet(`${PREFIX}chars/${race}_down`, dir as 'down' | 'left' | 'right' | 'up');
        expect(got, `${race} ${dir}`).toEqual({ key: `${PREFIX}${data.bases[race]![view]}`, flip });
        const stem = got!.key.slice(PREFIX.length);
        expect(raceOfSheet(stem)).toBe(race);
        expect(data.retired).not.toContain(stem);
        expect(data.waiting).not.toContain(stem);
      }
    });
  }

  test('a sprite that is not a race walk sheet has no stand of its own', () => {
    expect(standSheet(`${PREFIX}chars/human_hit_front`, 'down')).toBeUndefined();
    expect(standSheet('painted:figure_down', 'down')).toBeUndefined();
  });
});
