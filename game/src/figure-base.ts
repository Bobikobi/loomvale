/**
 * The figure standing on the painted page is the race's base body B (DECISIONS 2026-11-28 "Each race has ONE base body"): frame 0 of
 * `chars/<race>_hit_{left,front,back}` (tools/kit-gen/bases/bases.json), not the 30.10 walk sheet `chars/<race>_down` whose last pose
 * stood there before (retired as a base). A walk stays on the old jog sheets until a B walk passes gate (g) (DECISIONS 2026-11-28), so
 * only the stand and the clips (drawn from B) are B. Pure, so a test reads it against bases.json (game/test/figure-base.test.ts).
 */
import type { Bundle, PublicState } from '@game/kernel';
import type { Dir } from './input';
import { wornSetSheet } from './walking';

/** The frame of a base sheet that is the standing body (bases.json `base_frame`). */
export const BASE_FRAME = 0;

const VIEW: Record<Dir, { view: 'front' | 'left' | 'back'; flip: boolean }> = {
  down: { view: 'front', flip: false },
  left: { view: 'left', flip: false },
  right: { view: 'left', flip: true },
  up: { view: 'back', flip: false },
};

/** The base sheet for a race's walk sprite (`core/base-kit:chars/human_down`) and a facing, with whether it is drawn flipped; none for a sprite that is not a race's walk sheet. */
export function standSheet(raceSprite: string, facing: Dir): { key: string; flip: boolean } | undefined {
  const m = /^(.*chars\/)([a-z]+)_down$/.exec(raceSprite);
  if (!m) return undefined;
  const v = VIEW[facing];
  return { key: `${m[1]}${m[2]}_hit_${v.view}`, flip: v.flip };
}

/** The walk sheet of the player's race in the look they picked, before any clothing; the first race's when there is no player. */
export function bareSheet(bundle: Bundle, player: PublicState['player'] | undefined): string {
  const race = player ? bundle.races[player.race] : undefined;
  return (player?.look === 1 && race?.sprite_alt) || race?.sprite || Object.values(bundle.races)[0]?.sprite || '';
}

/**
 * Whether the figure on the screen is the one the race's base body and clips are drawn on: false for the other look of a race
 * (`sprite_alt`, drawn on its own sheets) and while a complete clothing set is drawn whole (its walk sheet is not the race's own).
 */
export function isBaseFigure(bundle: Bundle, state: PublicState, search: string): boolean {
  const race = bundle.races[state.player.race];
  if (state.player.look === 1 && race?.sprite_alt) return false;
  const bare = bareSheet(bundle, state.player);
  return wornSetSheet(bundle, state, bare, (k) => k in bundle.sprites, search) === bare;
}

/**
 * The player as they stand facing the viewer, the sheet and the frame: what the world draws at rest, for a window that shows the player's own figure.
 * `painted` is whether the painted page is on (the base body stands only there).
 */
export function ownFigure(bundle: Bundle, state: PublicState, painted: boolean, search: string): { ref: string; frame: number } {
  const bare = bareSheet(bundle, state.player);
  const base = painted && isBaseFigure(bundle, state, search) ? standSheet(bare, 'down') : undefined;
  if (base && base.key in bundle.sprites) return { ref: base.key, frame: BASE_FRAME };
  const ref = wornSetSheet(bundle, state, bare, (k) => k in bundle.sprites, search);
  const info = bundle.sprites[ref];
  const frames = info?.frames ?? 1;
  return { ref, frame: info?.stride ? frames - 1 : frames >= 3 ? 1 : 0 };
}

/**
 * The figure the valley spawns for a race and look, for a window that shows the choice before there is a player (the title's race cards):
 * the world's own rule (`ownFigure`) on a bare state of that race. `painted` is whether the valley is painted (the title knows it from its
 * build, not from the mount, which lands after the title is up). A race with no walk sheet of its own has no figure: an empty ref, a placeholder.
 */
export function raceFigure(bundle: Bundle, race: string, look: number, painted: boolean, search: string): { ref: string; frame: number } {
  if (!bundle.races[race]?.sprite) return { ref: '', frame: 0 };
  return ownFigure(bundle, { player: { race, look, worn: {} } } as unknown as PublicState, painted, search);
}
