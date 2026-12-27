/**
 * What a room itself sounds like: its fire, louder as the player comes near and never quite gone inside four walls, and the player's steps on its boards. What happens outside comes
 * through the walls, what lies there steadily does not (audio/beds.ts `Walls`). Measures are room units (house-room.ts), at the player's soles. No voice of its own: the fire is the valley's crackle, a step the valley's wood.
 */
import type { Gait, SpriteInfo } from '@game/kernel';
import { sound } from './audio';
import { sideOf } from './audio/distance';
import { falloff } from './audio/spatial';
import { footfallsBetween } from './audio/steps';
import { type ClipSprites, gaitPose } from './clips';
import { T } from './config';
import { type RoomSheet, flameLights } from './house-room';
import type { Dir } from './input';
import { ART_PX } from './walking';

type Rect = readonly [x: number, y: number, w: number, h: number];

/** A fire heard in its room: its level beside it and at the room's far end, and the highs that iron keeps in (Hz). */
export interface FireVoice {
  near: number;
  far: number;
  cutoff?: number;
}

/** By what the fire burns in (house-room.ts `fire.on`): an open hearth is bright, a stove's fire dull behind its iron. A fire in anything else is silent. */
export const FIRE_VOICE: Readonly<Record<string, FireVoice>> = {
  stone_hearth: { near: 0.9, far: 0.2 },
  iron_stove: { near: 0.5, far: 0.12, cutoff: 700 },
};
/** Beside the fire (the first cell one can stand on), and the far end of a room. */
export const HEARTH_RANGE = [20, 120] as const;

/** A step on boards, and one on a runner or a mat. */
export const BOARD_STEP = 1;
export const CLOTH_STEP = 0.45;
/** The cloths that lie on the floors, by their rows in a room's sheet. */
const CLOTHS: ReadonlySet<string> = new Set(['woven_floor_mat', 'runner']);

/** The room's fire as heard from (x, y); undefined where the room has none with a voice. */
export function hearthHeard(d: RoomSheet, x: number, y: number): { level: number; pan: number; cutoff?: number } | undefined {
  const voice = FIRE_VOICE[d.fire.on];
  const fire = flameLights(d)[0];
  if (!voice || !fire) return undefined;
  const far = Math.hypot(fire.x - x, fire.y - y);
  const near = falloff(far, ...HEARTH_RANGE);
  return { level: voice.far + (voice.near - voice.far) * near, pan: sideOf(fire.x - x, far, HEARTH_RANGE[0]), cutoff: voice.cutoff };
}

/** Where the cloths of a painted room lie on its floor. */
export function roomCloths(d: RoomSheet): Rect[] {
  return d.objects.filter((o) => CLOTHS.has(o.id)).map(({ at, frame }) => [(at[0] - d.inside[0]) / d.px, (at[1] - d.inside[1]) / d.px, frame[2] / d.px, frame[3] / d.px]);
}

/** The cloths of a room of kit pieces, as scenes/room.ts lays them on the door's column: the runner, and the mat inside the door, which a cellar has not. */
export function kitCloths(door: number, rows: number, cellar: boolean): Rect[] {
  const runner: Rect = [door * T + T / 2 - 12, cellar ? 5 * T : 5 * T - 12, 24, 64];
  return cellar ? [runner] : [runner, [door * T, rows * T - 8, 16, 8]];
}

/** How loud a step is at (x, y): softer on a cloth. */
export function stepLevel(cloths: readonly Rect[], x: number, y: number): number {
  return cloths.some(([cx, cy, w, h]) => x >= cx && x < cx + w && y >= cy && y < cy + h) ? CLOTH_STEP : BOARD_STEP;
}

/**
 * The art px the body walks in one cycle of the walk it shows, two contacts: the shown clip's own (`step`: what a distance counts for on it, room-native.ts), else the stride sheet's
 * (`stride`), else a tile a leg, as an older sheet is drawn.
 */
export function walkCycle(sprites: Readonly<Record<string, SpriteInfo>>, race: string, facing: Dir, shown: string, step: number, stride?: number, gait: Gait = 'walk'): number {
  const clip = gaitPose(sprites as ClipSprites, gait, race, facing, 0);
  if (clip?.key === shown && clip.poseTravel && step > 0) return (clip.poseTravel * clip.frames) / step;
  return stride ?? 2 * ART_PX;
}

/** How often the fire's level follows the player, ms. */
const BEAT_MS = 100;

/** The ear of one visit to a room. */
export class RoomSound {
  private next = 0;

  constructor(private readonly sheet: RoomSheet | undefined, private readonly cloths: readonly Rect[]) {}

  /** The fire, from where the player stands. */
  listen(time: number, x: number, y: number): void {
    if (!this.sheet || time < this.next) return;
    this.next = time + BEAT_MS;
    const fire = hearthHeard(this.sheet, x, y);
    if (fire) sound.hearth(fire.level, fire.pan, fire.cutoff);
  }

  /** The steps of one frame: a contact each time the walk's own cycle sets a foot down between the two distances walked. */
  walked(from: number, to: number, cycle: number, x: number, y: number, race: string): void {
    const feet = footfallsBetween(from, to, cycle);
    if (feet.length === 0) return;
    const level = stepLevel(this.cloths, x, y);
    sound.boards(feet.map((at) => ({ contact: Math.round(at / (cycle / 2)), level })), { id: 'player', race });
  }

  /** The visit is over: its fire goes quiet. */
  end(): void {
    sound.hearth(0);
  }
}
