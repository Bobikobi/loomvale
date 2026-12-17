/** When an idle is unavailable on the painted page, the fallback is the race's base body B (DECISIONS 2026-11-28). */
import { describe, expect, test } from 'vitest';
import type { Bundle, PublicState } from '@game/kernel';
import { loadBases, raceOfSheet } from '../../tools/src/kit/bases';
import type { ClipSprite } from '../src/clips';
import { BASE_FRAME, ownFigure, raceFigure, raceRestLoop, restSheet, standSheet } from '../src/figure-base';
import type { Dir } from '../src/input';

const PREFIX = 'core/base-kit:';
const data = loadBases();
const VIEWS: [Dir, 'front' | 'left' | 'back', boolean][] = [
  ['down', 'front', false],
  ['left', 'left', false],
  ['right', 'left', true],
  ['up', 'back', false],
];

describe('the painted page falls back to B when an idle is unavailable', () => {
  test('the base frame is the one bases.json names', () => {
    expect(BASE_FRAME).toBe(data.base_frame);
  });

  for (const race of Object.keys(data.bases)) {
    test(`${race}: every facing falls back to the sheet bases.json names for the race's own sheet`, () => {
      const id = `core/${race}`;
      const state = { player: { race: id, look: 0 } } as PublicState;
      const bundle = {
        races: { [id]: { sprite: `${PREFIX}chars/${race}_down` } },
        sprites: Object.fromEntries(VIEWS.map(([, view]) => [`${PREFIX}${data.bases[race]![view]}`, { frames: 1 }])),
      } as unknown as Bundle;
      for (const [dir, view, flip] of VIEWS) {
        const got = restSheet(bundle, state, dir, '', () => true);
        expect(got, `${race} ${dir}`).toEqual({ key: `${PREFIX}${data.bases[race]![view]}`, flip });
        const stem = got!.key.slice(PREFIX.length);
        expect(raceOfSheet(stem)).toBe(race);
        expect(data.retired).not.toContain(stem);
        expect(data.waiting).not.toContain(stem);
      }
    });
  }

  test("a look that is not the race's own sheet never rests on B: it keeps its own walk pose", () => {
    for (const race of Object.keys(data.bases)) {
      const id = `core/${race}`;
      const state = { player: { race: id, look: 0 } } as PublicState;
      const bundle = {
        races: { [id]: { sprite: 'test/looks:chars/new_default_down' } },
        sprites: Object.fromEntries(VIEWS.map(([, view]) => [`${PREFIX}${data.bases[race]![view]}`, { frames: 1 }])),
      } as unknown as Bundle;
      for (const [dir] of VIEWS) expect(restSheet(bundle, state, dir, '', () => true), `${race} ${dir}`).toBeUndefined();
    }
  });

  test('a sprite that is not a race walk sheet has no stand of its own', () => {
    expect(standSheet(`${PREFIX}chars/human_hit_front`, 'down')).toBeUndefined();
    expect(standSheet('painted:figure_down', 'down')).toBeUndefined();
  });
});

describe("a window's picture of the player is the one the world draws at rest", () => {
  const stride = { frames: 16, stride: {} };
  const front = `${PREFIX}chars/elf_idle_front`;
  const alt = `${PREFIX}chars/elf_w_down`;
  const idle: ClipSprite = {
    url: '', frames: 8, w: 128, h: 128, density: 4,
    clip: { race: 'core/elf', view: 'front', verb: 'idle', frame_ms: 120, anchor: [64, 100] },
  };
  const bundle = {
    races: { 'core/elf': { sprite: `${PREFIX}chars/elf_down`, sprite_alt: alt } },
    sprites: { [`${PREFIX}chars/elf_down`]: stride, [alt]: stride, [`${PREFIX}chars/elf_hit_front`]: { frames: 45 }, [front]: idle },
    items: {},
  } as unknown as Bundle;
  const state = (look: number) => ({ player: { race: 'core/elf', look, worn: {} } }) as unknown as PublicState;

  test("the painted portrait prefers the exact idle at cell zero and falls back to B for the race's own sheet and to the walk pose for another look", () => {
    const altFront = 'test/looks:chars/elf_alt_idle_front';
    const withAlt = { ...bundle, sprites: { ...bundle.sprites, [altFront]: { ...idle, clip: { ...idle.clip!, look_sprite: alt } } } };
    expect(ownFigure(bundle, state(0), true, '')).toEqual({ ref: front, frame: 0 });
    expect(ownFigure(bundle, state(1), true, '')).toEqual({ ref: alt, frame: 15 });
    expect(ownFigure(withAlt, state(1), true, '')).toEqual({ ref: altFront, frame: 0 });
  });

  test('the classic portrait stays on the walk sheet for either look', () => {
    expect(ownFigure(bundle, state(0), false, '')).toEqual({ ref: `${PREFIX}chars/elf_down`, frame: 15 });
    expect(ownFigure(bundle, state(1), false, '')).toEqual({ ref: alt, frame: 15 });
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
      expect(raceFigure(b, id, 0, true, '').ref, `${id}: the idle or the base body, not the retired walk sheet ${race.sprite}`).toBe(restSheet(b, asked, 'down', '', (k) => k in b.sprites)?.key ?? race.sprite);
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

describe("the race cards play the valley's idle", () => {
  test('a race with a front idle gets its loop on the painted page, at the sheet pace; the pixel page and a look without one get none', async () => {
    const { loadBundle } = await import('../../tools/test/helpers/world');
    const b = loadBundle();
    for (const [id, race] of Object.entries(b.races)) {
      const loop = raceRestLoop(b, id, 0, true, '');
      const rest = restSheet(b, { player: { race: id, look: 0, worn: {} } } as unknown as PublicState, 'down', '', (k) => k in b.sprites);
      // the loop is exactly what the valley rests on in front view, and its first frame is the still the card shows
      expect(loop?.key, id).toBe(rest && 'frames' in rest && rest.frames > 1 ? rest.key : undefined);
      if (loop) {
        expect(loop.frame_ms, `${id}: the sheet's own pace`).toBeGreaterThan(0);
        expect(raceFigure(b, id, 0, true, '').ref, `${id}: the still is the loop's sheet`).toBe(loop.key);
      }
      expect(raceRestLoop(b, id, 0, false, ''), `${id}: the pixel page stays still`).toBeUndefined();
      void race;
    }
    expect(Object.keys(b.races).some((id) => raceRestLoop(b, id, 0, true, '')), 'at least one shipped race plays an idle').toBe(true);
  });
});
