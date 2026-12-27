/** The watch over the recordings (docs/design/SOUND.md 1.6): what the ear said of each take when `measure-takes.ts` read its file, held to the bars that hold a sound made by code, and one more: no tone goes on under a take. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

import { OWL_CALLS } from '../../src/audio/nature-schedule';
import { RECORDED, VOICES } from '../../src/audio/recorded';
import type { TakeSet } from '../../src/audio/takes';
import { BARS, drone, type Heard, verdict } from './ear';

interface Take extends Omit<Heard, 'end' | 'life'> { from: number; peak: number; life: number | null; drone?: { hz: number; under: number } }
type Measured = Record<string, { sha256: string; bytes: number; takes: Take[] }>;

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const MEASURED = JSON.parse(readFileSync(at('./takes.json'), 'utf8')) as Measured;
const ALL: Record<string, TakeSet> = { ...RECORDED, ...VOICES };

/** Sounds that are one held note by nature, each with its reason. The name frees them of the two marks for a tone, and of no other. */
const HELD: Readonly<Record<string, string>> = {
  howl: 'a howl is one long note, near 1 kHz: the second take reads as a hum at 999 Hz; the owner approved it by ear on 26.12',
  growl: 'a rolling growl is one low tone from its start to its end; the owner picked it by ear on 26.12 (record chat:2026-12-26:f685bde93f)',
  snarl: 'the fifth take rolls on one low tone near 240 Hz as the growl does; the owner approved it by ear on 26.12 (record chat:2026-12-26:f685bde93f)',
};
/** Sounds that live in the band called harsh, each with its reason. The name frees them of that mark, and of no other. */
const SHARP: Readonly<Record<string, string>> = {
  sparrow: 'small quiet chirps lie between 2 and 5 kHz whole; the owner refused the loud ones and approved these by ear on 26.12 (record chat:2026-12-26:20d87f8302)',
};

/** What is wrong with a take, or nothing. */
function wrong(id: string, take: Take): string | undefined {
  const held = id in HELD;
  const { mark, why } = verdict({ ...take, life: take.life ?? Infinity, end: 0, hums: held ? [] : take.hums, ...(id in SHARP && { harsh: 0 }) });
  if (mark !== 'GOOD') return `${mark}: ${why}`;
  if (!held && take.drone && take.drone.under > BARS.drone) return `DRONE: ${take.drone.hz} Hz never falls under ${take.drone.under} dB`;
  return undefined;
}

test('each recording was measured as it is now', () => {
  expect(Object.keys(MEASURED).sort()).toEqual(Object.keys(ALL).sort());
  for (const [id, { file, takes }] of Object.entries(ALL)) {
    const now = createHash('sha256').update(readFileSync(at(`../../public/${file}`))).digest('hex');
    expect(MEASURED[id]!.sha256, `${file} changed: run game/test/audio/measure-takes.ts`).toBe(now);
    expect(MEASURED[id]!.takes.map(({ from }) => from), `the takes of ${id} moved: run game/test/audio/measure-takes.ts`).toEqual(takes.map(([from]) => from));
  }
});

test('no take hums, drones, goes on as still noise or is harsh, but those let in by name', () => {
  const bad = Object.entries(MEASURED).flatMap(([id, { takes }]) => takes.flatMap((take) => { const why = wrong(id, take); return why ? [`${id} at ${take.from} s: ${why}`] : []; }));
  expect(bad).toEqual([]);
  // a name in the list that no longer needs it comes off
  for (const id of Object.keys({ ...HELD, ...SHARP })) expect(MEASURED[id]!.takes.some((take) => wrong('another', take)), id).toBe(true);
});

test('the same howl, growl and snarl under any other name are refused', () => {
  for (const id of Object.keys(HELD)) {
    const take = MEASURED[id]!.takes.find((t) => wrong('another', t))!;
    expect(wrong(id, take)).toBeUndefined();
    expect(wrong('owl', take)).toMatch(/hums|DRONE/);
  }
  // the name frees a held note only: a howl that is harsh noise is refused as well
  expect(wrong('howl', { ...MEASURED.howl!.takes[0]!, harsh: 0.9, noise: 0.8, loud: -10 })).toMatch(/HARSH/);
});

test('the same chirp under any other name is refused, and its own name frees it of that mark alone', () => {
  const chirp = MEASURED.sparrow!.takes[0]!;
  expect(wrong('crow', chirp)).toMatch(/HARSH/);
  expect(wrong('sparrow', chirp)).toBeUndefined();
  expect(wrong('sparrow', { ...chirp, steady: 2, noise: 0.9, life: 1 })).toMatch(/NOISE/);
});

test('a tone that never stops under a call is found, and a call that falls silent has none', () => {
  const rate = 44_100;
  // three calls of 0.3 s, a second apart, over a soft hiss; the refused frog take had such a tone at 410 Hz, 22 dB under it
  const calls = (tone: number) => {
    let x = 7;
    return Float32Array.from({ length: rate * 3 }, (_, i) => {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      const t = i / rate;
      return (t % 1 < 0.3 ? 0.4 * Math.sin(2 * Math.PI * 1_300 * t) : 0) + 0.002 * (x / 2 ** 31 - 1) + tone * Math.sin(2 * Math.PI * 410 * t);
    });
  };
  const bad = drone(calls(0.03), rate)!;
  expect(Math.abs(bad.hz - 410)).toBeLessThan(8);
  expect(bad.under).toBeGreaterThan(BARS.drone);
  expect(drone(calls(0), rate)?.under ?? -99).toBeLessThan(BARS.drone);
});

test('beside her the frogs are as loud as the crickets, and under the owl', () => {
  const loud = (id: 'frog' | 'cricket' | 'owl', level = 1) => Math.max(...MEASURED[id]!.takes.map((t) => t.loud)) + 20 * Math.log10(VOICES[id]!.gain * level);
  expect(Math.abs(loud('frog') - loud('cricket'))).toBeLessThan(2);
  expect(loud('frog')).toBeLessThan(loud('owl', OWL_CALLS.level) - 6);
});
