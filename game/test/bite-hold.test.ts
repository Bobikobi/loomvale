/** The bite as a hold (bite-hold.ts): its moments, its sounds and the rule for when it plays. */
import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { HOLD_END_MS, HOLD_FROM_MS, HOLD_SOUNDS, HOLD_STEPS, type HoldAsk, holdGoesOn, holdPartAt, holdStepAt, mayHold } from '../src/bite-hold';
import { biteLead, LEAP_COVERS_MS, planFor } from '../src/bite-plan';

const FRAME = 1000 / 60;
const kit = JSON.parse(readFileSync(new URL('../../content/kit/core/kit.json', import.meta.url), 'utf8')) as { kit: { sprites: Record<string, { creature_clip?: { phase_ms: { tell: [number, number]; strike: number; recover: number } } }> } };

describe('the moments of the hold', () => {
  test('the steps follow one another and the parts come in their order, each in one piece', () => {
    for (let i = 1; i < HOLD_STEPS.length; i++) expect(HOLD_STEPS[i]!.at).toBeGreaterThan(HOLD_STEPS[i - 1]!.at);
    expect(HOLD_STEPS.map((s) => s.part).filter((p, i, all) => p !== all[i - 1])).toEqual(['start', 'leap', 'pull', 'hold', 'loose', 'down', 'back']);
  });

  test('a step begins on the contact itself, the tick of the hurt', () => {
    expect(HOLD_STEPS[holdStepAt(0)!]).toEqual({ part: 'pull', at: 0 });
    expect(HOLD_STEPS[holdStepAt(-0.1)!]!.part).toBe('leap');
  });

  test('at 60 frames a second every step is seen, and none is gone back to', () => {
    // wherever the frames fall against the contact
    for (let off = 0; off < FRAME; off += 1) {
      const seen: number[] = [];
      for (let t = HOLD_FROM_MS + off; t < HOLD_END_MS; t += FRAME) seen.push(holdStepAt(t)!);
      expect([...new Set(seen)]).toEqual(HOLD_STEPS.map((_, i) => i));
      expect(seen).toEqual([...seen].sort((a, b) => a - b));
    }
  });

  test('before it and after it there is no step', () => {
    expect(holdStepAt(HOLD_FROM_MS - 0.1)).toBeUndefined();
    expect(holdStepAt(HOLD_FROM_MS)).toBe(0);
    expect(holdStepAt(HOLD_END_MS - 0.1)).toBe(HOLD_STEPS.length - 1);
    expect(holdStepAt(HOLD_END_MS)).toBeUndefined();
  });

  test('the deepest pose rests the longest', () => {
    const long = HOLD_STEPS.map((s, i) => (HOLD_STEPS[i + 1]?.at ?? HOLD_END_MS) - s.at);
    expect(HOLD_STEPS[long.indexOf(Math.max(...long))]!.part).toBe('hold');
  });

  test('it is over while the leap still answers for this bite, so no second one is drawn for it', () => {
    // the cover is counted from the leap's start, the hold from the contact: the longest tell of the wolf's own sheet lies between
    const { phase_ms } = kit.kit.sprites['creatures/wolf_bite_left']!.creature_clip!;
    const lead = biteLead({ ...planFor('x', 0, phase_ms), variant: 'leap', tell: phase_ms.tell[1]! }, phase_ms);
    expect(lead).toBeGreaterThan(500);
    expect(lead + HOLD_END_MS).toBeLessThan(LEAP_COVERS_MS);
  });

  test('the jaws are heard at the contact and the paws as they land', () => {
    expect(HOLD_SOUNDS).toEqual({ snap: 0, thud: holdPartAt('down') });
    expect(HOLD_STEPS[holdStepAt(HOLD_SOUNDS.thud)!]!.part).toBe('down');
  });
});

describe('when it plays', () => {
  const stands: HoldAsk = { walking: false, beside: true, busy: false, still: false, den: false, drawn: true };
  test('on a player who stands beside the wolf', () => expect(mayHold(stands)).toBe(true));
  test.each([['walks on', { walking: true }], ['has the wolf above or below', { beside: false }], ['does something', { busy: true }], ['asked for less motion', { still: true }], ['is bitten by a wolf that keeps its den', { den: true }], ['wears what the pair is not drawn in', { drawn: false }]] as const)('not on a player who %s', (_, change) =>
    expect(mayHold({ ...stands, ...change })).toBe(false),
  );

  test('whatever the player does ends it at once, before the contact and after it', () => {
    for (const t of [-100, 0, 250, 500]) expect(holdGoesOn(t, true, true)).toBe(false);
  });

  test('a bite that did not come ends it, and one whose answer is on its way does not, however slow the frame', () => {
    expect(holdGoesOn(-50, false, undefined)).toBe(true);
    // 20 frames a second: the first frame after the contact draws before its report is made
    expect(holdGoesOn(40, false, undefined)).toBe(true);
    expect(holdGoesOn(40, false, false)).toBe(false);
    expect(holdGoesOn(90, false, true)).toBe(true);
    expect(holdGoesOn(HOLD_END_MS, false, true)).toBe(false);
  });

  test('a report made before the contact says nothing about this bite', () => expect(holdGoesOn(-10, false, false)).toBe(true));
});
