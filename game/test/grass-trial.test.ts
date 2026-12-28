import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { DEEP_H, DEEP_PLACES, DEEP_STRIP, WAVE, WAVE_REST, bladeOwn, cutCrumbs, cutFoot, cutRims, cutStrips, deepAt, deepTip, grassLeanAt, grassTrialOf, setDeep, threadLeanShader, tipRows, waveRows, type GrassTrial } from '../src/grass-trial';
import { GUST_WAVES } from '../src/look';
import { CELL, TALL_H, atlasLayout, chunkThreads, crosses, seedAt, shapes, softShape, threadEdge, topH, type Thread } from '../src/painted-threads-core';

afterEach(() => setDeep('off'));

const field = { meadow: () => true, bare: () => false, colour: (): Pick<Thread, 'mean' | 'span'> => ({ mean: [90, 120, 40], span: [20, 20, 10] }) };

describe('the deep patches are in the game, the wave is off unless the address asks', () => {
  it('reads the address: `deepgrass=0` takes the patches out, and nothing but `grasswave` turns the wave on', () => {
    expect(grassTrialOf('')).toEqual({ deep: 'places' });
    expect(grassTrialOf('?deepgrass=0&grasswave=0&grasstone=0.1')).toEqual({ deep: 'off' });
    expect(grassTrialOf('?deepgrass=1&grasswave=1')).toEqual({ deep: 'places', wave: { rest: 0, tone: 0 } });
    expect(grassTrialOf('?deepgrass=all&grasswave=rest&grasstone=0.06')).toEqual({ deep: 'all', wave: { rest: WAVE_REST, tone: 0.06 } });
    expect(grassTrialOf('?grasswave=1&grasstone=nonsense').wave?.tone).toBe(0);
    expect(grassTrialOf('?grasswave=1&grassat=20').wave?.at).toBe(20);
    expect(grassTrialOf('?grasswave=band&grasspace=0.6&grasstone=0.06&grassat=20&grasslean=0.6')).toMatchObject({
      wave: { band: expect.any(Object), at: 20, tone: 0.06 }, lean: 0.6, pace: 0.6,
    });
    expect(grassTrialOf('?grasslean=0.6').lean).toBe(0.6);
    expect(grassTrialOf('?grasswave=rest&grasslean=3').lean).toBe(1);
    expect(grassTrialOf('?grasspace=0.6').pace).toBe(0.6);
    expect(grassTrialOf('?grasspace=0').pace).toBe(0.1);
    for (const none of ['', '?grasspace=', '?grasspace=slow']) expect(grassTrialOf(none)).not.toHaveProperty('pace');
    for (const none of ['', '?grasslean=', '?grasslean=much']) expect(grassTrialOf(none)).not.toHaveProperty('lean');
  });

  it('off, no blade is taller than the tall grass and no place is deep', () => {
    expect(topH()).toBe(TALL_H[1]);
    expect(DEEP_PLACES.some((p) => deepAt(p.x, p.y))).toBe(false);
  });
});

describe('the deep patches', () => {
  it('keep the place of every blade and make it higher, fill cells that stood empty, and leave the grass outside them as it was', () => {
    const p = DEEP_PLACES[1]!;
    const cells: [number, number][] = [];
    for (let cy = Math.floor((p.y - 90) / CELL.h); cy < (p.y + 90) / CELL.h; cy++) for (let cx = Math.floor((p.x - 130) / CELL.w); cx < (p.x + 130) / CELL.w; cx++) cells.push([cx, cy]);
    const before = cells.map(([cx, cy]) => seedAt(cx, cy));
    setDeep('places');
    let inside = 0;
    cells.forEach(([cx, cy], k) => {
      const now = seedAt(cx, cy);
      const was = before[k];
      if (was) expect(now && [now.x, now.y]).toEqual([was.x, was.y]);
      if (!now) return;
      if (deepAt(now.x, now.y)) {
        inside++;
        expect(DEEP_H).toContain(now.h);
      } else expect(now).toEqual(was);
    });
    expect(inside).toBeGreaterThan(200);
  });

  it('add their shapes at the end of the list, so a shape of today keeps its number and its picture', () => {
    const today = shapes().list;
    const sheet = atlasLayout(1024);
    setDeep('places');
    const now = shapes().list;
    const deep = atlasLayout(1024);
    expect(now.slice(0, today.length)).toEqual(today);
    expect(now.length).toBeGreaterThan(today.length);
    console.info(`the blade sheet: ${today.length} shapes, ${sheet.w} x ${sheet.h} px; with the deep blades ${now.length} shapes, ${deep.w} x ${deep.h} px`);
    for (const h of DEEP_H) for (let bend = -5; bend <= 5; bend += 0.5) for (const base of [0.7, 1.6, 2.4]) expect(now[softShape(h, bend, base, 'body')]!.dx.length).toBe(h);
  });

  it('stand before a pebble or a petal, and not on one; a blade of the open meadow is left out by either, as before', () => {
    const p = DEEP_PLACES[2]!;
    const at = [Math.floor(p.x / CELL.w), Math.floor(p.y / CELL.h)] as const;
    const find = (): NonNullable<ReturnType<typeof seedAt>> => { for (let k = 0; ; k++) { const s = seedAt(at[0] + k, at[1]); if (s) return s; } };
    const above = (t: { x: number; y: number }) => (x: number, y: number): boolean => y < t.y;
    const under = (t: { x: number; y: number }) => (x: number, y: number): boolean => y === t.y;
    const low = find();
    expect([crosses(low, above(low)), crosses(low, under(low)), crosses(low, () => false)]).toEqual([true, true, false]);
    setDeep('places');
    const high = find();
    expect(high.h).toBeGreaterThanOrEqual(DEEP_H[0]!);
    const tall = { ...high, h: 17, shape: softShape(17, 0, 2, 'body') };
    expect([crosses(tall, above(tall)), crosses(tall, under(tall))]).toEqual([false, true]);
  });

  it('hide the feet of a figure in the middle of a patch, 6 to 8 px, and never up to the knee', () => {
    setDeep('all');
    const threads = [0, 1].flatMap((i) => [0, 1].flatMap((j) => chunkThreads(i, j, field)));
    const hides: number[] = [];
    for (let ax = 40; ax < 210; ax += 9) {
      for (let ay = 40; ay < 150; ay += 11) {
        const e = threadEdge(threads, { ax, ay, hw: 6 })!;
        for (const tip of e.tips) if (Number.isFinite(tip)) hides.push(ay - tip);
      }
    }
    hides.sort((a, b) => a - b);
    const mean = hides.reduce((a, b) => a + b, 0) / hides.length;
    console.info(`deep grass hides ${mean.toFixed(1)} px on average, 5% ${hides[Math.floor(hides.length * 0.05)]!.toFixed(1)}, 95% ${hides[Math.floor(hides.length * 0.95)]!.toFixed(1)}, most ${hides.at(-1)!.toFixed(1)}`);
    expect(mean).toBeGreaterThan(5.5);
    expect(mean).toBeLessThan(8);
    expect(hides.at(-1)!).toBeLessThan(11);
  });
});

/** Like together.py, with blade step changes in place of changed green pixels. */
function meadowMotion(trial: GrassTrial): { change: number; together: number } {
  const width = 1560;
  const height = 600;
  const size = 30;
  const cols = width / size;
  const patches = cols * height / size;
  const counts = new Uint32Array(patches);
  const blades: { x: number; y: number; own: number; patch: number; previous: number }[] = [];
  for (let cy = 0; cy < height / CELL.h; cy++) {
    for (let cx = 0; cx < width / CELL.w; cx++) {
      const blade = seedAt(cx, cy);
      if (!blade) continue;
      const { x, y } = blade;
      const patch = Math.floor(y / size) * cols + Math.floor(x / size);
      counts[patch]!++;
      blades.push({ x, y, own: bladeOwn(x, y), patch, previous: 0 });
    }
  }

  const frames = 300;
  const trim = 3;
  const bucket = 15;
  const bins = Array.from({ length: Math.floor((frames - 1 - 2 * trim) / bucket) }, () => new Float64Array(patches));
  let changes = 0;
  for (let frame = 0; frame < frames; frame++) {
    const bin = bins[Math.floor((frame - 1 - trim) / bucket)];
    const stepAt = grassLeanAt(frame / 60, trial);
    for (const blade of blades) {
      const step = stepAt(blade.x, blade.y, blade.own);
      if (frame > 0 && step !== blade.previous) {
        changes++;
        if (bin) bin[blade.patch]!++;
      }
      blade.previous = step;
    }
  }

  for (let p = 0; p < patches; p++) {
    const scale = bucket * counts[p]!;
    const mean = bins.reduce((sum, bin) => sum + bin[p]! / scale, 0) / bins.length;
    const std = Math.sqrt(bins.reduce((sum, bin) => sum + (bin[p]! / scale - mean) ** 2, 0) / bins.length);
    for (const bin of bins) bin[p] = (bin[p]! / scale - mean) / (std + 1e-6);
  }
  const gap = 180 / size;
  let products = 0;
  for (const bin of bins) {
    for (let p = 0; p < patches; p++) {
      if (p % cols >= gap) products += bin[p]! * bin[p - gap]!;
    }
  }
  return { change: changes / (blades.length * (frames - 1)), together: products / (bins.length * (cols - gap) * height / size) };
}

function planeFit(of: (x: number, y: number, own: number, t: number) => number, period: number): number {
  const N = 60;
  const own = (k: number): number => { const v = Math.sin(k * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const phases: { x: number; y: number; re: number; im: number }[] = [];
  for (let y = 0; y < 200; y += 10) {
    for (let x = 0; x < 400; x += 10) {
      let re = 0;
      let im = 0;
      for (let s = 0; s < N; s++) {
        const t = (s / N) * period * 2;
        let lean = 0;
        for (let k = 0; k < 6; k++) lean += of(x + (k % 3) * 3, y + (k >> 1) * 3, own(x * 7 + y * 131 + k + 1), t);
        re += lean * Math.cos((2 * Math.PI * t) / period);
        im += lean * Math.sin((2 * Math.PI * t) / period);
      }
      const size = Math.hypot(re, im) || 1;
      phases.push({ x, y, re: re / size, im: im / size });
    }
  }
  let best = 0;
  for (let kx = -40; kx <= 40; kx++) {
    for (let ky = -40; ky <= 40; ky += 2) {
      let re = 0;
      let im = 0;
      for (const p of phases) {
        const a = (kx * p.x + ky * p.y) / 1000;
        re += p.re * Math.cos(a) + p.im * Math.sin(a);
        im += p.im * Math.cos(a) - p.re * Math.sin(a);
      }
      best = Math.max(best, Math.hypot(re, im) / phases.length);
    }
  }
  return best;
}

describe('the cut of a body in deep grass leaves no hanging strip', () => {
  // two legs, 6 px wide each, in a frame of 20 x 12; the dark edge lies one px beside them
  const w = 20;
  const h = 12;
  const legs = Uint8Array.from({ length: w * h }, (_, q) => (q % w >= 2 && q % w < 8) || (q % w >= 11 && q % w < 17) ? 1 : 0);
  const cut = (at: Record<number, number>): Int32Array => Int32Array.from({ length: w }, (_, c) => at[c] ?? 5);

  it("cuts a strip at a leg's side level with the rest, with the edge beside it", () => {
    const rows = cut({ 9: 10, 10: 10, 11: 10, 12: 9 });
    cutStrips(rows, legs, w, h, DEEP_STRIP, 1);
    expect([...rows.slice(10, 17)]).toEqual([5, 5, 5, 5, 5, 5, 5]);
  });

  it('leaves a piece as wide as the bar, and a body with no strip, as they were', () => {
    const rows = cut({ 11: 9, 12: 9, 13: 9, 3: 5 });
    const was = [...rows];
    cutStrips(rows, legs, w, h, DEEP_STRIP, 1);
    expect([...rows]).toEqual(was);
  });

  it('leaves a part of the body that is narrow by itself', () => {
    const pole = Uint8Array.from({ length: w * h }, (_, q) => (q % w === 6 ? 1 : 0));
    const rows = cut({ 6: 11 });
    cutStrips(rows, pole, w, h, DEEP_STRIP, 1);
    expect(rows[6]).toBe(11);
  });
});

describe('feet at the edge of a deep patch', () => {
  const near = (ax: number, ay: number): NonNullable<ReturnType<typeof seedAt>>[] => {
    const out: NonNullable<ReturnType<typeof seedAt>>[] = [];
    for (let j = Math.floor(ay / CELL.h) - 8; j <= ay / CELL.h + 8; j++) for (let i = Math.floor(ax / CELL.w) - 9; i <= ax / CELL.w + 9; i++) {
      const s = seedAt(i, j);
      if (s) out.push(s);
    }
    return out;
  };
  const deepCut = (ax: number, ay: number): boolean => !!threadEdge(near(ax, ay), { ax, ay, hw: 7 })?.deep;

  it('count as in deep grass where its blades cut them, and where the ground point lies in it', () => {
    const p = DEEP_PLACES[1]!;
    expect(deepCut(p.x, p.y)).toBe(false);
    setDeep('places');
    expect(deepCut(p.x, p.y)).toBe(true);
    expect(deepCut(p.x, p.y + 3 * p.ry)).toBe(false);
    let past = 0;
    for (const q of DEEP_PLACES) for (let x = q.x - q.rx; x <= q.x + q.rx; x += 6) for (let y = q.y - 1.5 * q.ry; y < q.y + 1.5 * q.ry; y++) {
      const e = threadEdge(near(x, y), { ax: x, ay: y, hw: 7 });
      if (e && deepAt(x, y)) expect(e.deep).toBe(true);
      if (e?.deep && !deepAt(x, y)) past++;
    }
    expect(past).toBeGreaterThan(0);
  });

  it('end in blade tips: hardly ever five columns side by side at one height, never six in a patch, and never under the line', () => {
    let flat = 0;
    for (let x = 0; x < 4000; x++) {
      const tip = deepTip(x);
      expect(tip).toBeGreaterThanOrEqual(0);
      expect(tip).toBeLessThanOrEqual(2);
      if ([1, 2, 3, 4].every((k) => deepTip(x + k) === tip)) flat++;
    }
    // chance alone gives one in 81
    expect(flat).toBeLessThan(4000 / 50);
    for (const p of DEEP_PLACES) for (let x = p.x - p.rx; x <= p.x + p.rx; x++) expect(new Set([0, 1, 2, 3, 4, 5].map((k) => deepTip(x + k))).size).toBeGreaterThan(1);
  });
});

describe("the tips on a frame's cut", () => {
  it('stand on the same column of the world while a body passes, mirrored or not', () => {
    const w = 60, h = 128;
    for (const flip of [false, true]) {
      const at = (left: number): Map<number, number> => {
        const rows = new Int32Array(w).fill(100);
        tipRows(rows, left, 1, 1, h, flip);
        return new Map([...rows].map((r, c) => [left + (flip ? w - 1 - c : c), r]));
      };
      const [a, b] = [at(500), at(507)];
      for (const [x, r] of a) if (b.has(x)) expect(b.get(x)).toBe(r);
      expect(new Set(a.values()).size).toBe(3);
    }
  });

  it('leave a column the grass does not cut alone', () => {
    const rows = new Int32Array(20).fill(128);
    tipRows(rows, 500, 1, 1, 128, true);
    expect([...rows].every((r) => r === 128)).toBe(true);
  });
});

describe('the wave of wind', () => {
  it('goes over the meadow as one wave, and still leaves each blade some of its own', () => {
    const trial = grassTrialOf('?grasswave=1');
    const fit = planeFit((x, y, own, t) => grassLeanAt(t, trial)(x, y, own), WAVE.period);
    console.info(`the wave's lean fits one plane wave by ${fit.toFixed(2)} (1 = all of it)`);
    expect(fit).toBeGreaterThan(0.8);
    const beside = Array.from({ length: 40 }, (_, k) => grassLeanAt(1.3, trial)(100, 100, k / 40));
    expect(new Set(beside).size).toBeGreaterThan(1);
  });

  it('with a rest, dies away to nothing between two gusts and comes back every WAVE_REST seconds, wherever it is read', () => {
    const rows = waveRows(WAVE_REST);
    const g = (t: number): number => rows.reduce((a, [amp, period, phase]) => a + amp * Math.sin((2 * Math.PI * t) / period + phase), 0);
    const most = (from: number, to: number): number => Math.max(...Array.from({ length: 200 }, (_, k) => Math.abs(g(from + ((to - from) * k) / 199))));
    expect(most(-1.1, 1.1)).toBeGreaterThan(WAVE.amp * 0.8);
    expect(most(WAVE_REST / 2 - 0.6, WAVE_REST / 2 + 0.6)).toBeLessThan(WAVE.amp * 0.08);
    expect(most(WAVE_REST - 1.1, WAVE_REST + 1.1)).toBeGreaterThan(WAVE.amp * 0.8);
  });

  it('leans a thread as far as today\'s gust does, and at `grasslean=0.6` only between upright and one step', () => {
    const reached = (query: string): number[] => {
      const trial = grassTrialOf(query);
      const seen = new Set<number>();
      for (let t = 0; t < 40; t += 0.05) {
        const lean = grassLeanAt(t, trial);
        for (let k = 0; k < 20; k++) seen.add(lean(100, 100, k / 20));
      }
      return [...seen].sort((a, b) => a - b);
    };
    expect(reached('')).toEqual([-1, 0, 1, 2]);
    expect(reached('?grasswave=rest')).toEqual([-1, 0, 1, 2]);
    expect(reached('?grasswave=rest&grasslean=0.6')).toEqual([0, 1]);
  });

  it('emits the same lean shader bytes without a wave choice', () => {
    const shader = threadLeanShader(12, grassTrialOf('').wave);
    expect(threadLeanShader(12, grassTrialOf('?grasswave=0').wave)).toBe(shader);
    // VERT_LEAN before the band trial, with MAX_BENDS substituted.
    expect(createHash('sha256').update(shader).digest('hex')).toBe('6d8d935be683d25a384af073fade8837882ae7aad3e9b65ac06ae6bed6ac54d1');
  });

  it('reads a field with no brightness wave and keeps its neighbours leaning together', () => {
    const trial = grassTrialOf('?grasswave=field&grasstone=0.3');
    expect(trial.wave).toMatchObject({ field: true, tone: 0 });
    const left: number[] = [];
    const right: number[] = [];
    for (let frame = 0; frame < 480; frame++) {
      const lean = grassLeanAt(frame / 60, trial);
      left.push(lean(100, 100, 0));
      right.push(lean(130, 100, 0.9));
      expect(lean(100, 100, 0.9)).toBe(left[frame]);
    }
    const dot = left.reduce((sum, value, frame) => sum + value * right[frame]!, 0);
    expect(dot / (Math.hypot(...left) * Math.hypot(...right))).toBeGreaterThan(0.6);
  });

  it('glides through signed leans at 60 Hz and rests between streams', () => {
    const trial = grassTrialOf('?grasswave=field');
    const weaker = grassTrialOf('?grasswave=field&grasslean=0.5');
    const shear = Array.from({ length: 481 }, (_, frame) => grassLeanAt(frame / 60, trial)(0, 0, 0));
    expect(Math.max(...shear)).toBeGreaterThan(0.075);
    expect(Math.min(...shear)).toBeLessThan(-0.06);
    expect(Math.max(...shear.map(Math.abs))).toBeLessThanOrEqual(0.08);
    expect(Math.max(...shear.slice(216, 265).map(Math.abs))).toBeLessThan(0.003);
    const maxStep = Math.max(...shear.slice(1).map((value, i) => Math.abs(value - shear[i]!)));
    expect(maxStep).toBeLessThan(0.08 * 0.06);
    expect(grassLeanAt(0.5, weaker)(0, 0, 0)).toBeCloseTo(shear[30]! / 2, 6);
  });

  it('carries the same field front along the places wave direction', () => {
    const trial = grassTrialOf('?grasswave=field');
    const x = 60;
    const y = 30;
    const delay = (x * WAVE.x + y * WAVE.y) / (WAVE.length / WAVE.period);
    const start = grassLeanAt(0.5, trial)(0, 0, 0);
    expect(grassLeanAt(0.5 + delay, trial)(x, y, 0.9)).toBeCloseTo(start, 6);
    expect(grassLeanAt(0.5 - delay, trial)(x, y, 0.9)).not.toBeCloseTo(start, 2);
  });

  it('uses a rest frame and drops private sway and frame rounding in the field shader', () => {
    const shader = threadLeanShader(12, grassTrialOf('?grasswave=field').wave);
    expect(shader).toContain('float frame = inFrame.x;');
    expect(shader).toContain('float shear');
    expect(shader).not.toMatch(/floor\(|uOwn|front/);
  });

  it('takes the front curvature from the same choice in the pure lean and the shader', () => {
    const trial = grassTrialOf('?grasswave=band');
    const wave = trial.wave!;
    const curved = { ...wave, band: { ...wave.band!, warp: Math.PI, ripple: 0.005 } };
    expect(threadLeanShader(12, curved)).toContain(`${curved.band.warp} * sin(art.x * ${curved.band.ripple})`);
    expect(grassLeanAt(0, trial)(314, 0, 0.5)).toBe(2);
    expect(grassLeanAt(0, { ...trial, wave: curved })(314, 0, 0.5)).toBe(0);
  });

  it('rolls through steps 0, 1, 2, 1 and 0, and reads the pace, still time and lean', () => {
    const trial = grassTrialOf('?grasswave=band');
    const lean = grassLeanAt(5, trial);
    expect([100, 250, 425, 600, 750].map((y) => lean(0, y, 0.5))).toEqual([0, 1, 2, 1, 0]);
    const still = grassLeanAt(100, grassTrialOf('?grasswave=band&grassat=10&grasspace=0.5'));
    const slowed = grassLeanAt(10, grassTrialOf('?grasswave=band&grasspace=0.5'));
    expect([100, 250, 425, 600, 750].map((y) => [still(0, y, 0.5), slowed(0, y, 0.5)])).toEqual(
      [100, 250, 425, 600, 750].map((y) => [lean(0, y, 0.5), lean(0, y, 0.5)]),
    );
    expect(grassLeanAt(5, grassTrialOf('?grasswave=band&grasslean=0.6'))(0, 425, 0.5)).toBe(1);
  });

  it('holds the meadow steadier and makes patches 180 px apart move together', () => {
    const today = meadowMotion(grassTrialOf(''));
    const band = meadowMotion(grassTrialOf('?grasswave=band'));
    expect.soft(band.change).toBeLessThanOrEqual(0.7 * today.change);
    expect.soft(band.together).toBeGreaterThanOrEqual(0.4);
  }, 20_000);

  it('keeps to the three rows the shader sums', () => {
    expect(waveRows(0)).toHaveLength(GUST_WAVES.length);
    expect(waveRows(WAVE_REST)).toHaveLength(GUST_WAVES.length);
  });
});

describe('a crumb of a foot at a patch\'s rim', () => {
  const W = 24;
  const H = 20;
  // a leg 6 px wide in columns 4 to 9, and a foot from it to column 20 on the rows 14 to 17
  const body = new Uint8Array(W * H);
  for (let y = 0; y < 18; y++) for (let c = 4; c <= (y >= 14 ? 20 : 9); c++) body[y * W + c] = 1;
  const cut = (hidden: (c: number) => boolean): Int32Array => Int32Array.from({ length: W }, (_, c) => (hidden(c) ? 10 : H));

  it('is hidden with the leg the grass has cut', () => {
    const rows = cut((c) => c < 17);
    cutCrumbs(rows, body, W, H, 6);
    expect([...rows.slice(17, 21)]).toEqual([14, 14, 14, 14]);
    expect([...rows.slice(0, 17)]).toEqual(new Array(17).fill(10));
  });

  it('stays when it is wider than a crumb, or when the leg above it is in view', () => {
    const wide = cut((c) => c < 12);
    const was = [...wide];
    cutCrumbs(wide, body, W, H, 6);
    expect([...wide]).toEqual(was);
    const joined = cut((c) => c < 6);
    const before = [...joined];
    cutCrumbs(joined, body, W, H, 6);
    expect([...joined]).toEqual(before);
  });
});

describe('the edge round a hidden toe', () => {
  const W = 24;
  const H = 20;
  // the same leg and foot, and which px of the edge (the body's copies one px out on every side) the cut leaves in view
  const body = new Uint8Array(W * H);
  for (let y = 0; y < 18; y++) for (let c = 4; c <= (y >= 14 ? 20 : 9); c++) body[y * W + c] = 1;
  const at = (c: number, y: number): boolean => c >= 0 && c < W && y >= 0 && y < H && !!body[y * W + c];
  const edge = (rows: Int32Array): string[] => {
    const out: string[] = [];
    for (let y = 0; y < H; y++) for (let c = 0; c < W; c++) if (y < rows[c]! && !at(c, y) && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => at(c + dx, y + dy)))) out.push(`${c},${y}`);
    return out;
  };

  it('goes with the toe: no px of it stands above a cut that has just taken the toe, and the leg keeps its own', () => {
    // the grass ends at the toe's own top, so the row over it is in view: the dash of the 24.12 take
    const rows = Int32Array.from({ length: W }, (_, c) => (c < 10 ? 12 : 14));
    expect(edge(rows).filter((p) => Number(p.split(',')[0]) > 10).length).toBeGreaterThan(5);
    const leg = edge(rows).filter((p) => Number(p.split(',')[0]) <= 10 && Number(p.split(',')[1]) <= 12);
    cutRims(rows, body, W, H, 1);
    expect(edge(rows)).toEqual(leg);
  });

  it('is left as it was round a body no grass hides', () => {
    const rows = new Int32Array(W).fill(H);
    cutRims(rows, body, W, H, 1);
    expect([...rows]).toEqual(new Array(W).fill(H));
  });
});

describe('the cut of a foot in deep grass', () => {
  it('leaves no toe alone when a blade tip hides the px that joined it to the leg', () => {
    const w = 14;
    const h = 20;
    const body = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let c = 0; c < w; c++) if (c < 5 ? y < 15 : c === 5 ? y === 12 : c < 10 && y >= 12 && y < 15) body[y * w + c] = 1;
    // a place on the ground where the joining column has a tip over it
    let left = 0;
    while (deepTip(left + 5) < 1) left++;
    const rows = Int32Array.from({ length: w }, (_, c) => (c > 5 && c < 10 ? 15 : 13));
    cutFoot(rows, body, h, left, 1, 1, false);
    for (let c = 6; c < 10; c++) expect(rows[c]).toBeLessThanOrEqual(12);
    // the leg itself is still seen down to its tips
    for (let c = 0; c < 5; c++) expect(rows[c]).toBeGreaterThan(10);
  });
});
