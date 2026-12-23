import { expect, test } from 'vitest';

import { slice } from './zz-parity-lib';

test('slice(snags, 50, 75)', () => {
  const r = slice('snags', 50, 75);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 75, 100)', () => {
  const r = slice('snags', 75, 100);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 100, 125)', () => {
  const r = slice('snags', 100, 125);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 125, 150)', () => {
  const r = slice('snags', 125, 150);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
