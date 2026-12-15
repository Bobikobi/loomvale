/** The figure standing on the painted page is the race's base body B, read against tools/kit-gen/bases/bases.json (DECISIONS 2026-11-28). */
import { describe, expect, test } from 'vitest';
import type { Bundle, PublicState } from '@game/kernel';
import { loadBases, raceOfSheet } from '../../tools/src/kit/bases';
import { BASE_FRAME, ownFigure, raceFigure, standSheet } from '../src/figure-base';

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

describe("a window's picture of the player is the one the world draws at rest", () => {
  const stride = { frames: 16, stride: {} };
  const bundle = {
    races: { 'core/elf': { sprite: `${PREFIX}chars/elf_down`, sprite_alt: `${PREFIX}chars/elf_w_down` } },
    sprites: { [`${PREFIX}chars/elf_down`]: stride, [`${PREFIX}chars/elf_w_down`]: stride, [`${PREFIX}chars/elf_hit_front`]: { frames: 45 } },
    items: {},
  } as unknown as Bundle;
  const state = (look: number) => ({ player: { race: 'core/elf', look, worn: {} } }) as unknown as PublicState;

  test('the base body on the painted page', () => {
    expect(ownFigure(bundle, state(0), true, '')).toEqual({ ref: `${PREFIX}chars/elf_hit_front`, frame: BASE_FRAME });
  });

  test('the walk sheet at rest off the painted page, and for the other look of a race', () => {
    expect(ownFigure(bundle, state(0), false, '')).toEqual({ ref: `${PREFIX}chars/elf_down`, frame: 15 });
    expect(ownFigure(bundle, state(1), true, '')).toEqual({ ref: `${PREFIX}chars/elf_w_down`, frame: 15 });
  });
});

describe('the race window draws each race by the same rule', () => {
  test('every race of the real bundle gets, in the window, the sheet and frame the valley stands on', async () => {
    const { loadBundle } = await import('../../tools/test/helpers/world');
    const b = loadBundle();
    for (const [id, race] of Object.entries(b.races)) {
      const asked = { player: { race: id, look: 0, worn: {} } } as unknown as PublicState;
      expect(raceFigure(b, id, 0, true, ''), id).toEqual(ownFigure(b, asked, true, ''));
      expect(raceFigure(b, id, 0, true, '').ref in b.sprites, `${id}: the sheet exists`).toBe(true);
      expect(raceFigure(b, id, 0, true, '').ref, `${id}: the base body, not the retired walk sheet ${race.sprite}`).toBe(standSheet(race.sprite, 'down')?.key ?? race.sprite);
      // off the painted page the walk sheet stands, as the world draws it there
      expect(raceFigure(b, id, 0, false, '').ref, `${id}: unpainted`).toBe(race.sprite);
    }
  });

  test('the other look of a race and a race with no sheet', () => {
    const stride = { frames: 16, stride: {} };
    const bundle = {
      races: { 'core/elf': { sprite: `${PREFIX}chars/elf_down`, sprite_alt: `${PREFIX}chars/elf_w_down` }, 'core/none': {} },
      sprites: { [`${PREFIX}chars/elf_down`]: stride, [`${PREFIX}chars/elf_w_down`]: stride, [`${PREFIX}chars/elf_hit_front`]: { frames: 45 } },
      items: {},
    } as unknown as Bundle;
    expect(raceFigure(bundle, 'core/elf', 1, true, '')).toEqual({ ref: `${PREFIX}chars/elf_w_down`, frame: 15 });
    expect(raceFigure(bundle, 'core/none', 0, true, '')).toEqual({ ref: '', frame: 0 });
  });
});
