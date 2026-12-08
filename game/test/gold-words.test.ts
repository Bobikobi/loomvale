import { describe, expect, it } from 'vitest';
import { gold, goldCharge } from '../src/text';

describe('gold on screen (DECISIONS 2026-12-08, no decimals)', () => {
  it('rounds what is held or got down to whole coins', () => {
    expect([0, 999, 1000, 2500, 131_490].map(gold)).toEqual(['0', '0', '1', '2', '131']);
  });

  it('rounds what is charged up to whole coins', () => {
    expect([0, 1000, 15_750, 376_700].map(goldCharge)).toEqual(['0', '1', '16', '377']);
  });
});
