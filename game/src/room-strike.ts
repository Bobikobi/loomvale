/**
 * A strike as a room sees it (docs/design/NATURE.md section 5, "Indoors"): it comes in by the window. The panes light most, then the window's patch on the floor, and the rest of the room
 * answers less the farther it stands from the window. No sheet of white over the room: what the strike lights it brightens in its own colour. Pure numbers; lightning.ts gives the strokes, house-room.ts and
 * scenes/room.ts lay them, and nothing of it is drawn between strokes.
 */
import { SHELTERED_STORM_LEVEL } from './audio/nature-schedule';
import look from './lightning-look.json';
import { type RoomLight, type Share, shadeUnder } from './room-shade';

/** The brightest stroke there is, as the valley hands it to a room. */
export const STRIKE_FULL = look.nearLift * SHELTERED_STORM_LEVEL;

/** A strike's thunder this soon after its first light is a near one's (some 700 metres and less), and light after this long a dark is another strike's. */
const NEAR_MS = 2150;
const DARK_MS = 3000;

/** Tells a near strike by the time from its first light to its thunder, as people do: how bright the frames happened to catch it does not matter. */
export class StrikeWatch {
  private first = -Infinity;
  private last = -Infinity;

  /** Every frame, with the light of it. */
  see(lift: number, now: number): void {
    if (lift <= 0) return;
    if (now - this.last > DARK_MS) this.first = now;
    this.last = now;
  }

  /** Whether the thunder that comes now is a near strike's. */
  near(now: number): boolean {
    return now - this.first <= NEAR_MS;
  }
}

export const STRIKE = {
  /** the light on the wall by the window at the brightest stroke, as a share of the day's, by channel: colder than any flame */
  near: [0.3, 0.4, 0.52],
  /** and on the wood round the window, which is brown and turns to sunlit gold under any light with much red in it: whole to `whole` units from the glass, gone at `gone` */
  core: { light: [0.04, 0.26, 0.62], whole: 12, gone: 34 },
  /** what of it reaches the far end of the room, and how far from the window it falls to that, in room units */
  far: 0.05,
  reach: 62,
  /** how much of its answer a room gives by day, when it is lit already */
  day: 0.7,
  /** the sky in the panes, and what the strike leaves of the patch's own sunlit colour */
  sky: [0.9, 0.96, 1],
  patch: [0.2, 0.62, 1],
} as const;

/** Units of the room to a texel of the strike's picture: its light turns slowly, and the picture is drawn smooth, so a sixteenth of the points is enough and the room opens without waiting for it. */
export const STRIKE_TEXEL = 4;

/** A stroke's shares in a room, 0 to 1: how much of the panes is lit sky, how strong the patch lies, and how strongly the room answers. */
export interface RoomStrike {
  pane: number;
  patch: number;
  room: number;
}

/** What a stroke of `lift` (lightning.ts, sheltered) does in a room, `night` 0 to 1. A far strike is still seen in the panes, while the room hardly answers it. */
export function strikeOf(lift: number, night: number): RoomStrike {
  const share = Math.min(1, Math.max(0, lift / STRIKE_FULL));
  return { pane: Math.sqrt(share), patch: share, room: share * (STRIKE.day + (1 - STRIKE.day) * night) };
}

/** The strike's own light at a place of the room, by channel, for a window whose middle is at `from`. */
export function strikeLight(from: { x: number; y: number }, x: number, y: number): [number, number, number] {
  const off = Math.hypot(x - from.x, (y - from.y) * 0.8);
  const t = Math.min(1, off / STRIKE.reach);
  const near = STRIKE.far + (1 - STRIKE.far) * (1 - t * t * (3 - 2 * t));
  const { light, whole, gone } = STRIKE.core;
  const u = Math.min(1, Math.max(0, (off - whole) / (gone - whole)));
  const core = 1 - u * u * (3 - 2 * u);
  return [0, 1, 2].map((c) => (STRIKE.near[c]! + (light[c]! - STRIKE.near[c]!) * core) * near) as [number, number, number];
}

/** How much brighter it makes what stands there. By night (`lights`, the room's own) its light is beside what the night has left (room-shade.ts), so a place by the fire answers less than a dark one; by day no flame counts. Never more than twice as bright. */
export function strikeGain(from: { x: number; y: number }, lights: readonly RoomLight[] | undefined, x: number, y: number): [number, number, number] {
  const shade = lights ? shadeUnder(lights, x, y) : [1, 1, 1];
  return strikeLight(from, x, y).map((v, c) => Math.min(1, v / shade[c]!)) as [number, number, number];
}

/** One colour laid over another by `share`: the tint and the alpha that draw both in one picture. */
export function laidOver(under: number, alpha: number, over: Share, share: number): { tint: number; alpha: number } {
  const a = share + (1 - share) * alpha;
  if (a <= 0) return { tint: under, alpha: 0 };
  let tint = 0;
  for (let c = 0; c < 3; c++) {
    const below = ((under >> (16 - 8 * c)) & 255) * alpha * (1 - share);
    tint = tint * 256 + Math.round((below + 255 * over[c]! * share) / a);
  }
  return { tint, alpha: a };
}
