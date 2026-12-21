import { describe, expect, it } from 'vitest';
import lightTables from '../src/painted-light.json';
import { fogLeversOf, fogNumbers } from '../src/fog-levers';
import { lightRowsOf, litAt } from '../src/painted-table';

const hold = (s: string): ReadonlySet<string> => new Set(s.split(',').filter(Boolean));

describe('the painted fog levers (public #1307)', () => {
  it('a page with none set reads nothing, and the fog numbers are the hour\'s own', () => {
    expect(fogLeversOf(hold(''))).toEqual({});
    expect(fogLeversOf(hold('noburn,fogland,fullnoise'))).toEqual({});
    const hour = { bottom: 0.01, top: 0.02 };
    expect(fogNumbers({}, hour, () => ({ bottom: 9, top: 9 }))).toBe(hour);
    expect(fogNumbers({}, undefined, () => ({ bottom: 9, top: 9 }))).toBeUndefined();
  });

  it('reads fogrow, fogset and fogclear beside the other levers, each with its value', () => {
    expect(fogLeversOf(hold('noburn,fogrow=1170,fogclear=5'))).toEqual({ row: 1170, clear: 5 });
    expect(fogLeversOf(hold('fogset=0.05:0.08'))).toEqual({ set: { bottom: 0.05, top: 0.08 } });
    expect(fogLeversOf(hold('fogset=.046:1'))).toEqual({ set: { bottom: 0.046, top: 1 } });
  });

  it('clamps what it reads and ignores what is malformed', () => {
    expect(fogLeversOf(hold('fogrow=9999'))).toEqual({ row: 1439 });
    expect(fogLeversOf(hold('fogset=3:7,fogclear=99'))).toEqual({ set: { bottom: 1, top: 1 }, clear: 30 });
    for (const bad of ['fogrow=', 'fogrow=-5', 'fogrow=12.5', 'fogset=0.1', 'fogset=a:b', 'fogset=0.1:', 'fogclear=-1', 'fogclear=x', 'fogrowx=5', 'xfogclear=5']) expect(fogLeversOf(hold(bad)), bad).toEqual({});
  });

  it('the last of a kind wins, and fogset wins over fogrow', () => {
    expect(fogLeversOf(hold('fogclear=2,fogclear=4'))).toEqual({ clear: 4 });
    const at = (m: number) => ({ bottom: m, top: m });
    expect(fogNumbers({ row: 100, set: { bottom: 0.3, top: 0.4 } }, { bottom: 0, top: 0 }, at)).toEqual({ bottom: 0.3, top: 0.4 });
    expect(fogNumbers({ row: 100 }, { bottom: 0, top: 0 }, at)).toEqual({ bottom: 100, top: 100 });
    expect(fogNumbers({ row: 100 }, { bottom: 0, top: 0 }, () => undefined)).toEqual({ bottom: 0, top: 0 });
  });

  it('the valley\'s own rows: noon has no fog, the 19:30 row is its thickest, and fogrow=1170 at 10:00 lays that row\'s numbers', () => {
    const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
    const at = (m: number) => litAt(rows, m).fog;
    expect(at(600)!.bottom + at(600)!.top).toBeLessThan(0.01);
    expect(at(1170)).toEqual({ bottom: 0.034, top: 0.076 });
    const thick = Math.max(...(lightTables.worlds.river.rows as { fog: { top: number } }[]).map((r) => r.fog.top));
    expect(thick).toBe(0.076);
    expect(fogNumbers(fogLeversOf(hold('fogrow=1170')), at(600), at)).toEqual({ bottom: 0.034, top: 0.076 });
  });
});
