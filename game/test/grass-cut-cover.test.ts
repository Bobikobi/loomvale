/**
 * Tall grass hides a walker's leg only as high as the blades drawn before it fill the place (`COVER`), and the line round a leg ends where the leg does (`cutThin`).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cutPosts, cutThin, setDeep } from '../src/grass-trial';
import { COVER, EDGE, SHORT_H, coverRuns, threadEdge, type Seed } from '../src/painted-threads-core';

/** tile 6,13 of the valley, as the game grew it: root, height and shape of every blade about the feet. Five of them stand at the feet, and between two of those the cut had a slot three columns wide */
const GREW: readonly (readonly [number, number, number, number])[] = [[360,841,6,138],[369,841,8,313],[373,841,14,1006],[338,842,5,80],[336,843,4,37],[347,843,6,148],[329,844,6,148],[333,844,6,139],[356,845,13,952],[338,846,7,234],[350,846,13,936],[353,846,14,1008],[382,846,13,935],[324,848,5,87],[362,848,12,821],[374,848,14,990],[377,848,9,438],[341,849,12,840],[344,849,10,562],[356,849,11,674],[371,849,9,423],[376,849,9,425],[331,850,6,148],[335,850,5,88],[339,850,7,233],[348,850,9,422],[361,850,11,674],[367,850,8,322],[327,851,5,88],[381,851,9,424],[332,852,7,224],[336,852,7,233],[382,852,12,822],[328,853,6,139],[341,853,11,709],[375,853,10,547],[379,853,11,674],[321,854,5,87],[347,854,9,424],[359,854,12,804],[366,854,12,821],[368,854,9,436],[322,855,6,138],[331,855,11,677],[358,855,13,952],[324,856,11,690],[334,856,12,821],[338,856,11,694],[347,856,9,424],[340,857,10,568],[368,857,8,324],[365,858,13,951],[371,858,13,952]];
const SPOT = { ax: 352, ay: 844, hw: 7 };
const LOW = SHORT_H[1] * EDGE.short;

beforeEach(() => setDeep('places'));
afterEach(() => setDeep('off'));

const seeds: Seed[] = GREW.map(([x, y, h, shape]) => ({ x, y, h, shape }));
/** the px hidden at each column of the feet, 0 where none is */
const hidden = (body: typeof SPOT): number[] => {
  const e = threadEdge(seeds, body)!;
  return Array.from({ length: 2 * body.hw + 1 }, (_, k) => {
    const v = e.tips[body.ax - body.hw + k - e.x0]!;
    return Number.isFinite(v) ? body.ay - v : 0;
  });
};

describe('a leg in thin tall grass', () => {
  it('has no slot in its cut: over the short grass two columns beside each other lie 2 px apart at the most', () => {
    // a sole can stand between two rows
    for (const ay of [844, 844.2, 844.9]) {
      const h = hidden({ ...SPOT, ay });
      for (let k = 1; k < h.length; k++) if (Math.max(h[k]!, h[k - 1]!) > LOW + 0.01) expect(Math.abs(h[k]! - h[k - 1]!), `row ${ay}, column ${k}`).toBeLessThanOrEqual(COVER.step + 0.01);
    }
  });

  it('is hidden no higher than the blades fill the place: 13 px of the left shin were cut here, by two blades', () => {
    expect(Math.max(...hidden(SPOT).slice(0, 6))).toBeLessThanOrEqual(8);
  });

  it('is worked out once a cut, and never for a creature', () => {
    const was = coverRuns.n;
    threadEdge(seeds, SPOT, 6);
    expect(coverRuns.n).toBe(was);
    threadEdge(seeds, SPOT);
    expect(coverRuns.n).toBe(was + 1);
  });
});

describe('the line round a cut leg', () => {
  const W = 30;
  const H = 40;
  // two legs of 8 px, their drawn line in it, 6 px apart, joined at the hip
  const body = new Uint8Array(W * H);
  for (let y = 0; y < 36; y++) for (let c = 4; c < 26; c++) if (y < 8 || c < 12 || c >= 18) body[y * W + c] = 1;

  it('ends with the legs: no black post hangs between them', () => {
    const rows = Int32Array.from({ length: W }, (_, c) => (c >= 11 && c < 19 ? 34 : 20));
    cutPosts(rows, body, W, H, 1);
    // the leg is seen down to row 19: its line to row 20
    for (let c = 11; c < 13; c++) expect(rows[c], `column ${c}`).toBeLessThanOrEqual(21);
    for (let c = 17; c < 19; c++) expect(rows[c], `column ${c}`).toBeLessThanOrEqual(21);
    // and the legs keep all the cut left them
    for (const c of [6, 8, 20, 24]) expect(rows[c]).toBe(20);
  });

  it('is left as it was on legs no grass hides', () => {
    const rows = new Int32Array(W).fill(H);
    cutThin(rows, body, H, 1);
    expect([...rows]).toEqual(new Array(W).fill(H));
  });

  it('leaves no px of a foot alone under the cut', () => {
    const foot = body.slice();
    for (let y = 33; y < 36; y++) for (let c = 26; c < 29; c++) foot[y * W + c] = 1;
    const rows = Int32Array.from({ length: W }, (_, c) => (c >= 26 ? H : 20));
    cutThin(rows, foot, H, 1);
    for (let c = 26; c < 29; c++) expect(rows[c], `column ${c}`).toBeLessThanOrEqual(33);
  });
});
