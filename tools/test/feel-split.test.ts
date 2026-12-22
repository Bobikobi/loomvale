import { describe, expect, it } from 'vitest';
import type { FeelLog } from '../src/clip-gate-feel';
import { AUTO, clockFault, clockSeries, jobsOf, layersOf, LEVERS, mcycles, med, parseArgs, pct, SPLIT, staleRun, sumOf, tableOf, type Sum } from '../src/feel-split';

const sum = (scene: string, variant: string, run: number, gpu: number, mhz: number, main = 10, draws = 900): Sum => ({
  scene, variant, run, note: '', load: 1, frames: 1000, main_p50: main, main_p90: main + 3, gpu_n: 1000, gpu_p50: gpu, gpu_p90: gpu + 3, gpu_mhz_p50: mhz, gpu_mhz_min: mhz, gpu_mhz_max: mhz,
  draws_p50: draws, int_p50: 16.7, int_p90: 17, effective: undefined,
});

describe('feel:split plans', () => {
  it('the split goes round by round: run 1 of every variant before run 2', () => {
    const jobs = jobsOf('split', 2);
    const firstOfRun2 = jobs.findIndex((j) => j.run === 2);
    expect(jobs.slice(0, firstOfRun2).every((j) => j.run === 1)).toBe(true);
    expect(jobs.slice(firstOfRun2).every((j) => j.run === 2)).toBe(true);
    expect(firstOfRun2).toBe(Object.values(SPLIT).reduce((a, v) => a + v.length, 0));
  });
  it('every scene of the split has a base, a half canvas and only levers that remove a layer', () => {
    const known = new Set(LEVERS.map((l) => `hold=${l.id}`));
    for (const vs of Object.values(SPLIT)) {
      expect(vs.map((v) => v.id)).toContain('base');
      expect(vs.find((v) => v.id === 'half-canvas')?.scale).toBe(0.5);
      for (const v of vs.filter((x) => x.id.startsWith('hold='))) expect(known.has(v.id)).toBe(true);
    }
    expect(LEVERS.map((l) => l.id)).not.toContain('nothreads');
    expect(LEVERS.map((l) => l.id)).not.toContain('wind');
  });
  it('the kept plan reads the ground and water ceilings beside nowater at the camp and the meadow, a base in every round', () => {
    const jobs = jobsOf('kept', 3);
    expect(jobs).toHaveLength(24);
    expect(jobs.filter((j) => j.run === 1).map((j) => `${j.scene}/${j.variant.id}`)).toEqual(['camp-night', 'meadow-wind'].flatMap((s) => ['base', 'hold=groundflat', 'hold=waterstale', 'hold=nowater'].map((v) => `${s}/${v}`)));
    const known = new Set(LEVERS.map((l) => `hold=${l.id}`));
    expect(jobs.every((j) => j.variant.id === 'base' || known.has(j.variant.id))).toBe(true);
    expect(parseArgs(['--plan', 'kept'])).toMatchObject({ plan: 'kept' });
  });
  it('layers part 1 takes the deciding levers off alone at the camp, the meadow and the town, a base in every round', () => {
    const one = ['base', 'hold=nowalls', 'hold=nofootrow', 'hold=nopools', 'hold=noground'];
    const jobs = jobsOf('layers1', 1);
    expect(jobs.map((j) => `${j.scene}/${j.variant.id}`)).toEqual(['camp-night', 'meadow-wind', 'town-noon'].flatMap((s) => one.map((v) => `${s}/${v}`)));
    expect(jobsOf('layers1', 3)).toHaveLength(45);
    expect(jobs.find((j) => j.variant.id === 'hold=nopools')?.variant.query).toBe('&hold=nopools');
  });
  it('layers part 2 carries fogflat first, then the pool passes, the water and the fog, at the camp and in town', () => {
    const jobs = jobsOf('layers2', 1);
    expect(jobs.map((j) => `${j.scene}/${j.variant.id}`)).toEqual(['camp-night', 'town-noon'].flatMap((s) => ['base', 'hold=fogflat', 'hold=nopoolpasses', 'hold=nowater', 'hold=nofog'].map((v) => `${s}/${v}`)));
    expect(jobsOf('layers2', 3)).toHaveLength(30);
    expect(jobsOf('checks', 1).map((j) => j.variant.id)).toEqual(['base', 'hold=noframe', 'hold=nohourshade']);
  });
  it('--scenes and --variants narrow a plan; a variant limited to scenes keeps to them', () => {
    expect(jobsOf('split', 3, ['camp-night'], ['base']).map((j) => `${j.scene}/${j.variant.id}/${j.run}`)).toEqual(['camp-night/base/1', 'camp-night/base/2', 'camp-night/base/3']);
    const vsync = jobsOf('auto', 1, [], ['high-vsync']).map((j) => j.scene);
    expect(vsync.sort()).toEqual(['camp-night', 'town-noon']);
  });
  it('the auto plan has the cell a player gets and the rig cell, and only the rig cell is without vsync', () => {
    expect(AUTO.filter((v) => v.uncapped).map((v) => v.id)).toEqual(['high-uncapped']);
    expect(AUTO.find((v) => v.id === 'medium-cap60')?.settings).toMatchObject({ quality: 'medium', frameCap: 60 });
  });
  it('a held clock voids a run whose samples leave it by more than 2%', () => {
    expect(clockFault({ gpu_mhz_min: 1000, gpu_mhz_max: 1000 }, 0)).toBeUndefined();
    expect(clockFault({ gpu_mhz_min: 985, gpu_mhz_max: 1015 }, 1000)).toBeUndefined();
    expect(clockFault({ gpu_mhz_min: 975, gpu_mhz_max: 1000 }, 1000)).toContain('left 1000 MHz');
    expect(clockFault({ gpu_mhz_min: 1000, gpu_mhz_max: 1050 }, 1000)).toContain('left 1000 MHz');
    expect(clockFault({ gpu_mhz_min: NaN, gpu_mhz_max: NaN }, 1000)).toContain('no GPU clock');
  });
  it('parseArgs refuses unknown words and a bad run count', () => {
    expect(typeof parseArgs(['--nope'])).toBe('string');
    expect(typeof parseArgs(['--plan', 'x'])).toBe('string');
    expect(parseArgs(['--plan', 'layers1'])).toMatchObject({ plan: 'layers1' });
    expect(typeof parseArgs(['--plan', 'layers'])).toBe('string');
    expect(typeof parseArgs(['--runs', '0'])).toBe('string');
    expect(typeof parseArgs(['--clock', 'x'])).toBe('string');
    expect(parseArgs(['--clock', '1000'])).toMatchObject({ clock: 1000 });
    expect(parseArgs(['--plan', 'auto', '--runs', '2', '--scenes', 'a,b'])).toMatchObject({ plan: 'auto', runs: 2, scenes: ['a', 'b'] });
  });
});

describe('feel:split figures', () => {
  it('pct and med read sorted values', () => {
    expect(pct([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(med([4, 1, 3, 2])).toBe(2.5);
    expect(Number.isNaN(med([]))).toBe(true);
  });
  it('sumOf reads the main-thread step, the GPU timer, the draws, the intervals and the clock from a log', () => {
    const frames = Array.from({ length: 101 }, (_, i) => ({ t_ms: i * 16 })) as unknown as FeelLog['frames'];
    const log = { frames, load_avg: 1.2, draw_calls: Array(101).fill(800), b6_ms: { total: [0, ...Array(100).fill(12)], gpu: Array(100).fill(15) }, meta: { effective: { effective: 'high' } } } as unknown as FeelLog;
    const s = sumOf({ scene: 'camp-night', variant: { id: 'base', note: '' }, run: 1 }, log, [1400, 1400, 1000]);
    expect(s).toMatchObject({ main_p50: 12, gpu_p50: 15, draws_p50: 800, int_p50: 16, gpu_mhz_p50: 1400, load: 1.2, frames: 100, effective: { effective: 'high' } });
    expect(mcycles(s)).toBeCloseTo(21, 5);
  });
  it('the clock series keeps the leg\'s samples, timed from its start, and leaves a 0 out', () => {
    const at = (t: number, mhz: number) => ({ t, mhz });
    const s = clockSeries([at(8_000, 500), at(9_500, 700), at(10_250, 1400), at(10_500, 0), at(30_900, 900), at(31_500, 300)], 10_000, 20_000);
    expect(s).toEqual({ leg_start_epoch_ms: 10_000, samples: [{ t_ms: -500, mhz: 700 }, { t_ms: 250, mhz: 1400 }, { t_ms: 20_900, mhz: 900 }] });
  });
  it('a run in the folder stands in only for the same build and the same GPU timer', () => {
    expect(staleRun(undefined, '/d', 'step')).toBeUndefined();
    expect(staleRun({ dist: '/d' }, '/d', 'step')).toBeUndefined();
    expect(staleRun({ dist: '/e' }, '/d', 'step')).toContain('/e');
    expect(staleRun({ dist: '/d' }, '/d', 'render')).toContain('around the step');
    expect(staleRun({ dist: '/d', gpu_timer: 'render' }, '/d', 'render')).toBeUndefined();
    expect(staleRun({ dist: '/d', gpu_timer: 'render' }, '/d', 'step')).toContain('around the render');
  });
  it('layersOf ranks levers by cycles, flags a saving inside the base spread, and leaves the rest as not covered', () => {
    const rows: Sum[] = [];
    for (let r = 1; r <= 3; r++) {
      rows.push(sum('camp-night', 'base', r, 20 + (r - 2) * 0.2, 1000)); // 20 Mcycles, spread +-0.2
      rows.push(sum('camp-night', 'hold=nowater', r, 14, 1000, 9.5, 890)); // saves 6
      rows.push(sum('camp-night', 'hold=nofog', r, 18, 1000)); // saves 2
      rows.push(sum('camp-night', 'hold=air', r, 19.9, 1000)); // saves 0.1: inside the spread
      rows.push(sum('camp-night', 'hold=grade', r, 30, 500)); // 15 Mcycles: saves 5 although its ms rose (the clock fell)
    }
    const l = layersOf(rows, 'camp-night')!;
    expect(l.rows.map((x) => x.variant)).toEqual(['hold=nowater', 'hold=grade', 'hold=nofog', 'hold=air']);
    expect(l.rows[0]).toMatchObject({ mcycles: 6, ms: 6, real: true, clockWithin5: true });
    expect(l.rows[0]!.main_ms).toBeCloseTo(0.5, 5);
    expect(l.rows[0]!.draws).toBe(10);
    expect(l.rows[1]).toMatchObject({ clockWithin5: false, real: true });
    expect(l.rows[3]!.real).toBe(false);
    expect(l.covered).toBeCloseTo(13, 5);
    expect(l.leftover).toBeCloseTo(7, 5);
  });
  it('layersOf calls nothing measured on fewer than 3 base runs', () => {
    const l = layersOf([sum('a', 'base', 1, 20, 1000), sum('a', 'hold=nofog', 1, 10, 1000)], 'a')!;
    expect(l.rows[0]!.real).toBe(false);
    expect(l.covered).toBe(0);
  });
  it('layersOf says nothing for a scene without a base, and the table lists every scene and variant', () => {
    expect(layersOf([sum('a', 'hold=nofog', 1, 10, 1000)], 'a')).toBeUndefined();
    const t = tableOf([sum('a', 'base', 1, 10, 1000), sum('a', 'base', 2, 12, 1000), sum('b', 'base', 1, 10, 1000)]);
    expect(t).toHaveLength(2 + 2);
    expect(t[2]).toContain('11.0 (10.0-12.0)');
  });
});

describe('the future plan', () => {
  it('the crowd layered and baked, the layered crowd with 300 stand-in plants, and the rain day with no crowd as the floor', () => {
    const jobs = jobsOf('future', 2);
    expect(jobs.map((j) => `${j.scene}:${j.variant.id}:${j.run}`)).toEqual(['town-rain:no-crowd:1', 'future-load:layered:1', 'future-load:baked:1', 'future-load:plants-300:1', 'town-rain:no-crowd:2', 'future-load:layered:2', 'future-load:baked:2', 'future-load:plants-300:2']);
    expect(jobs.find((j) => j.variant.id === 'baked')!.variant.query).toBe('&crowd=baked');
    expect(parseArgs(['--plan', 'future'])).toMatchObject({ plan: 'future' });
  });
});
