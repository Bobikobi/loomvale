import { describe, expect, it } from 'vitest';
import { gold, goldCharge } from '../src/text';
import { eventToasts } from '../src/toasts';

describe('gold on screen (DECISIONS 2026-12-08, no decimals)', () => {
  it('rounds what is held or got down to whole coins', () => {
    expect([0, 999, 1000, 2500, 131_490].map(gold)).toEqual(['0', '0', '1', '2', '131']);
  });

  it('rounds what is charged up to whole coins', () => {
    expect([0, 1000, 15_750, 376_700].map(goldCharge)).toEqual(['0', '1', '16', '377']);
  });
});

describe('a purchase paid from both purses (starter gold first, then gold)', () => {
  // kernel buy(): the bound spend, then the purse's, side by side
  const split = (bound: number, purse: number) => eventToasts({} as never, {} as never, [{ e: 'bound', delta: -bound }, { e: 'gold', delta: -purse }]).map((t) => t.lines[0]);

  it('names the price the stall showed, rounded once', () => {
    expect(goldCharge(15_750)).toBe('16');
    expect(split(5500, 10_250)).toEqual(['-5 starter gold', '-11 gold']);
    expect(split(5500, 10_600)).toEqual(['-5 starter gold', '-12 gold']);
  });

  it('says nothing of a starter part under one coin', () => {
    expect(split(400, 10_250)).toEqual(['-11 gold']);
  });

  it('leaves a purchase from one purse as it was', () => {
    expect(eventToasts({} as never, {} as never, [{ e: 'bound', delta: -15_750 }]).map((t) => t.lines[0])).toEqual(['-16 starter gold']);
    expect(eventToasts({} as never, {} as never, [{ e: 'gold', delta: -15_750 }]).map((t) => t.lines[0])).toEqual(['-16 gold']);
  });
});
