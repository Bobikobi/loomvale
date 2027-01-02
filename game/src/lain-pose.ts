/**
 * How a start's own tool lies on a painted land, and its picture turned to lie so (lain.ts draws it). Without Phaser, so that the build knows the ground each of them
 * covers (painted-kit-seats.ts).
 */
import type { Rest } from './cast';
import { PAINTED_SCREEN_PX_PER_ART_PX } from './contact';
import { T } from './config';
import { FIND_LIES } from './mist';
import { ART_PX } from './walking';

export interface LainPose {
  /** degrees clockwise */
  tilt: number;
  /** drawn as in a mirror, before the turn */
  mirror?: boolean;
  /** how it meets the ground (cast.ts Rest) */
  rest: Rest;
  /** art px a sheet px, where a find's size today (contact.ts GROUND_FIND) is not the one to lie at */
  factor?: number;
  /** a contact shade of its own, where the common one is hardly seen */
  shade?: typeof SHADE;
  /** it catches a near torch on its upper edge */
  edge?: true;
}

/** the contact shade: its strongest alpha, its blur (art px) and how far south of the thing it lies (art px) */
export const SHADE: { alpha: number; sigma: number; down: number } = { alpha: 0.6, sigma: 1.5, down: 1 };
const DEEP = { alpha: 0.85, sigma: 1.5, down: 2.5 };

/**
 * A walking staff of 1.5 m is 43 art px long (today 27). The axe keeps today's 28 (0.9 m is 26) and lies on its side, its haft 18 degrees off level, the blade toward the
 * viewer and the head to the east, out of the mist that lies over the west of its tile at the start.
 * The trowel (27 long, 0.3 m is
 * 9, at most 17) keeps the size it has in the hand.
 */
const POSES: Readonly<Record<string, LainPose>> = {
  'items/walking-staff': { tilt: FIND_LIES.tilt, rest: 'lying', factor: 0.5, edge: true },
  'items/axe': { tilt: 72, mirror: true, rest: 'lying', shade: DEEP },
  'items/trowel': { tilt: FIND_LIES.tilt, rest: 'lying' },
};

/** art px: how far round the thing the grass is pressed */
export const PRESSED = 3;

/** World pixels from the bottom of its tile up to a find's middle. */
export const FIND_UP = 8;

export const lainPose = (ref: string): LainPose | undefined => POSES[ref.slice(ref.indexOf(':') + 1)];

/** Whether a thing's picture has a way to lie: every start's own tool must, or it lies half-buried with no star to find it by. */
export const hasPose = (ref: string): boolean => lainPose(ref) !== undefined;

/** The thing's own picture turned to lie, `natural` the scale it shows at on the ground with no pose: its px, which of them are solid, its side and the same in art px. */
export function lainPicture(pose: LainPose, src: Uint8ClampedArray, fw: number, fh: number, natural: number): {
  data: Uint8ClampedArray<ArrayBuffer>; solid: Uint8Array; size: number; cells: number; density: number;
} {
  // one texel of the baked picture is one screen pixel at the game's zoom, so it is as sharp as the kit's own drawn at this size
  const n = PAINTED_SCREEN_PX_PER_ART_PX;
  const density = (n * ART_PX) / T;
  const scale = pose.factor === undefined ? natural * density : pose.factor * n;
  const room = PRESSED + 3 * Math.ceil((pose.shade ?? SHADE).sigma) + 2;
  // a whole, even number of art px, so its corner lies on the art grid
  const cells = 2 * Math.ceil((Math.hypot(fw, fh) * scale) / n / 2 + room);
  const size = cells * n;
  const [cos, sin] = [Math.cos((pose.tilt * Math.PI) / 180), Math.sin((pose.tilt * Math.PI) / 180)];
  const data = new Uint8ClampedArray(size * size * 4);
  const solid = new Uint8Array(size * size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const [dx, dy] = [(i + 0.5 - size / 2) / scale, (j + 0.5 - size / 2) / scale];
      const across = Math.floor(dx * cos + dy * sin + fw / 2);
      const u = pose.mirror ? fw - 1 - across : across;
      const v = Math.floor(-dx * sin + dy * cos + fh / 2);
      if (u < 0 || v < 0 || u >= fw || v >= fh) continue;
      const at = (v * fw + u) * 4;
      if (src[at + 3]! < 128) continue;
      const to = j * size + i;
      solid[to] = 1;
      for (let c = 0; c < 4; c++) data[to * 4 + c] = src[at + c]!;
    }
  }
  return { data, solid, size, cells, density };
}
