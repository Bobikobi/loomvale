import { describe, expect, it } from 'vitest';
import type { HubUsage } from '@game/schema/hub';
import { frameRows } from '../src/data/frame-times';

const usage = (frames?: HubUsage['frames']): HubUsage => ({ since: '2026-11-24T00:00:00.000Z', until: '2026-12-22T00:00:00.000Z', extensions: {}, stops: [], ...(frames ? { frames } : {}) });

describe('the two rows on frame times', () => {
  it('are left out when the counters were not read, or the document is older than the rows', () => {
    expect(frameRows({ usage: null })).toBeUndefined();
    expect(frameRows({ usage: usage() })).toBeUndefined();
  });

  it('tell the late frames by week and by chip in plain words', () => {
    const shown = frameRows({ usage: usage({ late_ms: 18.5, weeks: [{ week: '2026-W51', sessions: 20, late_pct: 4 }], classes: [{ gpu: 'integrated', sessions: 10, late_pct: 6 }] }) });
    expect(shown).toEqual({
      lateMs: 18.5,
      rows: [
        { name: 'By week', cells: [{ label: 'week 51', late: '4%', sessions: '20+ sessions' }] },
        { name: 'By graphics chip', cells: [{ label: 'built-in', late: '6%', sessions: '10+ sessions' }] },
      ],
    });
  });
});
