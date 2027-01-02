import { describe, expect, it } from 'vitest';
import { CAMPFIRE_SPLIT, charCampfireLogs, EFFECTS, laidCampfireLogs } from '../src/effects';
import { fireAnswer, newFireAnswer } from '../src/fire-answer';
import { fireVoice } from '../src/fire-cracks';
import { FIRE_CATCH_MS, FIRE_FULL, fireTint, lastGlow, newFireRise, setFireWood, stepFireRise } from '../src/fire-rise';
import { easeStrength, fireBurn, fireStrength } from '../src/fire-strength';
import { FlameOutline, LIVE_FLAME } from '../src/flame-outline';
import { flameStills, sheetWood } from './helpers/flame-sheet';

/** the longest a log of the game burns (params.fire.log_ms) */
const LOG = 100_000;
const FRAME = 1000 / 60;
/** the most a face may change in half a second of burning, as a share of a full one-log fire's */
const STEP = 0.03;

type Faces = Record<string, number>;

/** One fire read every half second as the world reads it: its wood four times a second, its strength and its answer every frame, in still dry air with its flicker out. */
function burn(seconds: number, wood: (ms: number) => number, fed = -Infinity): { t: number; faces: Faces }[] {
  const rise = newFireRise(), answer = newFireAnswer();
  let strength = fireStrength(wood(0));
  const out: { t: number; faces: Faces }[] = [];
  let read = -Infinity, sample = 0;
  setFireWood(rise, wood(0), 0, true);
  const full = fireVoice({ strength: 1, wind: 0, rain: 0, level: 1 });
  for (let t = 0; t <= seconds * 1000; t += FRAME) {
    if (t - read >= 250) {
      setFireWood(rise, wood(t), t);
      read = t;
    }
    stepFireRise(rise, t);
    const { shown } = rise;
    const spent = wood(t) <= 0;
    // once its wood is gone the flame keeps the strength it had, and its light fades with the last glow
    if (!spent) strength = easeStrength(strength, fireStrength(wood(t)), FRAME);
    const left = strength * (spent ? lastGlow(shown.glow) : 1);
    fireAnswer(answer, spent ? 0 : shown.loop, 0, 0, t - fed, t === 0 ? Infinity : FRAME, 0);
    if (t < sample) continue;
    sample += 500;
    const voice = fireVoice({ strength, wind: 0, rain: 0, level: spent ? 0 : shown.loop });
    const { alpha, tint = 0xffffff } = fireTint(shown.loop);
    out.push({ t, faces: {
      strength: left, height: shown.loop, width: shown.fit, drawn: shown.size, 'by night': shown.tall, glow: shown.glow / FIRE_FULL.glow, disc: shown.nightLight / FIRE_FULL.nightLight, burnt: shown.burnt,
      'light on the ground': fireBurn(strength, 0, 0) * lastGlow(shown.glow), red: (tint >> 16) / 255, green: ((tint >> 8) & 255) / 255, blue: (tint & 255) / 255, alpha: shown.loop > 0 ? alpha : 0.8,
      sparks: answer.embers, smoke: answer.smokeAmount,
      cracks: voice.rate / full.rate, 'size of cracks': (voice.snap + voice.pop) / (full.snap + full.pop), 'loudness of cracks': voice.gain * voice.rate / full.gain / full.rate, roar: voice.breath / full.breath,
    } });
  }
  return out;
}

function largest(run: ReturnType<typeof burn>, from = 0, to = Infinity): Record<string, [change: number, at: number]> {
  const most: Record<string, [number, number]> = {};
  for (let i = 1; i < run.length; i++) {
    const { t, faces } = run[i]!;
    if (t < from || t > to) continue;
    for (const [name, v] of Object.entries(faces)) {
      const by = Math.abs(v - (run[i - 1]!.faces[name] ?? 0));
      if (by >= (most[name]?.[0] ?? 0)) most[name] = [by, t / 1000];
    }
  }
  return most;
}

describe('one strength from its wood to its last coal', () => {
  it('no face of a fire changes by more than a small share in half a second, over a whole log and out', () => {
    const run = burn(LOG / 1000 + 6, (t) => 1 - t / LOG);
    const most = largest(run);
    console.info('Largest change in half a second', Object.fromEntries(Object.entries(most).map(([k, [by, at]]) => [k, `${(by * 100).toFixed(1)}% at ${at.toFixed(1)} s`])));
    for (const [name, [by, at]] of Object.entries(most)) expect(by, `${name} at ${at} s`).toBeLessThanOrEqual(STEP);
    const end = run.at(-1)!.faces as Record<string, number>;
    for (const name of ['strength', 'height', 'glow', 'light on the ground', 'sparks', 'cracks', 'roar']) expect(end[name], name).toBeCloseTo(0, 3);
  });

  it('a log laid on a low fire climbs over seconds, and what follows burns down as smoothly', () => {
    const at = 80_000;
    const wood = (t: number) => (t < at ? 1 : 2) - t / LOG;
    const run = burn(200, wood, at);
    const fed = (t: number) => run.find((r) => r.t >= t)!.faces as { height: number };
    expect(fed(at + 500).height - fed(at).height).toBeLessThan(0.15);
    expect(fed(at + FIRE_CATCH_MS + 500).height).toBe(1);
    for (const [name, [by, when]] of Object.entries(largest(run, at, at + 12_000))) expect(by, `${name} at ${when} s`).toBeLessThanOrEqual(name === 'cracks' || name === 'smoke' || name === 'sparks' ? 1 : 0.35);
    for (const [name, [by, when]] of Object.entries(largest(run, at + 12_000))) expect(by, `${name} at ${when} s`).toBeLessThanOrEqual(STEP);
  });
});

describe('the picture of the burn', () => {
  const { width, left, top, split } = LIVE_FLAME;
  const [sheetWidth, sheetHeight] = EFFECTS.campfire.frame;

  /** The flame's mean height and width and the charred share of the wood, over eight seconds at one amount of wood. */
  function seen(wood: number) {
    const outline = new FlameOutline(329);
    const rise = newFireRise();
    setFireWood(rise, wood, 0, true);
    let tall = 0, wide = 0, n = 0;
    for (let t = 1000; t < 9000; t += 1000 / 12) {
      outline.draw(t, { wild: 1, heat: 0.5, wind: 0, rain: 0, flare: 0, burnt: rise.shown.burnt, strength: fireStrength(wood) }, sheetWood, 0);
      tall += outline.seenTall;
      wide += outline.seenWide;
      n++;
    }
    return { tall: tall / n, wide: wide / n, bytes: outline.bytes };
  }

  it('falls with the wood by at most one art pixel for every two seconds of burning, with no step from logs to ash', () => {
    let last = seen(1);
    for (let wood = 0.98; wood > 0.005; wood -= 0.02) {
      const now = seen(wood);
      expect(Math.abs(now.tall - last.tall), `height at ${wood.toFixed(2)}`).toBeLessThanOrEqual(1.5);
      expect(Math.abs(now.wide - last.wide), `width at ${wood.toFixed(2)}`).toBeLessThanOrEqual(2.5);
      last = now;
    }
    expect(last.tall).toBeLessThan(3);
  });

  it('lays the wood it will burn: one log, then two across, with no flame colour in them', () => {
    const sheet = flameStills[0]!;
    const count = (n: number) => {
      const laid = laidCampfireLogs(sheet, n);
      let drawn = 0;
      for (let i = 0; i < laid.length; i += 4) {
        if (!laid[i + 3]) continue;
        drawn++;
        expect(laid[i]!, 'wood is no brighter than its cut end').toBeLessThanOrEqual(154);
        expect(Math.floor(i / 4 / sheetWidth)).toBeGreaterThanOrEqual(CAMPFIRE_SPLIT.row);
      }
      return drawn;
    };
    const one = count(1);
    expect(one).toBeGreaterThan(120);
    expect(count(2)).toBeGreaterThan(one * 1.5);
  });

  it('chars its logs from the middle outward, a little at a time, and ends as the burnt logs that lie on', () => {
    const cold = flameStills[0]!.slice();
    charCampfireLogs(cold);
    const outline = new FlameOutline(329);
    // a clear pixel has no colour
    const seenOf = (bytes: Uint8ClampedArray) => bytes.map((v, i) => (bytes[i | 3] ? v : 0));
    const wood = () => {
      const out = new Uint8ClampedArray(sheetWidth * (sheetHeight - CAMPFIRE_SPLIT.row) * 4);
      for (let y = CAMPFIRE_SPLIT.row; y < sheetHeight; y++) {
        const at = ((y + top) * width + left) * 4;
        out.set(seenOf(outline.bytes.subarray(at, at + sheetWidth * 4)), (y - CAMPFIRE_SPLIT.row) * sheetWidth * 4);
      }
      return out;
    };
    const at = (burnt: number, strength: number) => {
      outline.draw(5000, { wild: 1, heat: 0.5, wind: 0, rain: 0, flare: 0, burnt, strength }, sheetWood, 0);
      return wood();
    };
    const pixels = sheetWidth * (sheetHeight - CAMPFIRE_SPLIT.row);
    let last = at(0, 0.3);
    for (let burnt = 0.02; burnt <= 0.9; burnt += 0.02) {
      const now = at(burnt, 0.3);
      let changed = 0;
      for (let i = 0; i < pixels; i++) if ([0, 1, 2, 3].some((k) => now[i * 4 + k] !== last[i * 4 + k])) changed++;
      expect(changed / pixels, `at ${burnt.toFixed(2)}`).toBeLessThanOrEqual(0.12);
      last = now;
    }
    expect(at(1, 0)).toEqual(seenOf(cold.slice(CAMPFIRE_SPLIT.row * sheetWidth * 4)));
    expect(outline.bytes.subarray(0, split.row * width * 4).some(Boolean)).toBe(false);
  });
});
