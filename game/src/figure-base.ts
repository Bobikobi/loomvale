/**
 * The painted figure rests on the idle of its effective look, or on the race's base body B (DECISIONS 2026-11-28).
 * The fallback is frame 0 of `chars/<race>_hit_{left,front,back}` (tools/kit-gen/bases/bases.json).
 */
import type { Bundle, Gait, PublicState } from '@game/kernel';
import { type ClipSprites, GAIT_VERB, clipFor, gaitPose, hasCalmWalk, isShownGait, loopFrame, raceClips, viewOf, type Found } from './clips';
import type { Dir } from './input';
import { poseSheet, wornSetSheet } from './walking';

/** The frame of a base sheet that is the standing body (bases.json `base_frame`). */
export const BASE_FRAME = 0;

// Keep the B identity when a new look takes over the race's default walk.
const B_WALK: Readonly<Record<string, string>> = {
  'core/human': 'core/base-kit:chars/human_down',
  'core/elf': 'core/base-kit:chars/elf_down',
  'core/skeleton': 'core/base-kit:chars/skeleton_down',
};

type Stand = { key: string; flip: boolean };

/** The base sheet for a race's walk sprite (`core/base-kit:chars/human_down`) and a facing, with whether it is drawn flipped; none for a sprite that is not a race's walk sheet. */
export function standSheet(raceSprite: string, facing: Dir): Stand | undefined {
  const m = /^(.*chars\/)([a-z]+)_down$/.exec(raceSprite);
  if (!m) return undefined;
  const v = viewOf(facing);
  return { key: `${m[1]}${m[2]}_hit_${v.view}`, flip: v.flip };
}

/** The walk sheet of the player's race in the look they picked, before any clothing; the first race's when there is no player. */
export function bareSheet(bundle: Bundle, player: PublicState['player'] | undefined): string {
  const race = player ? bundle.races[player.race] : undefined;
  return (player?.look === 1 && race?.sprite_alt) || race?.sprite || Object.values(bundle.races)[0]?.sprite || '';
}

/** The effective look is the selected walk sheet, including the drawing of a complete worn set when enabled. */
export function walkLookSheet(bundle: Bundle, state: PublicState, search: string): string {
  return wornSetSheet(bundle, state, bareSheet(bundle, state.player), (key) => key in bundle.sprites, search);
}

/**
 * Whether the figure on the screen is the one the race's base body and clips are drawn on: false for the other look of a race
 * (`sprite_alt`, drawn on its own sheets) and while a complete clothing set is drawn whole (its walk sheet is not the race's own).
 */
export function isBaseFigure(bundle: Bundle, state: PublicState, search: string): boolean {
  const race = bundle.races[state.player.race];
  if (state.player.look === 1 && race?.sprite_alt) return false;
  return walkLookSheet(bundle, state, search) === bareSheet(bundle, state.player);
}

/** Whether the figure as it shows has a calm walk of its own: the race's base figure, with the slow walk drawn from every side. */
export function calmWalkDrawn(bundle: Bundle, state: PublicState, search: string): boolean {
  return hasCalmWalk(bundle.sprites as ClipSprites, state.player.race) && isBaseFigure(bundle, state, search);
}

/** An idle for this exact look and view; B's stand while it is missing or loading, for the race's own sheet only. */
export function restSheet(
  bundle: Bundle, state: PublicState, facing: Dir, search: string, available: (key: string) => boolean,
): Found | Stand | undefined {
  const race = state.player.race;
  const raceSprite = bundle.races[race]?.sprite;
  if (!raceSprite) return undefined;
  const legacy = B_WALK[race] ?? raceSprite;
  const look = walkLookSheet(bundle, state, search);
  let idle = clipFor(bundle.sprites, 'idle', race, facing, 0, look);
  if (!idle && look === legacy) idle = clipFor(bundle.sprites, 'idle', race, facing);
  if (idle && available(idle.key)) return idle;
  // B is the rest of the race's own sheet only: any other look keeps its own walk-sheet pose
  if (look !== legacy) return undefined;
  const base = standSheet(legacy, facing);
  return base && base.key in bundle.sprites && available(base.key) ? base : undefined;
}

const FACINGS: readonly Dir[] = ['down', 'left', 'right', 'up'];

/**
 * The sheets the player's own figure needs before anything else, in the order they are wanted: how they stand, every way round, and how they walk while the race's clips are drawn on them.
 * The world asks for these first (the title's race card or saved game, then the waking; a room draws from the same textures): until they are here only the race's retired walk sheet could stand in, a figure in other clothes seen from above.
 */
export function figureSheets(bundle: Bundle, state: PublicState, search: string): string[] {
  const keys = FACINGS.map((dir) => restSheet(bundle, state, dir, search, (key) => key in bundle.sprites)?.key);
  // both walks: the calm one she sets off in, and the normal pace
  if (isBaseFigure(bundle, state, search)) for (const verb of [GAIT_VERB.slow_walk, GAIT_VERB.walk]) keys.push(...FACINGS.map((dir) => clipFor(bundle.sprites as ClipSprites, verb, state.player.race, dir)?.key));
  return [...new Set(keys.filter((key) => key !== undefined))];
}

/**
 * The sheets whose light maps are fetched before she can show them (normal-maps.ts `ahead`): the walk every way round, the stands, then her other gaits. The other look of a race
 * and a set drawn whole walk and stand on their own walk sheets, one a facing (`poseSheet`).
 */
export function litSheets(bundle: Bundle, state: PublicState, search: string): string[] {
  const own = figureSheets(bundle, state, search);
  if (!isBaseFigure(bundle, state, search)) {
    const look = walkLookSheet(bundle, state, search);
    return [...new Set([...FACINGS.map((dir) => poseSheet(bundle.sprites, look, 'walk', dir).key), ...own])];
  }
  const gaits = raceClips(bundle.sprites as ClipSprites, state.player.race).filter(([, info]) => isShownGait(info)).map(([key]) => key);
  return [...new Set([...own.filter((key) => gaits.includes(key)), ...own, ...gaits])];
}

/** The figure as it shows in a room, by the valley's own rule: the look's idle standing, the race's walk at the distance walked. Undefined where only a walk sheet can show (a set or a look with no such sheet, or one not here). */
export function roomFigure(
  bundle: Bundle, state: PublicState, facing: Dir, search: string, available: (key: string) => boolean, at: { moving: boolean; walked: number; now: number; gait?: Gait },
): { key: string; frame: number; flip: boolean } | undefined {
  if (at.moving) {
    const walk = isBaseFigure(bundle, state, search) ? gaitPose(bundle.sprites as ClipSprites, at.gait ?? 'walk', state.player.race, facing, at.walked) : undefined;
    return walk && available(walk.key) ? { key: walk.key, frame: walk.frame, flip: walk.flip } : undefined;
  }
  const rest = restSheet(bundle, state, facing, search, available);
  return rest && { key: rest.key, frame: 'frames' in rest && rest.frames > 1 ? loopFrame(at.now, rest) : BASE_FRAME, flip: rest.flip };
}

/** The longest the waking stays dark for the figure's own sheets, ms: past it she wakes as she is and each sheet comes in when it lands. */
export const WAKE_HOLD_MS = 2000;
/** The longest it stays dark in all, ms, while the ground she stands on is not whole yet (a slow line): past it she wakes on the overview and the ground comes in under her. */
export const GROUND_HOLD_MS = 4000;

/**
 * The player as they stand facing the viewer, the sheet and the frame: what the world draws at rest, for a window that shows the player's own figure.
 * On the painted page the portrait uses the first frame of the same rest sheet.
 */
export function ownFigure(bundle: Bundle, state: PublicState, painted: boolean, search: string): { ref: string; frame: number } {
  const rest = painted ? restSheet(bundle, state, 'down', search, (key) => key in bundle.sprites) : undefined;
  if (rest) return { ref: rest.key, frame: BASE_FRAME };
  const ref = walkLookSheet(bundle, state, search);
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

/**
 * The idle the valley plays for a race and look in the front view, for a window that shows the choice (the title's race cards): its sheet, frame count, pace
 * and lead. Nothing where the valley rests on a still (a look with no idle yet, the pixel ground).
 */
export function raceRestLoop(bundle: Bundle, race: string, look: number, painted: boolean, search: string): Pick<Found, 'key' | 'frames' | 'frame_ms' | 'lead'> | undefined {
  if (!painted || !bundle.races[race]?.sprite) return undefined;
  const rest = restSheet(bundle, { player: { race, look, worn: {} } } as unknown as PublicState, 'down', search, (key) => key in bundle.sprites);
  return rest && 'frames' in rest && rest.frames > 1 ? rest : undefined;
}
