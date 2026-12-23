import { expect, test } from 'vitest';

import { slice } from './zz-parity-lib';

test('slice(snags, 0, 25)', () => {
  const r = slice('snags', 0, 25);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 25, 50)', () => {
  const r = slice('snags', 25, 50);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 0, 25, 60, stick, 1)', () => {
  const r = slice('snags', 0, 25, 60, 'stick', 1);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 0, 25, 60, stick, 0.5)', () => {
  const r = slice('snags', 0, 25, 60, 'stick', 0.5);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 0, 25, 30)', () => {
  const r = slice('snags', 0, 25, 30);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
test('slice(snags, 0, 12, 120)', () => {
  const r = slice('snags', 0, 12, 120);
  expect({ line: r.line, diffs: r.diffs }).toEqual({ line: r.line, diffs: [] });
}, 900_000);
