import { WORN_EFFECTS } from '@game/schema';
import { describe, expect, it } from 'vitest';
import { WORN_WORDS } from '../src/text';

describe('the words of a worn item', () => {
  it('has a word for every effect an item can carry', () => {
    expect(Object.keys(WORN_WORDS).sort()).toEqual([...WORN_EFFECTS].sort());
    for (const effect of WORN_EFFECTS) {
      // a word for a player, never the key: no underscore, no "pct", and its first letter large
      expect(WORN_WORDS[effect], effect).toMatch(/^[A-Z][a-z]+( [a-z]+)*$/);
      expect(WORN_WORDS[effect], effect).not.toMatch(/\bpct\b/);
    }
  });
});
