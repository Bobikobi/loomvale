import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@game/kernel';
import { SNAP, SNAP_LEAD_MS, WARN_AHEAD_MS, biteLead, dropUnstarted, holdBite, planFor, type BiteClock, type BiteTiming } from '../src/bite-plan';
import { STREAK_FADE_MS, blowOf, crouchHeld, lightest, sheetPoint, sinking, streakAlpha, streakRuns, windingUp } from '../src/fight-feel';

const timing: BiteTiming = { tell: [400, 700], strike: 200, recover: 300 };

/** How long a wind-up runs before the contact, counted frame by frame. */
function warned(c: BiteClock, from: number, contact: number): number {
  let ms = 0;
  for (let t = from; t < contact; t += 10) if (windingUp(c, t)) ms += 10;
  return ms;
}

describe('the wolf’s wind-up, when it snarls', () => {
  it('runs 250 ms or more before every planned leap lands, and ends at the takeoff', () => {
    for (let n = 0; n < 30; n++) {
      const plan = planFor('core/bank-wolf', n, timing);
      const c: BiteClock = { bite: { start: 1000, plan, warn: true } };
      expect(warned(c, 1000, 1000 + plan.tell + timing.strike)).toBeGreaterThanOrEqual(250);
      expect(windingUp(c, 1000 + plan.tell)).toBe(false);
    }
  });

  it('runs from a snap’s planning to its contact, 250 ms or more even found well late', () => {
    const c: BiteClock = { snap: { start: 500 } };
    const contact = 500 + SNAP_LEAD_MS;
    // planned a tenth of a second late: before the snap's own start, which waits for its time
    expect(windingUp(c, contact - WARN_AHEAD_MS + 100)).toBe(true);
    expect(warned(c, contact - WARN_AHEAD_MS + 150, contact)).toBeGreaterThanOrEqual(250);
    expect(windingUp(c, contact)).toBe(false);
  });

  it('is none for a feint’s bluff nor for a leap drawn after the kernel has bitten', () => {
    const plan = planFor('core/bank-wolf', 1, timing);
    expect(plan.variant).toBe('feint');
    expect(biteLead(plan, timing)).toBeGreaterThan(plan.tell + timing.strike);
    expect(windingUp({ feint: { start: 0 } }, 10)).toBe(false);
    expect(windingUp({ bite: { start: 0, plan } }, 10)).toBe(false);
  });

  it('waits with a held bite and goes with a dropped one', () => {
    const c: BiteClock = { bite: { start: 0, plan: { tell: 400 }, warn: true } };
    holdBite(c, 5000);
    expect(windingUp(c, 5100)).toBe(true);
    dropUnstarted(c, 5100);
    expect(windingUp(c, 5100)).toBe(false);
  });

  it('of a wolf that draws no crouch is the held pose, on the kernel’s clock', () => {
    expect(crouchHeld(WARN_AHEAD_MS + 1)).toBe(false);
    expect(crouchHeld(WARN_AHEAD_MS)).toBe(true);
    expect(crouchHeld(0)).toBe(false);
    expect(WARN_AHEAD_MS).toBeGreaterThanOrEqual(250);
  });
});

const wolf = { side: 'foe' as const, id: 'core/bank-wolf' };
const figure = { side: 'player' as const, id: 'p1' };
const outcome = (e: string, kind: string, striker = figure, struck: { side: 'player' | 'foe'; id: string } = wolf) =>
  ({ e, kind, number: 3, at: [0, 0], move: 'strike', striker, struck }) as unknown as GameEvent;
const ids = (e: GameEvent) => blowOf(e, true)!.sounds.map((s) => s.id);

describe('one blow', () => {
  it('holds one frame or more, flashes the struck wolf and sounds at once', () => {
    const blow = blowOf(outcome('hit', 'attack'), true)!;
    expect(blow.stopMs).toBeGreaterThanOrEqual(1000 / 60);
    expect(blow.flashMs).toBeGreaterThanOrEqual(1000 / 60);
    expect(blow.foe).toBe('core/bank-wolf');
    expect(ids(outcome('hit', 'attack'))).toEqual(['rustle', 'thud']);
    expect(ids(outcome('hit', 'critical'))).toEqual(['rustle', 'thud', 'crack']);
    expect(blowOf(outcome('hit', 'critical'), true)!.stopMs).toBeGreaterThan(blow.stopMs);
  });

  it('only swings when it does not land', () => {
    for (const e of ['fight_miss', 'fight_dodge']) {
      const blow = blowOf(outcome(e, e.slice(6)), true)!;
      expect(blow).toMatchObject({ stopMs: 0, flashMs: 0 });
      expect(blow.foe).toBeUndefined();
      expect(blow.sounds.map((s) => s.id)).toEqual(['rustle']);
    }
  });

  it('knocks on the guard the figure holds against a bite', () => {
    expect(ids(outcome('fight_guard', 'guard', wolf as never, figure))).toEqual(['strike']);
  });

  it('gives the wolf’s bite its snap and never flashes the figure', () => {
    const e = outcome('hit', 'attack', wolf as never, figure);
    expect(ids(e)).toEqual(['snap']);
    expect(blowOf(e, true)).toMatchObject({ by: 'foe', from: 'core/bank-wolf', flashMs: 0 });
  });

  it('keeps the sound and half the hold without motion, with no flash', () => {
    const still = blowOf(outcome('hit', 'attack'), false)!;
    expect(still.flashMs).toBe(0);
    expect(still.stopMs).toBeGreaterThan(0);
    expect(still.sounds.length).toBe(2);
  });

  it('is no other event: a bite of the valley or a gathered stone', () => {
    expect(blowOf({ e: 'hurt', by: 'predator' } as unknown as GameEvent, true)).toBeUndefined();
  });
});

describe('the swing streak', () => {
  it('stands through the hold and is gone three screen frames later', () => {
    expect(streakAlpha(-1, 50)).toBe(0);
    expect(streakAlpha(49, 50)).toBe(1);
    expect(streakAlpha(50 + STREAK_FADE_MS, 50)).toBe(0);
  });

  it('follows the drawn figure, flipped about its frame’s middle', () => {
    const stood = { x: 100, y: 200, displayOriginX: 64, displayOriginY: 103, scaleX: 0.25, scaleY: 0.25, flipX: false, width: 128 };
    expect(sheetPoint(stood, [24, 63])).toEqual({ x: 90, y: 190 });
    expect(sheetPoint({ ...stood, flipX: true }, [24, 63])).toEqual({ x: 110, y: 190 });
  });

  it('trails the fist with one line over the arm and a shorter one under it, each growing toward the hand', () => {
    for (const way of [1, -1]) {
      const runs = streakRuns([{ x: 0, y: 0 }, { x: 10 * way, y: 0 }], 2, 8);
      const [over, under] = [runs.slice(0, 5), runs.slice(5)];
      expect(over.every((r) => r.y0 === -2 && r.y1 === -2)).toBe(true);
      expect(under.every((r) => r.y0 === 2 && r.y1 === 2)).toBe(true);
      expect(over[0]!.x0).toBeCloseTo(2 * way);
      expect(over.at(-1)).toMatchObject({ k: 1 });
      expect(over.at(-1)!.x1).toBeCloseTo(10 * way);
      expect(Math.abs(under.at(-1)!.x1 - under[0]!.x0)).toBeLessThan(Math.abs(over.at(-1)!.x1 - over[0]!.x0));
    }
  });

  it('takes the lightest of the figure’s colours', () => {
    expect(lightest([0x201008, 0xf4c8a0, 0xb06830])).toBe(0xf4c8a0);
    expect(lightest([])).toBeUndefined();
  });
});

describe('the lowered wolf (the player above or below it)', () => {
  it('sinks through a held wind-up, and a front snap until it lunges', () => {
    expect(sinking({ held: true }, 0, true)).toBe(true);
    expect(sinking({ snap: { start: 1000 } }, 900, true)).toBe(true);
    expect(sinking({ snap: { start: 1000 } }, 1000 + SNAP.windup, true)).toBe(false);
  });

  it('does not sink beside the player, where the side sheet crouches, nor with motion reduced', () => {
    expect(sinking({ held: true, sidePose: true }, 0, true)).toBe(false);
    expect(sinking({ held: true }, 0, false)).toBe(false);
    expect(sinking({}, 0, true)).toBe(false);
  });
});
