import { describe, expect, it } from 'vitest';
import lightTables from '../src/painted-light.json';
import { fogLeversOf, fogNumbers, rgbOfHex, veilAtHour, VEIL_HEART, VEIL_RIM } from '../src/fog-levers';
import { fogColour } from '../src/look';
import { fogSkyOf } from '../src/fogform';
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

  it('fogring sets the ring in tiles (0.05 to 30, never a zero-width smoothstep) and nothing else', () => {
    expect(fogLeversOf(hold('fogclear=1,fogring=3'))).toEqual({ clear: 1, ring: 3 });
    expect(fogLeversOf(hold('fogring=0'))).toEqual({ ring: 0.05 });
    expect(fogLeversOf(hold('fogring=99'))).toEqual({ ring: 30 });
    for (const bad of ['fogring=', 'fogring=-1', 'fogring=x', 'xfogring=3']) expect(fogLeversOf(hold(bad)), bad).toEqual({});
  });

  it('fogmix=veil is the owner\'s pair of 20.10, fogmix=veil:<hex> one colour, anything else is ignored', () => {
    expect(VEIL_HEART).toBe('#f5f4ef');
    expect(VEIL_RIM).toBe('#c6cad6');
    expect(rgbOfHex('#ff8000')).toEqual([1, 128 / 255, 0]);
    expect(fogLeversOf(hold('fogmix=veil')).veil).toEqual({ heart: rgbOfHex('f5f4ef'), rim: rgbOfHex('c6cad6') });
    expect(fogLeversOf(hold('fogmix=veil:808080')).veil).toEqual({ heart: rgbOfHex('808080'), rim: rgbOfHex('808080') });
    for (const bad of ['fogmix=', 'fogmix=add', 'fogmix=veil:', 'fogmix=veil:zzzzzz', 'fogmix=veil:fff', 'fogmixveil']) expect(fogLeversOf(hold(bad)), bad).toEqual({});
  });

  it('fogrise reads 0 to 1 and clamps', () => {
    expect(fogLeversOf(hold('fogrise=0'))).toEqual({ rise: 0 });
    expect(fogLeversOf(hold('fogrise=.4'))).toEqual({ rise: 0.4 });
    expect(fogLeversOf(hold('fogrise=7'))).toEqual({ rise: 1 });
    for (const bad of ['fogrise=', 'fogrise=-1', 'fogrise=x']) expect(fogLeversOf(hold(bad)), bad).toEqual({});
  });

  it('the veil follows the hour: the owner\'s pair at noon, darker and the hour\'s colour at dusk, never above the pair, and below the sky the fog lifts toward at dusk', () => {
    const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
    const sky = (m: number) => fogSkyOf(fogColour(litAt(rows, m)));
    const pair = fogLeversOf(hold('fogmix=veil')).veil!;
    const luma = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    const noon = veilAtHour(pair, sky(780), sky(780));
    expect(noon.heart).toEqual(pair.heart);
    expect(noon.rim).toEqual(pair.rim);
    const morning = veilAtHour(pair, sky(600), sky(780));
    expect(luma(morning.heart)).toBeGreaterThan(0.85 * luma(pair.heart));
    const dusk = veilAtHour(pair, sky(1170), sky(780));
    expect(luma(dusk.heart)).toBeLessThan(0.5 * luma(pair.heart));
    expect(luma(dusk.heart)).toBeLessThan(luma(sky(1170)));
    for (const m of [0, 390, 780, 1170, 1230]) for (let i = 0; i < 3; i++) expect(veilAtHour(pair, sky(m), sky(780)).heart[i]!).toBeLessThanOrEqual(pair.heart[i]!);
  });

  it('fogmix=hour and hourraw take the hour\'s own colour (a flag, the pair is ignored), fogcap, fogbank and fogridge read 0 to 1', () => {
    expect(fogLeversOf(hold('fogmix=hour')).veil?.hour).toBe('sky');
    expect(fogLeversOf(hold('fogmix=hourraw')).veil?.hour).toBe('raw');
    expect(fogLeversOf(hold('fogmix=veil')).veil?.hour).toBeUndefined();
    expect(fogLeversOf(hold('fogcap=1,fogridge=.5,fogbank=0.3:0.42'))).toEqual({ cap: 1, ridge: 0.5, bank: [0.3, 0.42] });
    expect(fogLeversOf(hold('fogcap=9,fogridge=9,fogbank=0.5:0.2')).cap).toBe(1);
    expect(fogLeversOf(hold('fogbank=0.5:0.2')).bank).toEqual([0.5, 0.51]);
    for (const bad of ['fogcap=', 'fogcap=-1', 'fogridge=x', 'fogbank=0.3', 'fogbank=0.3:', 'fogmix=hours', 'fogmix=hour:fff']) expect(fogLeversOf(hold(bad)), bad).toEqual({});
  });
});
