/** The lit fog's noise is worked out only where it can show (fog-skip.ts): the shader's own sums, read from its text, give the same density with any noise wherever the condition leaves it out. */
import { describe, expect, it, vi } from 'vitest';
import lightTables from '../src/painted-light.json';
import { whereItShows } from '../src/fog-skip';
import { flatFog } from '../src/hold-rows';
import { FOG_LIT_NOISE, fogLitShader, type LightRow } from '../src/painted';
import { litAt } from '../src/painted-table';

// painted.ts extends Phaser classes at load; none of them runs here
vi.mock('phaser', () => {
  const any: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : any), apply: () => any });
  return new Proxy({ default: any } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? any)), has: () => true });
});

const source = fogLitShader(false);
const main = source.slice(source.indexOf('void main ()'));

/** The shader's lines from the clearing to the density, as a function of the numbers they read: plain scalar sums, so the text runs as it stands once `float` and the texture reads are gone. */
function density(): (v: Record<string, number>) => { a: number; shows: boolean } {
  const line = (start: string): string => {
    const found = main.split('\n').map((l) => l.trim()).filter((l) => l.startsWith(start));
    expect(found, start).toHaveLength(1);
    return found[0]!.replace(/^float /, 'let ').replace(/\/\/.*$/, '');
  };
  const cond = /if \((.+)\) \{/.exec(main)![1]!;
  const body = [
    line('float open = ').replace('length(p - uWalker)', 'far'),
    line('float grad = '),
    `const shows = ${cond};`,
    line('float banks = '),
    line('banks = mix('),
    line('float a = '),
    line('float ax = '),
    line('a = mix('),
    'return { a, shows };',
  ].join('\n').replace(/\b(uDensity|uForm|uBank|uSize|wl|p)\.([a-z])/g, '$1_$2').replace(/\bsqrt\(/g, 'Math.sqrt(').replace(/\bmin\(/g, 'Math.min(');
  const names = ['f', 'far', 'p_y', 'uSize_y', 'uClear', 'uRing', 'uDensity_x', 'uDensity_y', 'uForm_x', 'uForm_y', 'uCap', 'uBank_x', 'uBank_y', 'uEven', 'mask', 'dW', 'wl_g', 'uRidge', 'uThin', 'uBurn', 'uCut'];
  const mix = (x: number, y: number, t: number): number => x * (1 - t) + y * t;
  const smoothstep = (lo: number, hi: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  };
  const run = new Function('mix', 'smoothstep', ...names, body) as (...a: unknown[]) => { a: number; shows: boolean };
  return (v) => run(mix, smoothstep, ...names.map((n) => v[n]));
}

const at = { f: 0, far: 400, p_y: 900, uSize_y: 1792, uClear: 3, uRing: 3, uDensity_x: 0.022, uDensity_y: 0.054, uForm_x: 14, uForm_y: 0.06, uCap: 0.64, uBank_x: 0.21, uBank_y: 0.5, uEven: 0.6, mask: 0, dW: 10, wl_g: 0.3, uRidge: 0.65, uThin: 0.2, uBurn: 0, uCut: 0.22 };
const NOISES = [0, 0.2, 0.36, 0.7, 1];

describe('the lit fog without its noise where it cannot show', () => {
  const a = density();
  it('has the same density with any noise where the condition leaves it out, at every height, ground and burn', () => {
    for (const none of [{ uDensity_x: 0, uDensity_y: 0 }, { far: 0 }, { far: 3 * 64 }]) {
      for (const p_y of [0, 700, 1792]) for (const wl_g of [0, 0.6, 1]) for (const uBurn of [0, 0.4, 1]) for (const mask of [0, 0.5]) {
        const v = { ...at, ...none, p_y, wl_g, uBurn, mask };
        const got = NOISES.map((f) => a({ ...v, f }));
        expect(got.every((g) => !g.shows)).toBe(true);
        expect(new Set(got.map((g) => g.a)).size).toBe(1);
      }
    }
  });
  it('reads the noise in one line only, and the condition is the one round the noise', () => {
    const rest = main.replace(whereItShows(FOG_LIT_NOISE), '').split('\n').map((l) => l.replace(/\/\/.*$/, '').trim());
    expect(rest.filter((l) => /\bf\b/.test(l)).map((l) => l.split(' = ')[0])).toEqual(['float f', 'float banks']);
    expect(main.split(/if \(.+\) \{/)[1]!.trimStart().startsWith(FOG_LIT_NOISE)).toBe(true);
  });
  it('works it out where it does change the density', () => {
    expect(a(at).shows).toBe(true);
    expect(a({ ...at, f: 0 }).a).not.toBe(a({ ...at, f: 1 }).a);
    expect(a({ ...at, far: 3 * 64 + 1 }).shows).toBe(true);
  });
  it('no land has a negative density', () => {
    const lands = Object.values(lightTables.worlds as unknown as Record<string, { rows: LightRow[] }>);
    const all = lands.flatMap((w) => w.rows.flatMap((r) => (r.fog ? [r.fog.bottom, r.fog.top] : [])));
    expect(all.length).toBeGreaterThan(20);
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
  });
  it('the valley has no density from 10:30 to 13:00, and some a game minute before and after', () => {
    const rows = (lightTables.worlds as unknown as Record<string, { rows: LightRow[] }>)['river']!.rows;
    const fog = (minute: number): number => Math.max(litAt(rows, minute).fog!.bottom, litAt(rows, minute).fog!.top);
    for (let m = 630; m <= 780; m++) expect(fog(m)).toBe(0);
    expect(fog(629)).toBeGreaterThan(0);
    expect(fog(781)).toBeGreaterThan(0);
  });
});

describe('the levers', () => {
  it('hold=fullnoise has the same lines without the condition', () => {
    expect(main.split(FOG_LIT_NOISE)).toHaveLength(2);
    expect(source.replace(whereItShows(FOG_LIT_NOISE), FOG_LIT_NOISE)).toBe(fogLitShader(true));
    expect(fogLitShader(true)).not.toContain('if (grad');
  });
  it('hold=fogflat still finds the noise in both', () => {
    for (const full of [false, true]) expect(flatFog(fogLitShader(full), FOG_LIT_NOISE)).not.toContain('* noiseN(');
  });
});
