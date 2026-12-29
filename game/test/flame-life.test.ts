import { describe, expect, it } from 'vitest';
import { FLAME_NEXT, FlameLife, flameTint, type FlameTint } from '../src/flame-life';

const BANDS = 10;
const FRAME = 1000 / 30;

function run(seed: number, seconds: number, wind = 0.3, rain = 0, flare = 0, frame = FRAME) {
  const life = new FlameLife(seed, BANDS);
  const out: { frame: number; heat: number; height: number; width: number; sway: number; level: number; sink: number; widths: number[]; strays: number[]; tints: FlameTint[] }[] = [];
  for (let t = 1000; t < 1000 + seconds * 1000; t += frame) {
    life.step(t, wind, rain, flare);
    const { heat, height, width, sway, level, sink } = life;
    out.push({ frame: life.frame, heat, height, width, sway, level, sink, widths: [...life.widths], strays: [...life.strays], tints: Array.from({ length: BANDS }, (_, i) => ({ ...flameTint(life, i, { top: 0, foot: 0, strong: false }) })) });
  }
  return out;
}
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
const range = (list: number[]) => Math.max(...list) - Math.min(...list);
const channels = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
/** what an orange pixel of the sheet shows under a tint */
const shown = ([r, g, b]: number[], colour: number, strong: boolean) => channels(colour).map((c, i) => {
  const p = [r!, g!, b!][i]!;
  return strong ? 255 - ((255 - p) * (255 - c)) / 255 : (p * c) / 255;
});

describe('a camp fire’s flame is never twice the same', () => {
  it('steps only between drawings that read as one flame', () => {
    for (const seed of [1, 2, 3, 77]) {
      const frames = run(seed, 60).map((s) => s.frame);
      for (let i = 1; i < frames.length; i++) if (frames[i] !== frames[i - 1]) expect(FLAME_NEXT[frames[i - 1]!]).toContain(frames[i]);
      expect(new Set(frames).size).toBe(FLAME_NEXT.length);
    }
  });

  it('burns over either shoulder: the drawings and their mirrors both show, and it goes over only from a low one', () => {
    for (const seed of [31, 32, 33]) {
      const life = new FlameLife(seed, BANDS);
      let there = 0, steps = 0, overs = 0;
      let was = { frame: life.frame, mirrored: life.mirrored };
      for (let t = 1000; t < 61_000; t += FRAME) {
        life.step(t, 0.3, 0, 0);
        steps++;
        if (life.mirrored) there++;
        expect(life.drawing).toBe(life.frame + (life.mirrored ? 12 : 0));
        if (life.mirrored !== was.mirrored) {
          overs++;
          expect([0, 10, 11]).toContain(was.frame);
          expect([0, 11]).toContain(life.frame);
        }
        was = { frame: life.frame, mirrored: life.mirrored };
      }
      expect(there / steps).toBeGreaterThan(0.2);
      expect(there / steps).toBeLessThan(0.8);
      expect(overs).toBeGreaterThan(8);
    }
  });

  it('has no order that comes round again: no lag of up to 6 s repeats the drawings', () => {
    const { length } = FLAME_NEXT;
    for (const seed of [5, 6, 7]) {
      const frames = run(seed, 90).map((s) => s.frame);
      let most = 0;
      for (let lag = 20; lag <= 180; lag++) {
        let same = 0;
        for (let i = lag; i < frames.length; i++) if (frames[i] === frames[i - lag]) same++;
        most = Math.max(most, same / (frames.length - lag));
      }
      // chance alone is about one in twelve; the old loop stood at 1 every 0.9 s
      expect(most, `one of ${length}`).toBeLessThan(0.3);
    }
  });

  it('changes size: tall and low, narrow and broad, and never in a jump', () => {
    for (const seed of [11, 12, 13]) {
      const s = run(seed, 40);
      expect(range(s.map((f) => f.height))).toBeGreaterThan(0.38);
      expect(range(s.map((f) => f.width))).toBeGreaterThan(0.08);
      for (let i = 1; i < s.length; i++) {
        expect(Math.abs(s[i]!.height - s[i - 1]!.height)).toBeLessThan(0.09);
        for (let b = 0; b < BANDS; b++) {
          expect(Math.abs(s[i]!.widths[b]! - s[i - 1]!.widths[b]!)).toBeLessThan(0.05);
          expect(Math.abs(s[i]!.strays[b]! - s[i - 1]!.strays[b]!)).toBeLessThan(0.8);
        }
      }
      // the foot stays on its wood
      expect(Math.max(...s.map((f) => Math.abs(f.strays[BANDS - 1]!)))).toBeLessThan(0.1);
    }
  });

  it('beats like a wood fire: one to two and a half stretches a second, no two alike', () => {
    for (const seed of [21, 22, 23]) {
      const heights = run(seed, 60, 0.3, 0, 0, 1000 / 60).map((f) => f.height);
      const peaks: number[] = [];
      for (let i = 8; i < heights.length - 8; i++) if (heights[i] === Math.max(...heights.slice(i - 8, i + 9)) && heights[i]! - Math.min(...heights.slice(i, i + 9)) > 0.02) peaks.push(i / 60);
      const beats = peaks.slice(1).map((t, i) => t - peaks[i]!);
      expect(peaks.length / 60).toBeGreaterThan(1);
      expect(peaks.length / 60).toBeLessThan(2.5);
      const middle = mean(beats);
      expect(Math.sqrt(mean(beats.map((b) => (b - middle) ** 2))) / middle).toBeGreaterThan(0.12);
    }
  });

  it('changes colour from red to pale gold, and no band’s colour jumps from one frame to the next', () => {
    const orange = [238, 128, 40];
    for (const seed of [21, 22, 23]) {
      const s = run(seed, 40);
      const green = s.map((f) => mean(f.tints.map((t) => shown(orange, t.top, t.strong)[1]!)));
      expect(Math.min(...green)).toBeLessThan(100);
      expect(Math.max(...green)).toBeGreaterThan(148);
      for (let i = 1; i < s.length; i++) for (let b = 0; b < BANDS; b++) {
        const was = s[i - 1]!.tints[b]!;
        const now = s[i]!.tints[b]!;
        for (const end of ['top', 'foot'] as const) {
          const a = shown(orange, was[end], was.strong);
          const c = shown(orange, now[end], now.strong);
          for (let k = 0; k < 3; k++) expect(Math.abs(a[k]! - c[k]!)).toBeLessThan(26);
        }
      }
    }
  });

  it('keeps a low fire’s own tint and never brightens it over the drawing', () => {
    const life = new FlameLife(3, BANDS);
    life.step(1000, 0, 0, 1);
    const t = flameTint(life, BANDS - 1, { top: 0, foot: 0, strong: true }, 0xe09050);
    expect(t.strong).toBe(false);
    expect(channels(t.foot)[0]).toBeLessThanOrEqual(0xe0);
  });

  it('answers the air: livelier in a gale, lower in the rain, up with a fed log', () => {
    const turns = (wind: number) => mean([31, 32, 33, 34].map((seed) => {
      const h = run(seed, 60, wind).map((f) => f.heat);
      let way = 0;
      for (let i = 1; i < h.length; i++) way += Math.abs(h[i]! - h[i - 1]!);
      return way;
    }));
    expect(turns(2.3)).toBeGreaterThan(1.6 * turns(0.1));
    const heat = (rain: number, flare: number) => mean([41, 42, 43].flatMap((seed) => run(seed, 60, 0.3, rain, flare).map((f) => f.heat)));
    expect(heat(1, 0)).toBeLessThan(heat(0, 0) - 0.15);
    expect(heat(0, 1)).toBeGreaterThan(heat(0, 0) + 0.15);
  });

  it('two fires never beat as one, and the same fire is the same on every screen', () => {
    const a = run(51, 30).map((f) => f.heat);
    const b = run(52, 30).map((f) => f.heat);
    expect(run(51, 30).map((f) => f.heat)).toEqual(a);
    const [ma, mb] = [mean(a), mean(b)];
    const dot = mean(a.map((v, i) => (v - ma) * (b[i]! - mb)));
    expect(Math.abs(dot / Math.sqrt(mean(a.map((v) => (v - ma) ** 2)) * mean(b.map((v) => (v - mb) ** 2))))).toBeLessThan(0.5);
  });

  it('its light stands at the five steps of the pool and changes no more often than the pool’s own beat', () => {
    const levels = run(61, 60).map((f) => f.level);
    expect(new Set(levels).size).toBeGreaterThanOrEqual(4);
    let changes = 0;
    for (let i = 1; i < levels.length; i++) if (levels[i] !== levels[i - 1]) changes++;
    expect(changes / 60).toBeLessThan(6.7);
  });

  it('goes on from where it was after a clock that stood still or was set back', () => {
    const life = new FlameLife(71, BANDS);
    for (let t = 1000; t < 5000; t += FRAME) life.step(t, 0.3, 0, 0);
    const { height } = life;
    for (const t of [905_000, 2000]) {
      life.step(t, 0.3, 0, 0);
      expect(Math.abs(life.height - height)).toBeLessThan(0.09);
    }
  });
});
