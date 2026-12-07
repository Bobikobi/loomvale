/**
 * The wolf's bite as the player sees it, in time and in space (the owner's "not flat", 07.12): a crouch held before the leap, the leap's
 * arc with its height, a hold at the jaws' contact, and the reach that puts the jaws on the figure's body. Pure: no Phaser. The kernel
 * decides the bite; everything here is drawn around its clock (`nextBiteAt`), so the contact frame falls on the kernel's `hurt`.
 *
 * Times are game ms. The bite sheet (`wolf_bite_left`, 13 frames, `frame_ms` each): frames 0-1 sink, frame 2 is the crouch, 3-7 the paws
 * are off the ground, the jaws shut between frames 6 and 7, 8-12 the landing and the stand.
 */
import { seed } from './feel';

/** The crouch is held at least this long before the leap: the wind-up the player sees ahead (queue people fight-feel-easy). */
export const CROUCH_MIN_MS = 250;

/** The frames of the sheet: the first of the crouch, the first airborne, the first after the arc, and where the jaws shut (in frames). */
export const BITE_FRAMES = { crouch: 2, up: 3, down: 8, contact: 6.5 } as const;

/** How high the body rides over the ground at the top of the leap, in game px (the sheet's own rise is on top of this). */
export const LEAP_PEAK_PX = 3;

/** After its last frame the wolf stands this long where it landed, then backs off to where it rests (it never stays over the figure). */
export const LAND_HOLD_MS = 200;

/** How long the eye's trail lasts on the leap, ms (the owner's liked demo: gone within about 250). */
export const TRAIL_MS = 250;

/** The shadow while the body is up: this share of its size and of its strength at the top of the arc (it grows back at the landing). */
export const SHADOW_AT_PEAK = { size: 0.7, strength: 0.55 } as const;

/**
 * The figure's body and the jaws (game px): the half width of the elf's silhouette, how far the jaws overlap it at the contact frame
 * ("a few px of overlap is right, draw order by feet"), and how far the jaw tip is in front of the foot point at the contact frame of the
 * left sheet (sheet px: the tip is at x 40 and the foot at 110 in the frames 6 and 7, held by `tools/test/wolf-bite-sheet.test.ts`).
 */
export const BITE_REACH = { bodyHalf: 2, overlap: 1.5, tipSheetPx: 70 } as const;

/** Where the red eye is in each frame of the left sheet, in sheet px (measured on the pictures; the sheet test holds them). */
export const BITE_EYE: readonly (readonly [number, number])[] = [
  [77.2, 59.8], [77.2, 68.8], [69.2, 55.8], [58.2, 56.8], [54.5, 57.7], [52.6, 58.5], [51.5, 58.5], [55.0, 56.5], [56.6, 64.6], [57.2, 69.8], [56.2, 64.8], [54.2, 60.8], [53.2, 59.8],
];

/**
 * The quick front snap, which has no sheet (a wolf above or below the player): the code lunge reaches `px` toward the figure, so the jaws
 * reach her body, and out again; the wolf rests `rest` px past the edge of the tile beside her, so it never ends on hers.
 */
export const SNAP = { px: 10, rest: 4 } as const;

/** The nearest the foot rests to the player's middle, beside them, so the jaws shut on the body's edge: the tip's reach less the overlap, plus the body. */
export function restBeside(scale: number): number {
  return BITE_REACH.tipSheetPx * scale + BITE_REACH.bodyHalf - BITE_REACH.overlap;
}

/** One bite's shape: a plain leap or a feint first, how long the crouch is held, and the feint's wait and circle (varied by the bite, not a template). */
export interface BitePlan {
  variant: 'leap' | 'feint';
  /** the crouch held before the leap, ms (at least `CROUCH_MIN_MS`) */
  hold: number;
  /** a feint: crouch, then this long standing and waiting, then the circle, then the leap */
  feintCrouch: number;
  wait: number;
  circle: number;
  /** the circle's side and its reach, game px */
  side: 1 | -1;
  circlePx: number;
}

/** The plan of the `n`th bite of a hunt by threat `id`: the same id and number always give the same plan; every third bite is a feint. */
export function planFor(id: string, n: number): BitePlan {
  const r = (k: number, lo: number, hi: number) => lo + (seed(id, n * 7 + k) / 0xffff) * (hi - lo);
  const feint = n % 3 === 1;
  return {
    variant: feint ? 'feint' : 'leap',
    hold: Math.round(r(1, CROUCH_MIN_MS, 450)),
    feintCrouch: Math.round(r(2, 300, 450)),
    wait: Math.round(r(3, 250, 600)),
    circle: Math.round(r(4, 450, 650)),
    side: seed(id, n * 7 + 5) % 2 === 0 ? 1 : -1,
    circlePx: Math.round(r(6, 5, 8)),
  };
}

/** From the start of the feint (or the leap, for a plain one) to the contact frame, ms: the whole of what the player sees before the bite lands. */
export function biteLead(plan: BitePlan, frameMs: number): number {
  const leap = plan.hold + BITE_FRAMES.contact * frameMs;
  return plan.variant === 'feint' ? plan.feintCrouch + plan.wait + plan.circle + leap : leap;
}

/**
 * The sheet's own time (ms into its frames) `elapsed` ms after the leap began: the two sinking frames play, the crouch holds for
 * `plan.hold`, the sheet plays on, and at the jaws' contact it holds again for `stop` (the hit-stop, feel.ts `hitstopMs`).
 */
export function leapClock(elapsed: number, plan: Pick<BitePlan, 'hold'>, stop: number, frameMs: number): number {
  // the first two frames sink, then the crouch holds, then the sheet plays on; at the contact it holds again
  const lead = (BITE_FRAMES.crouch) * frameMs;
  const afterHold = elapsed < lead ? elapsed : elapsed < lead + plan.hold ? lead : elapsed - plan.hold;
  const contact = BITE_FRAMES.contact * frameMs;
  return afterHold < contact ? afterHold : afterHold < contact + stop ? contact : afterHold - stop;
}

/** How high the body is over the ground at sheet time `sheetMs`: a half sine over the airborne frames, 0 on the ground. */
export function leapLift(sheetMs: number, frameMs: number, peak: number = LEAP_PEAK_PX): number {
  const from = BITE_FRAMES.up * frameMs;
  const to = BITE_FRAMES.down * frameMs;
  if (sheetMs <= from || sheetMs >= to) return 0;
  return peak * Math.sin((Math.PI * (sheetMs - from)) / (to - from));
}

/** The shadow's size and strength at a lift: full on the ground, `SHADOW_AT_PEAK` at the top of the arc. */
export function shadowAtLift(lift: number, peak: number = LEAP_PEAK_PX): { size: number; strength: number } {
  const k = peak <= 0 ? 0 : Math.min(1, Math.max(0, lift / peak));
  return { size: 1 - (1 - SHADOW_AT_PEAK.size) * k, strength: 1 - (1 - SHADOW_AT_PEAK.strength) * k };
}

/** What a feint shows `elapsed` ms in: the crouch, the wait standing, the circle (with its sideways offset), then it is over and the leap begins. */
export function feintAt(elapsed: number, plan: BitePlan): { phase: 'crouch' | 'wait' | 'circle' | 'done'; offset: number } {
  if (elapsed < plan.feintCrouch) return { phase: 'crouch', offset: 0 };
  const w = elapsed - plan.feintCrouch;
  if (w < plan.wait) return { phase: 'wait', offset: 0 };
  const c = w - plan.wait;
  if (c >= plan.circle) return { phase: 'done', offset: 0 };
  // out and back along the side once: the wolf paces round the player's front, never nearer
  return { phase: 'circle', offset: plan.side * plan.circlePx * Math.sin((Math.PI * c) / plan.circle) };
}
