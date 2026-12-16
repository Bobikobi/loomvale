import { describe, expect, it } from 'vitest';
import { STICK_DEAD, STICK_FULL, stickFrom } from '../src/input';
import { BUTTON_SCALE } from '../src/settings';
import { ACTION_TAP, ACTION_TAP_FROM_H, FloatingStick, GAP, MIN_TAP, type Placed, STICK_RING, controlsLayout, inZone, stickZone } from '../src/ui/stick';
import { needsLandscapeCard } from '../src/ui/touch';

const zone = stickZone(800, 360, 90);

describe('the phone orientation card', () => {
  it('shows only for an upright touch viewport', () => {
    expect(needsLandscapeCard(390, 844, true)).toBe(true);
    expect(needsLandscapeCard(844, 390, true)).toBe(false);
    expect(needsLandscapeCard(390, 844, false)).toBe(false);
  });
});

describe('the floating stick', () => {
  it('takes the left half below the HUD band', () => {
    expect(zone).toEqual({ left: 0, top: 90, right: 400, bottom: 360 });
    expect(inZone(zone, 10, 300)).toBe(true);
    expect(inZone(zone, 399, 91)).toBe(true);
    expect(inZone(zone, 400, 300)).toBe(false); // the right half is the buttons'
    expect(inZone(zone, 100, 89)).toBe(false); // the band is the HUD's
  });

  it('centers where the thumb lands and reads no walk there', () => {
    const s = new FloatingStick();
    expect(s.down(1, 180, 260, zone)).toBe(true);
    expect(s.center).toEqual({ x: 180, y: 260 });
    expect(s.move(1, 180, 260)).toEqual([0, 0]);
  });

  it('does not rise outside its zone, nor for a second thumb', () => {
    const s = new FloatingStick();
    expect(s.down(1, 600, 260, zone)).toBe(false);
    expect(s.center).toBeNull();
    expect(s.down(1, 100, 200, zone)).toBe(true);
    expect(s.down(2, 120, 220, zone)).toBe(false);
    expect(s.center).toEqual({ x: 100, y: 200 });
    expect(s.move(2, 200, 200)).toBeNull();
  });

  it('keeps the pad\'s dead zone and full-speed radius, scaled to its ring', () => {
    const s = new FloatingStick();
    s.down(1, 200, 250, zone);
    const dead = STICK_RING * STICK_DEAD;
    const full = STICK_RING * STICK_FULL;
    expect(s.move(1, 200 + dead - 0.5, 250)).toEqual([0, 0]);
    const half = s.move(1, 200 + (dead + full) / 2, 250);
    expect(half?.[0]).toBeCloseTo(0.5);
    expect(s.move(1, 200, 250 - full)).toEqual([0, -1]);
    expect(s.move(1, 200 + 3 * full, 250)).toEqual([1, 0]);
    // the same vector the portrait pad gives for the same offset over its width
    expect(s.move(1, 237, 281)).toEqual(stickFrom(37, 31, STICK_RING));
  });

  it('holds the knob inside the full-speed ring', () => {
    const s = new FloatingStick();
    s.down(1, 200, 250, zone);
    expect(s.knob(210, 250)).toEqual({ x: 10, y: 0 });
    const far = s.knob(200 + 300, 250 + 400);
    expect(Math.hypot(far.x, far.y)).toBeCloseTo(STICK_RING * STICK_FULL);
    expect(far.x / far.y).toBeCloseTo(300 / 400);
  });

  it('lets go when its thumb lifts, and only then', () => {
    const s = new FloatingStick();
    s.down(1, 200, 250, zone);
    expect(s.up(2)).toBe(false);
    expect(s.center).not.toBeNull();
    expect(s.up(1)).toBe(true);
    expect(s.center).toBeNull();
    expect(s.move(1, 260, 250)).toBeNull();
    // the next landing raises it afresh where that thumb lands
    expect(s.down(3, 50, 330, zone)).toBe(true);
    expect(s.center).toEqual({ x: 50, y: 330 });
  });
});

/** The gap between two round buttons' edges. */
const gap = (p: Placed, q: Placed) => Math.hypot(p.right - q.right, p.bottom - q.bottom) - (p.d + q.d) / 2;

describe('a floating-stick landscape layout', () => {
  it('cuts a 2400x1080 phone (H 360) to the measured shares', () => {
    const at = controlsLayout(360);
    expect(at.a).toEqual({ right: 68, bottom: 68, d: 68 }); // 0.19 H across, its center 0.19 H from both edges
    expect(at.b.d).toBe(64); // 0.13 H is 47: the action buttons' floor (ACTION_TAP, 2026-12-16)
    expect(at.bag.d).toBe(48); // 0.11 H is 40: the floor (MIN_TAP, 2026-12-16)
    expect(at.ring).toBe(96); // 0.26 H is 94: the floor
    expect(at.knob).toBe(38);
    expect(at.b.bottom).toBe(at.a.bottom); // B straight left of A
    expect(at.sneakDeg).toBeCloseTo(121.7, 1); // the arc turns a little more as the buttons grow to 64 (it was above 125); Jump's right edge is held at the screen, its gaps 11 px against 12.8
  });

  for (const H of [320, 360, 390, 412, 480]) {
    it(`keeps one gap of a fifth of the smaller button between neighbours at H ${H}`, () => {
      const at = controlsLayout(H);
      expect(Math.abs(gap(at.a, at.b) - GAP * at.b.d)).toBeLessThanOrEqual(2);
      expect(Math.abs(gap(at.a, at.sneak) - GAP * at.sneak.d)).toBeLessThanOrEqual(2);
      expect(Math.abs(gap(at.b, at.sneak) - GAP * at.sneak.d)).toBeLessThanOrEqual(2);
      expect(Math.abs(gap(at.bag, at.journal) - GAP * at.bag.d)).toBeLessThanOrEqual(2);
      expect(Math.abs(gap(at.journal, at.menu) - GAP * at.bag.d)).toBeLessThanOrEqual(2);
      // the column stands above Sneak, at the right edge, and stays on the screen
      expect(at.bag.bottom - at.bag.d / 2).toBeGreaterThan(at.sneak.bottom + at.sneak.d / 2);
      expect(at.bag.right - at.bag.d / 2).toBeGreaterThanOrEqual(2);
      expect(at.menu.bottom + at.menu.d / 2).toBeLessThan(H);
      // every hit target keeps its floor
      const tall = H >= ACTION_TAP_FROM_H;
      expect(at.a.d).toBeGreaterThanOrEqual(tall ? ACTION_TAP : 60);
      expect(Math.min(at.b.d, at.sneak.d, at.jump.d)).toBeGreaterThanOrEqual(tall ? ACTION_TAP : 48);
      expect(Math.min(at.bag.d, at.journal.d, at.menu.d)).toBeGreaterThanOrEqual(MIN_TAP);
      expect(at.ring).toBeGreaterThanOrEqual(96);
    });
  }

  for (const H of [320, 360, 390, 412, 480]) {
    it(`puts the jump on the ability arc one gap past Sneak, clear of A, Sneak and the column, at H ${H}`, () => {
      const at = controlsLayout(H);
      expect(Math.abs(gap(at.sneak, at.jump) - GAP * at.jump.d)).toBeLessThanOrEqual(2);
      expect(gap(at.a, at.jump)).toBeGreaterThanOrEqual(GAP * at.jump.d - 2);
      expect(gap(at.bag, at.jump)).toBeGreaterThan(0);
      expect(gap(at.b, at.jump)).toBeGreaterThan(0);
      expect(at.jump.d).toBeGreaterThanOrEqual(H >= ACTION_TAP_FROM_H ? ACTION_TAP : 48);
      // on the screen, and under the HUD's band along the top
      expect(at.jump.right - at.jump.d / 2).toBeGreaterThanOrEqual(2);
      expect(at.jump.bottom + at.jump.d / 2).toBeLessThan(H / 2);
    });
  }

  it('grows with the screen', () => {
    const at = controlsLayout(480);
    expect(at.a.d).toBe(91);
    expect(at.b.d).toBe(64); // 0.13 H is 62, under the action floor
    expect(at.bag.d).toBe(53);
    expect(at.ring).toBe(125);
    expect(STICK_RING).toBe(96);
  });
});

describe("the player's stick side and button size (Settings, Controls)", () => {
  it('names the three scales Settings offers', () => {
    expect(BUTTON_SCALE).toEqual({ small: 0.85, medium: 1, large: 1.2 });
  });

  it('cuts the action buttons and the ring to the three scales at 390 and 360 px high (K3)', () => {
    const cut = (H: number, scale: number) => {
      const at = controlsLayout(H, scale);
      return { a: at.a.d, b: at.b.d, sneak: at.sneak.d, ring: at.ring };
    };
    expect(cut(390, 0.85)).toEqual({ a: 63, b: 54, sneak: 54, ring: 86 });
    expect(cut(390, 1)).toEqual({ a: 74, b: 64, sneak: 64, ring: 101 });
    expect(cut(390, 1.2)).toEqual({ a: 89, b: 77, sneak: 77, ring: 121 });
    expect(cut(360, 0.85)).toEqual({ a: 58, b: 54, sneak: 54, ring: 82 });
    expect(cut(360, 1.2)).toEqual({ a: 82, b: 77, sneak: 77, ring: 115 });
  });

  for (const H of [320, 360, 390, 412, 480]) {
    it(`keeps every touch target at 48 px or more at the smallest scale, H ${H} (K3)`, () => {
      const at = controlsLayout(H, BUTTON_SCALE.small);
      for (const p of [at.a, at.b, at.sneak, at.bag, at.journal, at.menu]) expect(p.d).toBeGreaterThanOrEqual(MIN_TAP);
      expect(at.ring).toBeGreaterThanOrEqual(Math.round(STICK_RING * BUTTON_SCALE.small));
    });

    it(`leaves no two buttons touching and none off the screen at any scale, H ${H} (K3)`, () => {
      for (const scale of Object.values(BUTTON_SCALE)) {
        const at = controlsLayout(H, scale);
        const all = [at.a, at.b, at.sneak, at.bag, at.journal, at.menu];
        for (const [i, p] of all.entries()) {
          for (const q of all.slice(i + 1)) expect(gap(p, q)).toBeGreaterThan(0);
          expect(p.right - p.d / 2).toBeGreaterThanOrEqual(0);
          expect(p.bottom - p.d / 2).toBeGreaterThanOrEqual(0);
          expect(p.bottom + p.d / 2).toBeLessThan(H);
        }
      }
    });

    it(`keeps the Bag, Journal and Menu column where it is at every scale, H ${H}`, () => {
      const medium = controlsLayout(H, 1);
      for (const scale of [BUTTON_SCALE.small, BUTTON_SCALE.large]) {
        const at = controlsLayout(H, scale);
        expect([at.bag, at.journal, at.menu]).toEqual([medium.bag, medium.journal, medium.menu]);
      }
    });
  }

  it('gives the stick the half the player chose, and the two halves meet in the middle (K2)', () => {
    expect(stickZone(844, 390, 90, 'left')).toEqual({ left: 0, top: 90, right: 422, bottom: 390 });
    expect(stickZone(844, 390, 90, 'right')).toEqual({ left: 422, top: 90, right: 844, bottom: 390 });
    expect(stickZone(844, 390, 90)).toEqual(stickZone(844, 390, 90, 'left'));
    expect(inZone(stickZone(844, 390, 90, 'right'), 200, 300)).toBe(false);
    expect(inZone(stickZone(844, 390, 90, 'right'), 640, 300)).toBe(true);
  });
});
