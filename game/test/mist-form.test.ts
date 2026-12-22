import { describe, expect, it } from 'vitest';
import { applyGrade, gradeAt, IDENTITY_GRADE } from '../src/grade-shader';
import { fogColour } from '../src/look';
import { fogSkyOf } from '../src/fogform';
import { fogLeversOf } from '../src/fog-levers';
import { MIST, mistShader, mistTones, throughGrade } from '../src/mist-form';
import { lightRowsOf, litAt } from '../src/painted-table';
import { DEFAULT_WIND } from '../src/wind';

const rows = lightRowsOf({ id: 'valley-v1', hourset: 'river' });
const shownAt = (minute: number) => {
  const g = gradeAt(rows, minute);
  const light = fogColour(litAt(rows, minute));
  const t = mistTones(light, fogSkyOf(light), g);
  return { heart: applyGrade(t.heart, g).map((v) => v * 255), rim: applyGrade(t.rim, g).map((v) => v * 255) };
};

describe('the valley\'s mist (public #1307)', () => {
  it('its two tones show on the screen as the hour\'s own: cream at 10:00, a dim warm grey at 19:30, never cooler than the light', () => {
    const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(Math.abs(v - want[i]!), `${got} against ${want}`).toBeLessThan(3));
    const day = shownAt(600);
    near(day.heart, [237, 232, 227]);
    near(day.rim, [163, 160, 157]);
    const dusk = shownAt(1170);
    near(dusk.heart, [196, 176, 156]);
    near(dusk.rim, [108, 97, 86]);
  });

  it('a row with no grade draws the colour as it is wanted', () => {
    expect(throughGrade([0.2, 0.4, 0.6], IDENTITY_GRADE)).toEqual([0.2, 0.4, 0.6]);
  });

  it('shapes everything before the cut: the hole round her is taken from the field, twelve reads of the noise tile, nothing else read and no block rounding', () => {
    const src = mistShader(DEFAULT_WIND, 256);
    expect(src.indexOf('smoothstep(1.200000, 3.000000, dist)')).toBeGreaterThan(0);
    expect(src.indexOf('- uMist.x')).toBeLessThan(src.indexOf('float skirt'));
    expect(src.match(/= noiseN\(vec3/g)).toHaveLength(3); // four taps each
    for (const gone of ['uMask', 'uWall', 'uPlate', 'floor(p']) expect(src).not.toContain(gone);
    expect(MIST.layers.reduce((s, l) => s + l.share, 0)).toBeCloseTo(1, 6);
  });

  it('is a lever, off by default', () => {
    expect(fogLeversOf(new Set(['noburn'])).mist).toBeUndefined();
    expect(fogLeversOf(new Set(['fogmist=-0.4105:0.74:0.2'])).mist).toEqual({ cut: -0.4105, peak: 0.74, haze: 0.2 });
    expect(fogLeversOf(new Set(['fogmist=9:7:7'])).mist).toEqual({ cut: 3, peak: 1, haze: 1 });
    expect(fogLeversOf(new Set(['fogmist=0.1:0.5'])).mist).toBeUndefined();
  });
});
