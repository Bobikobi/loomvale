/**
 * The owner approved a floating-stick landscape layout on 30.10. The stick appears when the left thumb lands in
 * its zone. The stick centers on that point. The finger's offset drives the walk with the same dead zone and
 * full-speed share as the portrait pad (`stickFrom`). Lifting the finger releases the stick.
 * Pure: no page, no app, so the math is tested on its own (game/test/touch.test.ts).
 */
import { STICK_FULL, stickFrom } from '../input';

/** The floating stick's ring at its floor, in CSS px; on a screen the ring is `controlsLayout(H).ring`, 0.26 H. */
export const STICK_RING = 96;

/** Where a thumb may land to raise the stick: a box in CSS px. */
export interface Zone {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The stick's zone on a screen `width` by `height`: the half on the stick's side (left by default), below the HUD's
 * band (`bandBottom`, the lowest edge of what the top band shows).
 */
export function stickZone(width: number, height: number, bandBottom: number, side: 'left' | 'right' = 'left'): Zone {
  const top = Math.max(0, bandBottom);
  return side === 'right'
    ? { left: width / 2, top, right: width, bottom: height }
    : { left: 0, top, right: width / 2, bottom: height };
}

export function inZone(zone: Zone, x: number, y: number): boolean {
  return x >= zone.left && x < zone.right && y >= zone.top && y < zone.bottom;
}

export class FloatingStick {
  /** the stick's center while a thumb holds it, else null */
  center: { x: number; y: number } | null = null;
  /** the pointer that raised it */
  pointer: number | null = null;

  constructor(public ring = STICK_RING) {}

  /** A thumb lands: inside the zone it raises the stick there (and reads no walk yet), elsewhere nothing. */
  down(pointer: number, x: number, y: number, zone: Zone): boolean {
    if (this.pointer !== null || !inZone(zone, x, y)) return false;
    this.pointer = pointer;
    this.center = { x, y };
    return true;
  }

  /** The walk's vector for the thumb at `x, y`, or null when this pointer does not hold the stick. */
  move(pointer: number, x: number, y: number): [number, number] | null {
    if (pointer !== this.pointer || !this.center) return null;
    return stickFrom(x - this.center.x, y - this.center.y, this.ring);
  }

  /**
   * Where the knob is drawn for the thumb at `x, y`, from the center: the finger's offset, held inside the
   * full-speed ring, so the knob stops where the walk stops growing.
   */
  knob(x: number, y: number): { x: number; y: number } {
    if (!this.center) return { x: 0, y: 0 };
    const dx = x - this.center.x;
    const dy = y - this.center.y;
    const r = Math.hypot(dx, dy);
    const max = this.ring * STICK_FULL;
    return r <= max ? { x: dx, y: dy } : { x: (dx / r) * max, y: (dy / r) * max };
  }

  /** The thumb lifts: true when it was the one holding the stick, which is then let go. */
  up(pointer: number): boolean {
    if (pointer !== this.pointer) return false;
    this.pointer = null;
    this.center = null;
    return true;
  }
}

/** A button's center, measured from the screen's right and bottom edges, and its diameter, in CSS px. */
export interface Placed {
  right: number;
  bottom: number;
  d: number;
}

export interface ControlsLayout {
  a: Placed;
  b: Placed;
  sneak: Placed;
  /** the jump (DECISIONS 2026-11-22), the next place on the ability arc past Sneak */
  jump: Placed;
  bag: Placed;
  journal: Placed;
  menu: Placed;
  /** the floating stick's ring and its knob */
  ring: number;
  knob: number;
  /** Sneak's angle on the ability arc round A, in degrees (180 is straight left) */
  sneakDeg: number;
  /** how far from the right edge the cluster reaches, for a dialogue to stand clear of it */
  cluster: number;
}

/** The gap between two buttons that stand side by side: a fifth of the smaller one's diameter. */
export const GAP = 0.2;

/** No touch target goes under this across, in CSS px, whatever size the player chooses (48 since 2026-12-16; it was 44). */
export const MIN_TAP = 48;

/** The action buttons (A, B, Sneak, Jump) are 64 CSS px across or more at the default size on a phone 360 px high or taller (DECISIONS 2026-12-16); a shorter one keeps the older floors, there is no room for the column above them. */
export const ACTION_TAP = 64;
export const ACTION_TAP_FROM_H = 360;

/**
 * A floating-stick landscape layout for a screen `H` CSS px tall. Each size is a share of H with a floor for the thumb.
 * - A, the attack: 0.19 H across (64 at the least, 60 under 360 px high), its center 0.19 H from the right and the bottom edge.
 * - B and Sneak, the ability arc: 0.13 H (64 at the least, 48 under 360 px high), on one arc round A at A's radius, their own and a gap;
 *   B straight left, Sneak up-left at the angle that leaves one gap between B's edge and its own. The rest of the
 *   arc stays open for the hunt's buttons.
 * - Jump, on the same arc one gap past Sneak (the next place round A, a little left of straight up).
 * - Bag, Journal and Menu, the column at the right edge: 0.11 H (48 at the least), centers 0.07 H from the edge,
 *   from just above Sneak's top upward, one gap apart.
 * - The stick: a ring of 0.26 H (96 at the least), the knob 0.4 of it.
 * The player's size scale (0.85, 1 or 1.2) applies to A, B, Sneak and the stick ring. The navigation column keeps
 * its existing size and place: at its 48 px floor, growing it would collide with the HUD on a 360 px-high phone.
 */
export function controlsLayout(H: number, scale = 1): ControlsLayout {
  const arc = actionArc(H, scale);
  const { aD, aC, sD, sneakDeg, sneak } = arc;
  // The navigation column stays at today's place while the action cluster changes size.
  const medium = scale === 1 ? arc : actionArc(H, 1);
  const cD = Math.max(MIN_TAP, Math.round(0.11 * H));
  const cR = Math.max(Math.round(0.07 * H), cD / 2 + 2);
  const step = cD + GAP * cD;
  const bagBottom = medium.sneak.bottom + medium.sD / 2 + GAP * cD + cD / 2;
  const ring = Math.round(Math.max(96, Math.round(0.26 * H)) * scale);
  const round = (p: Placed): Placed => ({ right: Math.round(p.right), bottom: Math.round(p.bottom), d: p.d });
  return {
    a: { right: aC, bottom: aC, d: aD },
    b: round({ right: aC + arc.arc, bottom: aC, d: sD }),
    sneak: round(sneak),
    jump: round(arc.jump),
    bag: round({ right: cR, bottom: bagBottom, d: cD }),
    journal: round({ right: cR, bottom: bagBottom + step, d: cD }),
    menu: round({ right: cR, bottom: bagBottom + 2 * step, d: cD }),
    ring,
    knob: Math.round(0.4 * ring),
    sneakDeg: Math.round(sneakDeg * 10) / 10,
    cluster: Math.ceil(aC + arc.arc + sD / 2 + 12),
  };
}

/** A, and B and Sneak on their arc around it, at one of the Settings scales. */
function actionArc(H: number, scale: number) {
  const size = (share: number, floor: number) => Math.max(MIN_TAP, Math.round(Math.max(floor, Math.round(share * H)) * scale));
  const tall = H >= ACTION_TAP_FROM_H;
  const aD = size(0.19, tall ? ACTION_TAP : 60);
  const aC = Math.round(0.19 * H * scale);
  const sD = size(0.13, tall ? ACTION_TAP : 48);
  const arc = aD / 2 + sD / 2 + GAP * sD;
  // The chord between B's and Sneak's centers is one diameter and one gap.
  const sneakDeg = 180 - (2 * Math.asin(((1 + GAP) * sD) / (2 * arc)) * 180) / Math.PI;
  const rad = (sneakDeg * Math.PI) / 180;
  const sneak = { right: aC - arc * Math.cos(rad), bottom: aC + arc * Math.sin(rad), d: sD };
  // the next place on the arc: the same angle again past Sneak, so the three buttons keep one gap between neighbours
  const jumpRad = ((2 * sneakDeg - 180) * Math.PI) / 180;
  // at the 64 px floor on a 360 px phone the arc's next place would touch the screen's edge: it keeps 2 px, a shift the gap's own tolerance absorbs
  const jump = { right: Math.max(aC - arc * Math.cos(jumpRad), sD / 2 + 2), bottom: aC + arc * Math.sin(jumpRad), d: sD };
  return { aD, aC, sD, arc, sneakDeg, sneak, jump };
}
