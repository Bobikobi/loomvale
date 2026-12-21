/**
 * No code path caps a fast screen at 60 (the owner, 21.12.2026: "60 is the minimum, but on a strong computer I want it able to run 120").
 *
 * Two things are checked, both without a browser:
 *   1. The cap the game resolves (settings.ts `resolve`) over a matrix of devices and every setting the player's window offers (Auto, 30, 60, 120, max):
 *      a computer or laptop under Auto or max has no cap at all, so the screen's own rate (60, 90, 120, 144, 165, 240 Hz) is the limit; a cap the player
 *      chose is the one he gets (a 120 on a 120 Hz or faster screen is 120, never 60); the one place Auto holds a screen at 60 is a phone that is not a
 *      fast high-tier one (battery), and it is named here so that a new path cannot join it unseen.
 *   2. The places in the source that can limit the loop: `setFPSLimit` is called in one place only (perf.ts `applyCap`, fed by `resolve`), the Phaser
 *      config carries no `fps` block, and the `|| 60` fallback of game.ts only picks the frame time the load check judges against: it limits nothing.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve as resolvePath } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Device, Tier } from '../src/device';
import { HIGH_P95_MS, HIGH_REFRESH_HZ, resolve, type FrameCap, type Settings } from '../src/settings';

const TIERS: readonly Tier[] = ['low', 'mid', 'high'];
/** What a screen reads as: 0 is "not measured yet" (the first second of a session), the rest the rates a screen has, measured or not rounded to a step. */
const REFRESH: readonly number[] = [0, 60, 90, 120, 144, 165, 240];
/** The p95 a frame can measure at: none yet, very fast, at the Auto line, slow. */
const P95: readonly number[] = [0, 2, HIGH_P95_MS - 0.1, HIGH_P95_MS, 12, 40];
const CAPS: readonly FrameCap[] = ['auto', 30, 60, 120, 'max'];

const device = (o: Partial<Device> & Pick<Device, 'tier'>): Device => ({ headless: false, phone: false, refreshHz: 0, p50: 0, p95: 0, gpuClass: 'discrete', ...o });
const setting = (frameCap: FrameCap): Settings => ({ quality: 'auto', frameCap, reducedMotion: false, textSize: 16, stickSide: 'left', buttonSize: 'medium' });

function* devices(phone: boolean, headless = false): Generator<Device> {
  for (const tier of TIERS) for (const refreshHz of REFRESH) for (const p95 of P95) yield device({ tier, refreshHz, p95, phone, headless, p50: p95 / 2 });
}

describe('a computer is never held at 60 by Auto or max', () => {
  it('has no cap (the screen sets the pace) over every tier, refresh and frame time', () => {
    for (const d of devices(false)) for (const cap of ['auto', 'max'] as const) {
      expect(resolve(setting(cap), d).frameCap, `${cap} on a ${d.tier} computer at ${d.refreshHz} Hz, p95 ${d.p95}`).toBe(0);
    }
  });
  it('has no cap headless either (the rig must be able to draw faster than 60)', () => {
    for (const d of devices(true, true)) for (const cap of ['auto', 'max'] as const) expect(resolve(setting(cap), d).frameCap).toBe(0);
  });
});

describe('a cap the player chose is the cap he gets', () => {
  it('120 on a 120 Hz or faster screen (or one not measured yet) is 120, and on a slower screen is no cap: never 60 and never 30', () => {
    for (const phone of [false, true]) for (const d of devices(phone)) {
      const got = resolve(setting(120), d).frameCap;
      const expected = d.refreshHz > 0 && d.refreshHz < 120 ? 0 : 120;
      expect(got, `120 chosen at ${d.refreshHz} Hz`).toBe(expected);
    }
  });
  it('60 and 30 are the player\'s own choice and hold (a cap above the screen is dropped to the screen\'s rate)', () => {
    for (const d of devices(false)) {
      expect(resolve(setting(60), d).frameCap).toBe(d.refreshHz > 0 && d.refreshHz < 60 ? 0 : 60);
      expect(resolve(setting(30), d).frameCap).toBe(d.refreshHz > 0 && d.refreshHz < 30 ? 0 : 30);
    }
  });
});

describe('the phone: the one place Auto holds a fast screen at 60', () => {
  it('a high-tier phone on a screen above the line with room in its frame is let up to 120', () => {
    expect(HIGH_REFRESH_HZ).toBeLessThan(120);
    for (const refreshHz of REFRESH.filter((r) => r >= 120)) expect(resolve(setting('auto'), device({ tier: 'high', phone: true, refreshHz, p95: HIGH_P95_MS - 0.1 })).frameCap).toBe(120);
  });
  it('every other phone is held at 60 under Auto, and under nothing else', () => {
    for (const d of devices(true)) {
      const letUp = d.tier === 'high' && d.refreshHz > HIGH_REFRESH_HZ && d.p95 > 0 && d.p95 < HIGH_P95_MS;
      expect(resolve(setting('auto'), d).frameCap, `${d.tier} phone at ${d.refreshHz} Hz, p95 ${d.p95}`).toBe(letUp ? 120 : 60);
    }
  });
  it('max on a phone is no cap, whatever the tier', () => {
    for (const d of devices(true)) expect(resolve(setting('max'), d).frameCap).toBe(0);
  });
});

describe('the places in the source that could limit the loop', () => {
  const SRC = resolvePath(__dirname, '../src');
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name)) files.push(p);
    }
  };
  walk(SRC);
  const code = (p: string): string => readFileSync(p, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  const hits = (re: RegExp): string[] => files.filter((f) => re.test(code(f))).map((f) => relative(SRC, f));

  it('Phaser\'s loop is given a limit in one place only: perf.ts applyCap', () => {
    expect(hits(/setFPSLimit\s*\(/)).toEqual(['perf.ts']);
  });
  it('no Phaser config block fixes a frame rate (fps: { target / limit / forceSetTimeOut })', () => {
    expect(hits(/\bfps\s*:\s*\{/)).toEqual([]);
    expect(hits(/forceSetTimeOut|smoothStep\s*:/)).toEqual([]);
  });
  it('the 3D door follows the same resolved cap and nothing of its own', () => {
    const w = code(join(SRC, 'play3d/world3d.ts'));
    expect(w).toMatch(/this\.frameCap = effective\.frameCap/);
    expect(w).not.toMatch(/frameCap\s*=\s*(30|60|120)\b/);
  });
  it('game.ts\'s `|| 60` only picks the frame time the load check judges a frame against', () => {
    const lines = code(join(SRC, 'game.ts')).split('\n').filter((l) => /\bhz\b/.test(l));
    expect(lines.some((l) => /perf\.effective\.frameCap \|\| perf\.device\.refreshHz \|\| 60/.test(l))).toBe(true);
    // every other use of it is the judge's: the step it pushes, the line it prints
    for (const l of lines.filter((l) => !/const hz =/.test(l))) expect(l, 'hz must stay a judging number').toMatch(/load\.push|1000 \/ hz|\bhz\b.*\$\{|Hz/);
  });
});
