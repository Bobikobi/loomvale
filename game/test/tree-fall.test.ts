import { describe, expect, test } from 'vitest';
import { fallWay, lying, lyingPicture, wayParts } from '../src/tree-fall';

describe('the way a felled tree goes', () => {
  test('the four ways of today fall as they did: flat to the side, shortened up and down, a step nearer only toward the viewer', () => {
    expect(lying(fallWay('right'))).toEqual({ turn: 1, tall: 1, near: 0 });
    expect(lying(fallWay('left'))).toEqual({ turn: -1, tall: 1, near: 0 });
    expect(lying(fallWay('down'))).toEqual({ turn: 0, tall: expect.closeTo(0.18, 9), near: 1 });
    expect(lying(fallWay('up'))).toEqual({ turn: 0, tall: expect.closeTo(0.18, 9), near: 0 });
  });
  test('any way between them lies between them', () => {
    const l = lying(30);
    expect(l.turn).toBeCloseTo(Math.cos(Math.PI / 6));
    expect(l.tall).toBeCloseTo(1 - 0.82 * 0.5);
    expect(l.near).toBeCloseTo(0.5);
    expect(wayParts(210).across).toBeCloseTo(-wayParts(30).across);
  });
  test('the lying picture is laid to the side it falls to, and not where the tree goes up or down the screen', () => {
    expect(lyingPicture(0)).toEqual({ flip: false });
    expect(lyingPicture(200)).toEqual({ flip: true });
    expect(lyingPicture(90)).toBeUndefined();
    expect(lyingPicture(270)).toBeUndefined();
  });
});
