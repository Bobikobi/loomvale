/**
 * How a fight reads on screen (the owner's "exciting and dangerous", 07.12): what one blow does the moment the kernel tells it, and the
 * swing streak behind the figure's fist. Pure: no Phaser. The kernel decides every outcome; combat is off (`combat.enabled`), so no
 * outcome of a fight reaches the screen in play yet. A wolf's wind-up carries no mark: its own motion and sound warn (the owner, 08.12).
 * When that wind-up runs is here too.
 */
import type { GameEvent } from '@game/kernel';
import { flashFrames, hitstopMs } from './feel';
import { SNAP, SNAP_LEAD_MS, WARN_AHEAD_MS, type BiteClock } from './bite-plan';
import type { SfxId } from './audio/sfx';

/**
 * Whether a drawn wolf is winding up now: from the start of a planned crouch to the takeoff, or from the planning of a snap (which may
 * start later, `WARN_AHEAD_MS` before the bite) to its contact. A leap found due late warns for what is left of its crouch. A feint's
 * bluff is none, or the player learns to read past the snarl; the leap that follows it is one. A leap with no warning ahead (`warn` off:
 * the kernel has bitten already) is none either. Its first frame is when the snarl sounds.
 */
export function windingUp(c: BiteClock, now: number): boolean {
  const bite = c.bite;
  if (bite?.warn && now >= bite.start && now - bite.start < bite.plan.tell) return true;
  const snap = c.snap;
  return snap !== undefined && now - snap.start < SNAP_LEAD_MS;
}

/**
 * A wolf that draws no crouch of its own (it keeps its den, or motion is reduced): `left` ms before the kernel's next bite it holds the
 * sheet's crouch pose, still, and snarls as it takes it.
 */
export function crouchHeld(left: number): boolean {
  return left > 0 && left <= WARN_AHEAD_MS;
}

/**
 * Whether the wolf stands lowered now: the player is above or below it, so no sheet crouches that way, and it keeps its facing and its eyes
 * and sinks instead, through a held wind-up or a front snap until it lunges. Never with motion reduced.
 */
export function sinking(c: { held?: boolean; sidePose?: boolean; snap?: { start: number } }, now: number, motion: boolean): boolean {
  if (!motion || c.sidePose) return false;
  return c.held === true || (c.snap !== undefined && now - c.snap.start < SNAP.windup);
}

/** One sound of the existing set and how loud. */
export interface BlowSound {
  id: SfxId;
  gain: number;
}

/** What one outcome of a fight does on screen and in the ear, the frame it is told. */
export interface Blow {
  /** whose blow it is, and that figure's id */
  by: 'player' | 'foe';
  from: string;
  /** the struck foe, when the figure's blow landed on one */
  foe?: string;
  /** the swing and the struck body hold this long; 0 for a blow that did not land */
  stopMs: number;
  /** the struck foe shows white this long */
  flashMs: number;
  sounds: BlowSound[];
}

/** The beat of a fight's event, or nothing for an event that is no blow. Fights only: gathering has its own sounds and no hit feel. */
export function blowOf(e: GameEvent, motion: boolean): Blow | undefined {
  if (e.e !== 'hit' && e.e !== 'fight_miss' && e.e !== 'fight_guard' && e.e !== 'fight_dodge') return undefined;
  const by = e.striker.side;
  const landed = e.e === 'hit';
  const heavy = e.kind === 'critical';
  const sounds: BlowSound[] = [];
  if (by === 'player') {
    sounds.push({ id: 'rustle', gain: 0.7 });
    if (landed) sounds.push({ id: 'thud', gain: heavy ? 0.9 : 0.7 });
    if (landed && heavy) sounds.push({ id: 'crack', gain: 0.45 });
  } else sounds.push(e.e === 'fight_guard' ? { id: 'strike', gain: 0.6 } : { id: 'snap', gain: 0.6 });
  const foe = by === 'player' && landed && e.struck.side === 'foe' ? e.struck.id : undefined;
  return {
    by,
    from: e.striker.id,
    ...(foe === undefined ? {} : { foe }),
    stopMs: landed ? hitstopMs(motion, heavy) : 0,
    flashMs: foe === undefined ? 0 : (flashFrames(motion) * 1000) / 60,
    sounds,
  };
}

/**
 * Where the fist is in each strike sheet: the frame it is furthest out (`contact`, where the blow's clip starts) and three places on its way
 * there, oldest first, in sheet px of the frame (the sheets face left; a right-facing figure is flipped). The figure strikes bare-handed:
 * no sheet holds a blade. Measured on the pictures; `tools/test/strike-fist.test.ts` holds them on the drawn arm.
 */
export const STRIKES: Readonly<Record<string, { contact: number; path: readonly (readonly [number, number])[] }>> = {
  'chars/elf_strike_left': { contact: 4, path: [[47, 68], [47, 46], [30, 47]] },
  'chars/elf_strike_front': { contact: 21, path: [[54, 64], [46, 61], [42, 55]] },
  'chars/elf_strike_back': { contact: 21, path: [[33, 62], [24, 52], [20, 46]] },
  'chars/human_strike_left': { contact: 23, path: [[42, 64], [32, 56], [28, 53]] },
  'chars/human_strike_front': { contact: 22, path: [[49, 62], [43, 61], [39, 57]] },
  'chars/human_strike_back': { contact: 20, path: [[31, 69], [28, 61], [25, 57]] },
  'chars/skeleton_strike_left': { contact: 23, path: [[40, 66], [26, 58], [20, 55]] },
  'chars/skeleton_strike_front': { contact: 24, path: [[37, 58], [29, 51], [25, 50]] },
  'chars/skeleton_strike_back': { contact: 24, path: [[47, 55], [28, 45], [21, 42]] },
};

/** The fist's record for a sheet by the key the game holds it under (the core kit's own sheets only: another's art has its own arm). */
export function strikeOf(key: string): (typeof STRIKES)[string] | undefined {
  return STRIKES[key.replace(/^core\/base-kit:/, '')];
}

/** After the hit-stop the streak fades over this long, ms (three frames of the screen). */
export const STREAK_FADE_MS = 50;

/** The streak's strength `age` ms after the blow landed with a hold of `stopMs`: full through the hold, then out. */
export function streakAlpha(age: number, stopMs: number): number {
  if (age < 0) return 0;
  if (age < stopMs) return 1;
  return Math.max(0, 1 - (age - stopMs) / STREAK_FADE_MS);
}

/** The figure's picture as the screen holds it: what a sheet pixel's place in the world is read from. */
export interface Stood {
  x: number;
  y: number;
  displayOriginX: number;
  displayOriginY: number;
  scaleX: number;
  scaleY: number;
  flipX: boolean;
  /** the frame's width, sheet px */
  width: number;
}

/** The world place of a sheet pixel of the figure's frame; a flipped figure mirrors about its frame's middle. */
export function sheetPoint(s: Stood, [px, py]: readonly [number, number]): { x: number; y: number } {
  const across = s.flipX ? s.width - px : px;
  return { x: s.x + (across - s.displayOriginX) * s.scaleX, y: s.y + (py - s.displayOriginY) * s.scaleY };
}

/**
 * The streak's pieces: two short lines trailing the fist, one over the arm and one under it (`gap` apart from it), along the way the fist
 * travelled last; the lower one shorter, so they do not read as rails. Each grows from its tail to the hand (`k` 0 to 1). A line along
 * the fist's whole path was tried first and read as a bent stick.
 */
export function streakRuns(path: readonly { x: number; y: number }[], gap: number, length: number, pieces = 5): { x0: number; y0: number; x1: number; y1: number; k: number }[] {
  const tip = path[path.length - 1]!;
  const from = path[path.length - 2]!;
  const d = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const ux = (tip.x - from.x) / d;
  const uy = (tip.y - from.y) / d;
  const out: { x0: number; y0: number; x1: number; y1: number; k: number }[] = [];
  for (const [side, long] of [[-1, length], [1, length * 0.65]] as const) {
    // across the way of travel: `side` -1 is over a punch to the left or to the right alike
    const over = ux < 0 ? -1 : 1;
    const ox = -uy * gap * side * over;
    const oy = ux * gap * side * over;
    const at = (t: number) => ({ x: tip.x + ox - ux * long * (1 - t), y: tip.y + oy - uy * long * (1 - t) });
    for (let j = 0; j < pieces; j++) {
      const p = at(j / pieces);
      const q = at((j + 1) / pieces);
      out.push({ x0: p.x, y0: p.y, x1: q.x, y1: q.y, k: (j + 1) / pieces });
    }
  }
  return out;
}

/** The lightest of the colours given (0xRRGGBB), by eye's weight: the streak is cut from the figure's own picture. */
export function lightest(colours: readonly number[]): number | undefined {
  const weight = (c: number) => 3 * (c >> 16) + 6 * ((c >> 8) & 0xff) + (c & 0xff);
  return colours.reduce<number | undefined>((best, c) => (best === undefined || weight(c) > weight(best) ? c : best), undefined);
}
