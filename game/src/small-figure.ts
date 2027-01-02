/**
 * The three small figures the owner accepted (the traveller, the man, the elf woman), off by default: `?small=1`, `?small=man`, `?small=elfwoman` play the human as one of them. 57 to 67 drawn rows, two
 * screen pixels a drawn one at a full screen. Their sheets take the places of the human's in the page's own copy of the bundle, so the shadow, the place among the things and the camera work as for any
 * figure, and no pace of the land moves. Only accepted sheets lie in `public/small/`: a move with no sheet yet is shown by another of the figure's own (`STANDS_IN`), and where none fits it stands.
 * Loaded only when asked for.
 */
import type { Bundle } from '@game/kernel';
import { type ClipSprite, type ClipVerb, type FigureClipView, type Stance, WALK_POSE_STRETCH, showOwnSlowWalk } from './clips';
import { castFactor } from './painted-scale';
import type { SheetKind } from './walking';

export type Side = 'front' | 'side' | 'back' | 'downleft' | 'upleft';
type Move = 'walk1' | 'walk2' | 'fell' | 'stand';
/** `travel_mpx`: the ground a drawing covers, thousandths of an art px. `stance`: the drawings with a foot on the ground, counted by the figure whose foot stands longest: the man's (clips.ts `stepPose`). */
interface Sheet { frames: number; travel_mpx?: number; frame_ms?: number; stance?: Stance; sides: readonly Side[] }

/** The sheets each of the three figures has. `walk1` is the brisk walk, `walk2` the calm one. `stand` is the standing drawing from the front and down-left; on the other sides it is the calm walk's first drawing, until the standing ones are accepted. */
export const SHEETS: Readonly<Record<Move, Sheet>> = {
  walk1: { frames: 12, travel_mpx: 20000, sides: ['side', 'back'] },
  walk2: { frames: 24, travel_mpx: 7179, stance: { lands: [0, 12], poses: 5 }, sides: ['front', 'side', 'back', 'downleft', 'upleft'] },
  fell: { frames: 26, frame_ms: 20, sides: ['side', 'back', 'downleft', 'upleft'] },
  stand: { frames: 1, sides: ['front', 'side', 'back', 'downleft', 'upleft'] },
};
/** Each figure's square cell and its anchor, sheet px. */
export const FIGURES: Readonly<Record<'traveller' | 'man' | 'elfwoman', { cell: number; anchor: readonly [number, number] }>> = {
  traveller: { cell: 128, anchor: [64, 84] },
  man: { cell: 160, anchor: [80, 116] },
  elfwoman: { cell: 160, anchor: [80, 116] },
};
/** The sheets that show each verb, the first the figure has on that side: those after the first stand in until the verb's own are accepted. */
const STANDS_IN: readonly (readonly [ClipVerb, readonly Move[]])[] = [
  ['slow_walk', ['walk2']], ['jog', ['walk1', 'walk2']], ['run', ['walk1', 'walk2']], ['sneak', ['walk1', 'walk2']], ['idle', ['stand']], ['fell', ['fell']], ['quarry', ['fell']],
];
const RACE = 'core/human';
const KIT = 'core/base-kit:chars/human_';
/** Frames in a row of a sheet. */
const COLS = 12;
/** One sheet pixel is one screen pixel at zoom 3: a third of an art pixel. */
const FIT_PERMILLE = 1000 / 3;
const VIEWS: readonly (readonly [view: FigureClipView, side: Side, walk?: string])[] = [
  ['front', 'front', 'down'], ['left', 'side', 'left'], ['back', 'back', 'up'],
  ['down_left', 'downleft'], ['up_left', 'upleft'],
];

/** The sheet that shows a verb on a side, and the side it is drawn from. The blow has no accepted sheet from the front yet: the down-left one shows it. */
function sheetFor(moves: readonly Move[], side: Side): readonly [Move, Side] | undefined {
  const move = moves.find((m) => SHEETS[m].sides.includes(side));
  if (move) return [move, side];
  return side === 'front' && moves[0] === 'fell' ? ['fell', 'downleft'] : undefined;
}

/** The figure the address asks for, or none. */
export function smallAsked(query: string): keyof typeof FIGURES | undefined {
  const asked = new URLSearchParams(query).get('small');
  if (asked === null || asked === '0') return undefined;
  return asked === 'man' || asked === 'elfwoman' ? asked : 'traveller';
}

/** Puts the figure's sheets in the human's places; `bundle` is the page's own copy and is changed in place. False when the address asks for none. */
export function putSmall(bundle: Bundle, query: string): boolean {
  const who = smallAsked(query);
  if (!who) return false;
  const { cell, anchor } = FIGURES[who];
  const sprites = bundle.sprites as Record<string, ClipSprite>;
  // the human's own clips are kept under their keys (the title's cards name them) and are no clip of this race any more
  for (const [name, info] of Object.entries(sprites)) if (info.clip?.race === RACE) sprites[name] = { ...info, clip: { ...info.clip, race: 'core/none' } };
  const put = (name: string, move: Move, side: Side, info: Partial<ClipSprite & SheetKind>): void => {
    castFactor.delete(name);
    const { frames } = SHEETS[move];
    sprites[name] = { url: `small/${who}/${move}-${side}.png`, w: cell, h: cell, frames, density: 4, ...(frames > COLS ? { cols: COLS } : {}), ...info };
  };
  const stride = { travel_mpx: 1000, anchor: [anchor[0], anchor[1]] as [number, number], bob: false };
  for (const [view, side, walk] of VIEWS) {
    // the diagonals' names have a prefix of their own: the kit's human_down_left is a knockdown clip
    const prefix = walk ? KIT : 'small:';
    for (const [verb, moves] of STANDS_IN) {
      const found = sheetFor(moves, side);
      if (!found) continue;
      const { travel_mpx, frame_ms = 40, stance } = SHEETS[found[0]];
      put(`${prefix}${verb}_${view}`, ...found, {
        clip: {
          race: RACE, view, verb, anchor: [anchor[0], anchor[1]], fit_permille: FIT_PERMILLE, frame_ms, hold_ms: 0,
          ...(travel_mpx === undefined ? {} : { travel_mpx: travel_mpx / (verb === 'jog' ? WALK_POSE_STRETCH : 1) }),
        } as ClipSprite['clip'],
        whole: true,
        ...(stance ? { stance } : {}),
      });
    }
    // a move with no sheet shows the walk sheet's standing pose: the figure's own
    put(walk ? `${KIT}${walk}` : `small:stand_${view}`, 'stand', side, { stride });
  }
  const down: ClipSprite & SheetKind = { ...sprites[`${KIT}down`]!, diagonalStandStem: 'small:stand_down' };
  sprites[`${KIT}down`] = down;
  showOwnSlowWalk();
  // the human's second look has no pictures here
  const race = bundle.races[RACE];
  if (race) {
    const { sprite_alt: _, ...own } = race;
    bundle.races = { ...bundle.races, [RACE]: own };
  }
  return true;
}
