import { describe, expect, it } from 'vitest';
import { runCheck } from '../src/check';
import { CLASSES, buildAngles, renderJson, renderMarkdown, verdictOf } from '../src/angles/valley-angles';

describe('valley angles index', () => {
  const r = runCheck();
  const x = buildAngles(r.assembled);

  it('names every sprite the valley shows', () => {
    expect(x.unclassified).toEqual([]);
    for (const row of x.rows) expect(CLASSES[row.class]).toBeTruthy();
  });

  it('gives a pitch only to flat round sprites', () => {
    for (const row of x.rows) expect(row.pitch !== null).toBe(row.class === 'flat-round' && row.verdict !== 'not measured');
    expect(x.measured.sprites).toBeGreaterThan(0);
  });

  it('judges a reading against the range and its band', () => {
    const range = { lo: 25, hi: 45, provisional: false };
    expect(verdictOf(35, 6, range)).toBe('inside');
    expect(verdictOf(49, 6, range)).toBe('near');
    expect(verdictOf(60, 6, range)).toBe('outside');
  });

  it('renders both files', () => {
    expect(renderMarkdown(x)).toContain('# Valley view angles');
    expect(JSON.parse(renderJson(x)).rows.length).toBe(x.rows.length);
  });
});
