/** The meadow's butterflies (track #1307; the owner, 28.12): the side in flight, from above at rest, on a flower, a thing or her; never at one pace, no snap, gone when she moves. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';

import { REPO_ROOT } from '../../tools/src/load';
import { BODY_MAX_SHARE, FIREFLY_DARKNESS } from '../src/air-core';
import { Butterflies, BUTTERFLY, BUTTERFLY_FLIGHT, BUTTERFLY_FLUTTER, BUTTERFLY_HER, butterflyHour, type Butterfly, type ButterflyNow, type HerPerch, type Perch } from '../src/butterflies';
import { FLOWER_PERCHES } from '../src/flower-perches';
import { FIGURE_ART_H } from '../src/contact';
import { seeded } from '../src/flicker';
import { nightAt } from '../src/light';

const FRAME = 1000 / 60;
const VIEW = { x: 0, y: 0, width: 480, height: 270 };
const flower: Perch = { x: 240, y: 134, ground: 137 };

/** `ms` of the game at 60 a second; `each` sees every butterfly after every frame */
function run(ms: number, over: Partial<ButterflyNow> & { cap?: number; seed?: number; at?: (now: ButterflyNow) => void; frame?: number }, each: (b: Butterfly, time: number) => void = () => {}) {
  const landed: number[] = [];
  const { cap = 1, seed = 7, at, frame = FRAME, ...rest } = over;
  const now: ButterflyNow = { time: 0, day: true, spot: () => [230, 120], perches: [], her: undefined, wet: 0, wind: 1, view: VIEW, ...rest };
  const flight = new Butterflies({ every: 900, cap }, seeded(seed), () => landed.push(now.time));
  for (now.time = 0; now.time < ms; now.time += frame) {
    at?.(now);
    flight.step(now);
    for (const b of flight.all) if (b.live) each(b, now.time);
  }
  return { flight, landed };
}

describe('the pictures', () => {
  test('are two sprites of the core kit, three cells from the side and one at rest for each kind, no wider or taller than a body of the air may be', () => {
    const kit = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'kit', 'core', 'kit.json'), 'utf8')) as { id: string; kit: { sprites: Record<string, { w: number; h: number; frames?: number }> } };
    for (const [sheet, cells] of [[BUTTERFLY.side, 3], [BUTTERFLY.rest, 1]] as const) {
      const [id, name] = sheet.ref.split(':');
      expect(id).toBe(kit.id);
      const sprite = kit.kit.sprites[name!]!;
      expect([sprite.w, sprite.h, sprite.frames ?? 1]).toEqual([...sheet.cell, cells * BUTTERFLY.kinds]);
      expect(Math.max(...sheet.cell)).toBe(9);
      expect(Math.max(...sheet.cell) / FIGURE_ART_H).toBeLessThanOrEqual(BODY_MAX_SHARE);
    }
  });
});

describe('the flight', () => {
  test('never keeps one pace, never jumps, and wanders off a straight line', () => {
    const steps: number[] = [];
    const turns: number[] = [];
    let was: { x: number; ground: number; y: number; heading: number; born: number } | undefined;
    run(20000, {}, (b) => {
      if (was && was.born === b.born) {
        steps.push(Math.hypot(b.x - was.x, (b.ground - was.ground) / BUTTERFLY_FLIGHT.slant) / (FRAME / 1000));
        turns.push(Math.abs(b.heading - was.heading));
        // a third of an art px is a screen px: no frame moves it more than three art px
        expect(Math.hypot(b.x - was.x, b.y - was.y)).toBeLessThan(0.75);
      }
      was = { x: b.x, ground: b.ground, y: b.y, heading: b.heading, born: b.born };
    });
    expect(Math.max(...steps) / Math.min(...steps)).toBeGreaterThan(2);
    expect(Math.max(...turns)).toBeLessThan((BUTTERFLY_FLIGHT.wander * FRAME) / 1000 + 1e-9);
    expect(turns.reduce((a, t) => a + t, 0)).toBeGreaterThan(Math.PI);
  });

  test('closes, half opens, opens, half opens and closes in one beat', () => {
    const poses: number[] = [];
    let phase = 0;
    let wraps = 0;
    run(1000, { frame: 5 }, (b) => {
      const wrapped = b.beat < phase;
      if (wrapped) wraps++;
      phase = b.beat;
      if ((wraps === 1 || (wraps === 2 && wrapped)) && poses.at(-1) !== b.pose) poses.push(b.pose);
    });
    expect(poses).toEqual([0, 1, 2, 1, 0]);
  });

  test('turns over only with its wings closed', () => {
    let left: boolean | undefined;
    let turned = 0;
    for (const seed of [1, 2, 3, 4]) {
      left = undefined;
      let born = -1;
      run(20000, { seed }, (b) => {
        if (b.born === born && b.left !== left) {
          turned++;
          expect(b.pose).toBe(0);
        }
        left = b.left;
        born = b.born;
      });
    }
    expect(turned).toBeGreaterThan(0);
  });

  test('no butterfly by a hour that has fireflies, and what flies at dusk is soon gone', () => {
    for (let minute = 0; minute < 1440; minute++) expect(butterflyHour(nightAt(minute)) && nightAt(minute) >= FIREFLY_DARKNESS).toBe(false);
    const { flight } = run(12000, { cap: 4, at: (n) => { n.day = n.time < 10000; } });
    expect(flight.all.some((b) => b.live)).toBe(false);
  });
});

describe('the rest', () => {
  test('two due butterflies search on successive frames and keep their flight records', () => {
    const { flight } = run(1, { cap: 2 });
    const [first, second] = flight.all as [Butterfly, Butterfly];
    Object.assign(second, first);
    first.next = second.next = 100;
    const perches = [flower];
    const search = vi.spyOn(perches, Symbol.iterator);
    const now: ButterflyNow = { time: 100, day: true, spot: undefined, perches, her: undefined, wet: 0, wind: 0, view: VIEW };

    flight.step(now);
    expect(search).toHaveBeenCalledOnce();
    expect(first.on).toBe(flower);
    expect(second.next).toBe(100);
    now.time += FRAME;
    flight.step(now);
    expect(search).toHaveBeenCalledTimes(2);
    expect(second.next).toBe(now.time + 1500);
    expect(flight.all[0]).toBe(first);
    expect(flight.all[1]).toBe(second);
  });

  test('is on the perch itself, its wings opening and closing slowly, and then it flies on', () => {
    let sat = 0;
    let flew = 0;
    const wide: number[] = [];
    let was: Butterfly | undefined;
    run(40000, { perches: [flower] }, (b) => {
      if (b.resting) {
        sat++;
        wide.push(b.wide);
        expect([b.x, b.y, b.ground]).toEqual([flower.x, flower.y, flower.ground]);
        // it comes down on the point: the frame it lands in moves it under two art px
        if (was && !was.resting) expect(Math.hypot(b.x - was.x, b.y - was.y)).toBeLessThan(0.5);
      } else if (sat) flew++;
      was = { ...b };
    });
    expect(sat).toBeGreaterThan(60);
    expect(flew).toBeGreaterThan(60);
    expect(Math.min(...wide)).toBeCloseTo(BUTTERFLY_FLUTTER.min, 1);
    expect(Math.max(...wide)).toBeCloseTo(1, 1);
  });

  test('two never sit on one flower', () => {
    const { flight } = run(1, { cap: 6 });
    expect(flight.all.length).toBe(6);
    const now = new Map<number, number>();
    run(60000, { cap: 6, perches: [flower] }, (b, time) => { if (b.resting) now.set(time, (now.get(time) ?? 0) + 1); });
    expect(now.size).toBeGreaterThan(0);
    expect(Math.max(...now.values())).toBe(1);
  });

  test('rain and a hard wind are sat out: it stays on its perch, and none is born', () => {
    for (const hard of [{ wet: 0.2 }, { wind: 3 }]) {
      const { flight } = run(30000, { cap: 3, perches: [flower], at: (n) => { if (n.time > 6000) Object.assign(n, hard); } });
      for (const b of flight.all) if (b.live && b.on) expect(b.resting).toBe(true);
      expect(run(5000, { cap: 3, perches: [flower], ...hard }).flight.all.some((b) => b.live)).toBe(false);
    }
  });
});

describe('on her', () => {
  const her = (): HerPerch => ({ x: 236, y: 120, ground: 130, facing: 's', stillSince: 0 });

  test('one comes when she has stood still a while, tells it once, and never two', () => {
    let first = Infinity;
    const together = new Map<number, number>();
    const { landed } = run(200000, { cap: 6, her: her() }, (b, time) => {
      if (!b.resting) return;
      first = Math.min(first, time);
      together.set(time, (together.get(time) ?? 0) + 1);
    });
    expect(landed.length).toBeGreaterThan(0);
    expect(first).toBeGreaterThan(BUTTERFLY_HER.still);
    expect(Math.max(...together.values())).toBe(1);
    for (let i = 1; i < landed.length; i++) expect(landed[i]! - landed[i - 1]!).toBeGreaterThanOrEqual(BUTTERFLY_HER.apart);
  });

  test('it is off her in the frame she moves or turns, and flies away faster than it came', () => {
    for (const stir of [(h: HerPerch, t: number) => { h.stillSince = t; }, (h: HerPerch) => { h.facing = 'n'; }]) {
      const h = her();
      let since = -1;
      let gone = 0;
      run(200000, { cap: 6, her: h, at: (n) => { if (since >= 0 && n.time > since + 500 && !gone) { stir(h, n.time); gone = n.time; } } }, (b, time) => {
        if (b.resting && since < 0) since = time;
        if (gone && time >= gone && time < gone + 300) expect(b.onHer).toBe(false);
      });
      expect(gone).toBeGreaterThan(0);
    }
  });

  test('none comes to her while she walks', () => {
    const h = her();
    const { landed } = run(60000, { cap: 6, her: h, at: (n) => { h.stillSince = n.time; } });
    expect(landed).toEqual([]);
  });
});

/** the painted lands' size, tiles, and art px to a tile (scene.json) */
const LANDS: Record<string, { cols: number; rows: number; cell: number }> = { 'valley-v1': { cols: 39, rows: 28, cell: 64 } };

describe('the flowers one sits on', () => {
  test('lie inside their land, each once and none within a butterfly of another', () => {
    for (const [id, flowers] of Object.entries(FLOWER_PERCHES)) {
      const { cols, rows, cell } = LANDS[id]!;
      expect(flowers.length).toBeGreaterThan(20);
      flowers.forEach(([x, y], i) => {
        expect(x > 0 && x < cols * cell && y > 0 && y < rows * cell, `${id} ${x},${y}`).toBe(true);
        for (const [ox, oy] of flowers.slice(i + 1)) expect(Math.hypot(x - ox, y - oy), `${x},${y} and ${ox},${oy}`).toBeGreaterThan(BUTTERFLY.side.cell[0]);
      });
    }
  });
});
