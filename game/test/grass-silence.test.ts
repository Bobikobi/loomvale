import { describe, expect, it } from 'vitest';
import { GrassSilence } from '../src/grass-silence';

describe('the silence of the grass\'s worker', () => {
  it('is no answer after twenty free seconds, and says so once', () => {
    const s = new GrassSilence(20);
    s.word(0);
    const said = [...Array(40).keys()].filter((k) => s.tick((k + 1) * 1000));
    expect(said).toEqual([19]);
  });

  it('counts a stretch the main thread was held for as one second', () => {
    const s = new GrassSilence(20);
    s.word(0);
    // the page's first frame, held for 90 s
    expect(s.tick(90_000)).toBe(false);
    for (let k = 1; k < 19; k++) expect(s.tick(90_000 + k * 1000)).toBe(false);
    expect(s.tick(109_000)).toBe(true);
  });

  it('begins again at every word, and tells what the silence was', () => {
    const s = new GrassSilence(3);
    s.word(1000);
    s.tick(2000);
    s.tick(12_000);
    expect(s.word(12_500)).toEqual({ silent: 11_500, held: 9000 });
    expect(s.tick(13_500)).toBe(false);
    expect(s.tick(14_500)).toBe(false);
    expect(s.tick(15_500)).toBe(true);
  });
});
