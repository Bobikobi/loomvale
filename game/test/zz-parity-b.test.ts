import { expect, test } from 'vitest';

import { slice } from './zz-parity-lib';

test('slice(game, 0, 12)', () => {
  const r = slice('game', 0, 12);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(game, 12, 25)', () => {
  const r = slice('game', 12, 25);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(game, 25, 37)', () => {
  const r = slice('game', 25, 37);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(game, 37, 50)', () => {
  const r = slice('game', 37, 50);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
