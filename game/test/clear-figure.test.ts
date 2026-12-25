import { describe, expect, it } from 'vitest';
import { dialogSide, labelAside, SIDE_MIN } from '../src/ui/clear-figure';

/** A figure in the middle of a phone held sideways (844 x 390): 24 px wide. */
const figure = { l: 410, t: 160, r: 434, b: 220 };

describe('what stands on a phone on its side clears the figure', () => {
  it('puts the dialogue on the side with more room, no wider than that room', () => {
    expect(dialogSide(figure, 8, 672)).toEqual({ side: 'left', width: 394 });
    expect(dialogSide({ ...figure, l: 160, r: 184 }, 8, 672)).toEqual({ side: 'right', width: 480 });
  });

  it('says nothing when neither side holds a readable box', () => {
    expect(dialogSide(figure, 410 - SIDE_MIN + 20, 434 + SIDE_MIN - 20)).toBeUndefined();
  });

  it('moves a label only when it meets the figure, before it where there is room and else after', () => {
    expect(labelAside({ l: 352, t: 200, r: 492, b: 228 }, figure)).toBe(262);
    expect(labelAside({ l: 30, t: 200, r: 170, b: 228 }, { l: 90, t: 160, r: 114, b: 220 })).toBe(122);
    expect(labelAside({ l: 352, t: 340, r: 492, b: 368 }, figure)).toBeUndefined();
  });
});
