import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@game/kernel';
import { STREAK_FADE_MS, blowOf, lightest, sheetPoint, streakAlpha, streakRuns } from '../src/fight-feel';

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
