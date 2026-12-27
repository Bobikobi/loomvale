/**
 * The wolf's bite as the player sees it, in time and in space (the owner's "not flat", 07.12): a crouch held before the leap, the leap's
 * arc with its height, a hold at the jaws' contact, and the reach that puts the jaws on the figure's body. Pure: no Phaser. The kernel
 * decides the bite; everything here is drawn around its clock (`nextBiteAt`), so the contact frame falls on the kernel's `hurt`.
 *
 * Times are game ms and come from the sheet's own data by phase (kit `creature_clip.phase_ms`: tell, strike, recover). The bite sheet
 * (`wolf_bite_left`, 13 frames): frames 0-1 sink, frame 1 is the held low crouch, frame 2 pushes off, 3-7 the paws are off the ground, the jaws shut half way
 * through frame 6, 8-12 the landing and the stand. A place in the clip is counted in frames (`leapAt`).
 */
import { seed } from './feel';

/** The crouch is held at least this long before the leap: the wind-up the player sees ahead (queue people fight-feel-easy). */
export const CROUCH_MIN_MS = 250;

/** The frames of the sheet: the low crouch (head down, shoulders hunched), the push off it, the first airborne, the first after the arc, and where the jaws shut (in frames). */
export const BITE_FRAMES = { low: 1, crouch: 2, up: 3, down: 8, contact: 6.5 } as const;

/** How high the body rides over the ground at the top of the leap, in game px (the sheet's own rise is on top of this). */
export const LEAP_PEAK_PX = 3;

/** After its last frame the wolf stands this long where it landed, then backs off to where it rests (it never stays over the figure). */
export const LAND_HOLD_MS = 120;

/** A `hurt` the kernel tells this soon after a leap began is that leap's own bite: no second leap and no code lunge are drawn for it. */
export const LEAP_COVERS_MS = 1500;

/** How long the eye's trail lasts on the leap, ms (the owner's liked demo: gone within about 250). */
export const TRAIL_MS = 250;

/**
 * How much of the head's rise the eye trail shows. The head climbs more than it travels in the leap, so a streak along its true path
 * hangs down from the eye across the muzzle; this share of it runs back from the eye and still leans the way the head came.
 */
export const TRAIL_RISE = 0.2;

/** The streak as drawn: where the eye has been, oldest first, with all but `TRAIL_RISE` of the height difference to the newest taken out. */
export function trailShape<P extends { x: number; y: number }>(points: readonly P[]): P[] {
  const head = points[points.length - 1];
  return head ? points.map((p) => ({ ...p, y: head.y + (p.y - head.y) * TRAIL_RISE })) : [];
}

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
  [77.2, 59.8], [77.2, 68.8], [69.2, 55.8], [59.7, 51], [55.7, 50.7], [53.7, 51.7], [52.7, 51.7], [55.0, 56.5], [56.6, 64.6], [57.2, 69.8], [56.2, 64.8], [54.2, 60.8], [53.2, 59.8],
];

/**
 * The quick front snap, which has no sheet (a wolf above or below the player): the picture is moved by code. It draws `back` px away from
 * the figure and holds there (the wind-up, `windup` ms), shoots `px` toward her in `strike` ms so the jaws reach her body, holds for the
 * hit-stop and returns in `recover` ms. The wolf rests `rest` px past the edge of the tile beside her, so it never ends on hers. The
 * bite sheet's own phases are not used: there is no front sheet.
 */
export const SNAP = { px: 13, rest: 4, back: 3, windup: 250, draw: 160, strike: 90, recover: 200 } as const;

/** From the snap's start to its contact, ms: planned this long before the kernel's bite. */
export const SNAP_LEAD_MS = SNAP.windup + SNAP.strike;
/**
 * How far ahead of the kernel's bite a warning with no crouch of its own starts, ms: a front snap's, a den wolf's, and every one with
 * reduced motion. Well over the 250 the player needs, since the bite's clock is sometimes read late.
 */
export const WARN_AHEAD_MS = 500;
/** How far a wind-up with the player above or below lowers the wolf, in sheet pixels (`sinking`): its paws stay on their ground line. */
export const SINK_PX = 3;

/**
 * How far toward the figure the snapping wolf is drawn `elapsed` ms after the snap began, game px (negative while it draws back);
 * `stop` is the hold at contact. Undefined once the snap is over.
 */
export function snapAt(elapsed: number, stop: number): number | undefined {
  if (elapsed < SNAP.draw) return -SNAP.back * Math.sin((Math.PI / 2) * Math.max(0, elapsed / SNAP.draw));
  if (elapsed < SNAP.windup) return -SNAP.back;
  const hit = elapsed - SNAP.windup;
  // it gathers speed into the contact
  if (hit < SNAP.strike) return -SNAP.back + (SNAP.px + SNAP.back) * (hit / SNAP.strike) ** 2;
  const after = hit - SNAP.strike - stop;
  if (after < 0) return SNAP.px;
  return after < SNAP.recover ? SNAP.px * (1 - after / SNAP.recover) : undefined;
}

/** The nearest the foot rests to the player's middle, beside them, so the jaws shut on the body's edge: the tip's reach less the overlap, plus the body. */
export function restBeside(scale: number): number {
  return BITE_REACH.tipSheetPx * scale + BITE_REACH.bodyHalf - BITE_REACH.overlap;
}

/**
 * The row a drawn wolf stands on, world units: a whole one on its way, and one art pixel's grid (a quarter) once it is beside the figure on the row of
 * their soles. A whole unit there would put it over them or under them by where they happen to stand (prop-depth.ts FEET_TIE is a quarter).
 */
export function standRow(y: number, beside: boolean): number {
  return beside ? Math.round(y * 4) / 4 : Math.round(y);
}

/**
 * The landing puff starts at this frame of the `landing-dust` sheet: its first three are low and flat, and with the ground line along the
 * pivot row (cut off below) they read as a stick under the paws. From here it is rounded clumps that rise and thin.
 */
export const DUST_FROM = 3;

/** The time of each phase of a bite, ms (kit `creature_clip.phase_ms`). */
export interface BiteTiming {
  /** the wind-up from the clip's start to the paws leaving the ground: the shortest and the longest */
  tell: readonly [number, number];
  /** from the takeoff to the jaws' contact */
  strike: number;
  /** from the contact to the clip's end, the hit-stop not counted */
  recover: number;
}

/** A sheet's timing: its own by phase, or for a sheet without one, what its `frame_ms` gives with the crouch held `CROUCH_MIN_MS`. */
export function timingOf(clip: { phase_ms?: BiteTiming; frame_ms: number; frames: number }): BiteTiming {
  if (clip.phase_ms) return clip.phase_ms;
  const tell = BITE_FRAMES.crouch * clip.frame_ms + CROUCH_MIN_MS;
  return { tell: [tell, tell], strike: (BITE_FRAMES.contact - BITE_FRAMES.up) * clip.frame_ms, recover: (clip.frames - BITE_FRAMES.contact) * clip.frame_ms };
}

/** How long the sink takes at the start of the tell, before the low crouch holds: they move at the strike's own pace. */
export function sinkMs(timing: Pick<BiteTiming, 'strike'>): number {
  return (BITE_FRAMES.crouch * timing.strike) / (BITE_FRAMES.contact - BITE_FRAMES.up);
}

/** One bite's shape: a plain leap or a feint first, how long its tell is, and the feint's wait and circle (varied by the bite, not a template). */
export interface BitePlan {
  variant: 'leap' | 'feint';
  /** from the leap's start to the takeoff, ms: the sink and the held crouch */
  tell: number;
  /** a feint: crouch, then this long standing and waiting, then the circle, then the leap */
  feintCrouch: number;
  wait: number;
  circle: number;
  /** the circle's side and its reach, game px */
  side: 1 | -1;
  circlePx: number;
}

/** The plan of the `n`th bite of a hunt by threat `id`: the same id and number always give the same plan; every third bite is a feint. */
export function planFor(id: string, n: number, timing: BiteTiming): BitePlan {
  const r = (k: number, lo: number, hi: number) => lo + (seed(id, n * 7 + k) / 0xffff) * (hi - lo);
  const feint = n % 3 === 1;
  return {
    variant: feint ? 'feint' : 'leap',
    tell: Math.round(r(1, timing.tell[0], timing.tell[1])),
    feintCrouch: Math.round(r(2, CROUCH_MIN_MS, 350)),
    wait: Math.round(r(3, 150, 400)),
    circle: Math.round(r(4, 350, 500)),
    side: seed(id, n * 7 + 5) % 2 === 0 ? 1 : -1,
    circlePx: Math.round(r(6, 5, 8)),
  };
}

/** From the start of the feint (or the leap, for a plain one) to the contact, ms: the whole of what the player sees before the bite lands. */
export function biteLead(plan: BitePlan, timing: Pick<BiteTiming, 'strike'>): number {
  const leap = plan.tell + timing.strike;
  return plan.variant === 'feint' ? plan.feintCrouch + plan.wait + plan.circle + leap : leap;
}

/** How late a feint may still start, ms: it is looked for once a frame, so it is always found a little under its full lead. */
export const FEINT_SLACK_MS = 100;

/**
 * What to start now, `left` ms before the kernel's next bite: nothing while it is too early, else the plan; a feint found with too little
 * time left for it (the hunt began, or a menu held the screen) waits for the leap's own lead and is a plain leap.
 */
export function dueNow(plan: BitePlan, left: number, timing: Pick<BiteTiming, 'strike'>): BitePlan | undefined {
  const lead = biteLead(plan, timing);
  if (left > lead) return undefined;
  if (plan.variant !== 'feint' || left >= lead - FEINT_SLACK_MS) return plan;
  const leap = { ...plan, variant: 'leap' as const };
  return left > biteLead(leap, timing) ? undefined : leap;
}

/**
 * Where the clip is, counted in frames, `elapsed` ms after the leap began: the wolf drops into the low crouch and holds it, pushes off as the
 * tell ends, the paws leave the ground and the jaws shut `strike` later, they hold there for `stop` (the hit-stop, feel.ts `hitstopMs`), and the
 * rest of the sheet plays over `recover`. At `frames` or more the clip is over.
 */
export function leapAt(elapsed: number, tell: number, timing: Pick<BiteTiming, 'strike' | 'recover'>, stop: number, frames: number): number {
  const sink = sinkMs(timing);
  if (elapsed < sink) return Math.min(BITE_FRAMES.low, (elapsed / sink) * BITE_FRAMES.crouch);
  // the wolf holds low through the tell and pushes off just before the takeoff
  if (elapsed < tell - sink / 2) return BITE_FRAMES.low;
  if (elapsed < tell) return BITE_FRAMES.crouch;
  const air = elapsed - tell;
  if (air < timing.strike) return BITE_FRAMES.up + (air / timing.strike) * (BITE_FRAMES.contact - BITE_FRAMES.up);
  const after = air - timing.strike;
  if (after < stop) return BITE_FRAMES.contact;
  return BITE_FRAMES.contact + ((after - stop) / timing.recover) * (frames - BITE_FRAMES.contact);
}

/** Whether the paws are off the ground on this frame of the bite sheet. */
export function airborne(frame: number | undefined): boolean {
  return frame !== undefined && frame >= BITE_FRAMES.up && frame < BITE_FRAMES.down;
}

/** How high the body is over the ground at a place in the clip (frames): a half sine over the airborne frames, 0 on the ground. */
export function leapLift(at: number, peak: number = LEAP_PEAK_PX): number {
  if (at <= BITE_FRAMES.up || at >= BITE_FRAMES.down) return 0;
  return peak * Math.sin((Math.PI * (at - BITE_FRAMES.up)) / (BITE_FRAMES.down - BITE_FRAMES.up));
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

/** The times a drawn wolf's bite is counted from (all on the scene's clock, ms); each is there only while its part plays. */
export interface BiteClock {
  /** `warn`: planned ahead of the kernel's bite, so its crouch is a warning (fight-feel.ts `windingUp`) */
  bite?: { start: number; plan: Pick<BitePlan, 'tell'>; warn?: boolean };
  feint?: { start: number };
  snap?: { start: number };
  /** when the last leap or snap began (`LEAP_COVERS_MS`) */
  lastLeap?: number;
  /** the stand where a leap landed (root motion) */
  root?: { freed: number };
}

/**
 * Holds a bite where it is for `dt` ms: the scene's clock runs on behind a menu and the kernel's does not, so every start moves with it,
 * or the jaws shut with no damage and the real bite comes with no wind-up.
 */
export function holdBite(c: BiteClock, dt: number): void {
  if (c.bite) c.bite.start += dt;
  if (c.feint) c.feint.start += dt;
  if (c.snap) c.snap.start += dt;
  if (c.lastLeap !== undefined) c.lastLeap += dt;
  if (c.root) c.root.freed += dt;
}

/**
 * The hunt is over (the player reached safety, or another game was loaded): what has not yet left the ground is dropped, the feint, the
 * crouch and the snap's wind-up; a wolf already in the air or lunging finishes its move.
 */
export function dropUnstarted(c: BiteClock, now: number): void {
  const feint = c.feint !== undefined;
  const crouch = c.bite !== undefined && now - c.bite.start < c.bite.plan.tell;
  const windup = c.snap !== undefined && now - c.snap.start < SNAP.windup;
  if (!feint && !crouch && !windup) return;
  if (feint) delete c.feint;
  if (crouch) delete c.bite;
  if (windup) delete c.snap;
  delete c.lastLeap;
}
