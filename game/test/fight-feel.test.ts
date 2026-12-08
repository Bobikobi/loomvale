import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@game/kernel';
import { SNAP_LEAD_MS, biteLead, dropUnstarted, holdBite, planFor, type BiteClock, type BiteTiming } from '../src/bite-plan';
import { WINDUP_MARK, MARK_AHEAD_MS, STREAK_FADE_MS, blowOf, lightest, windupPixels, sheetPoint, streakAlpha, streakRuns, windupShown, windupStill } from '../src/fight-feel';

const timing: BiteTiming = { tell: [400, 700], strike: 200, recover: 300 };

/** How long the mark stands before the contact, counted frame by frame. */
function warned(c: BiteClock, from: number, contact: number): number {
  let ms = 0;
  for (let t = from; t < contact; t += 10) if (windupShown(c, t)) ms += 10;
  return ms;
}

describe('the wind-up mark', () => {
  it('stands 250 ms or more before every planned leap lands, and goes at the takeoff', () => {
    for (let n = 0; n < 30; n++) {
      const plan = planFor('core/bank-wolf', n, timing);
      const c: BiteClock = { bite: { start: 1000, plan, warn: true } };
      expect(warned(c, 1000, 1000 + plan.tell + timing.strike)).toBeGreaterThanOrEqual(250);
      expect(windupShown(c, 1000 + plan.tell)).toBe(false);
    }
  });

  it('stands from a snap’s planning to its contact, 250 ms or more even found well late', () => {
    const c: BiteClock = { snap: { start: 500 } };
    const contact = 500 + SNAP_LEAD_MS;
    // planned a tenth of a second late: before the snap's own start, which waits for its time
    expect(windupShown(c, contact - MARK_AHEAD_MS + 100)).toBe(true);
    expect(warned(c, contact - MARK_AHEAD_MS + 150, contact)).toBeGreaterThanOrEqual(250);
    expect(windupShown(c, contact)).toBe(false);
  });

  it('shows nothing for a feint’s bluff nor for a leap drawn after the kernel has bitten', () => {
    const plan = planFor('core/bank-wolf', 1, timing);
    expect(plan.variant).toBe('feint');
    expect(biteLead(plan, timing)).toBeGreaterThan(plan.tell + timing.strike);
    expect(windupShown({ feint: { start: 0 } }, 10)).toBe(false);
    expect(windupShown({ bite: { start: 0, plan } }, 10)).toBe(false);
  });

  it('waits with a held bite and goes with a dropped one', () => {
    const c: BiteClock = { bite: { start: 0, plan: { tell: 400 }, warn: true } };
    holdBite(c, 5000);
    expect(windupShown(c, 5100)).toBe(true);
    dropUnstarted(c, 5100);
    expect(windupShown(c, 5100)).toBe(false);
  });

  it('stands on the kernel’s clock when motion is reduced', () => {
    expect(windupStill(MARK_AHEAD_MS + 1)).toBe(false);
    expect(windupStill(MARK_AHEAD_MS)).toBe(true);
    expect(windupStill(0)).toBe(false);
    expect(MARK_AHEAD_MS).toBeGreaterThanOrEqual(250);
  });

  it('is a red shape wholly inside its picture, with a dark edge round it', () => {
    const pixels = windupPixels();
    expect(pixels.every((p) => p.x >= 0 && p.x < WINDUP_MARK.w && p.y >= 0 && p.y < WINDUP_MARK.h)).toBe(true);
    const at = new Map(pixels.map((p) => [`${p.x},${p.y}`, p.fill]));
    for (const p of pixels.filter((q) => q.fill)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(at.has(`${p.x + dx!},${p.y + dy!}`)).toBe(true);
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
