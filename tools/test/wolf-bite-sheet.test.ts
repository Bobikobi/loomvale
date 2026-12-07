import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { describe, expect, test } from 'vitest';

import { BITE_EYE, BITE_REACH, CROUCH_MIN_MS, restBeside, sinkMs } from '../../game/src/bite-plan';
import { REPO_ROOT } from '../src/load.js';

/**
 * The wolf's leap bite (DECISIONS 2026-11-22): 13 frames on a 160 x 128 canvas, the stand 56 px in from the left, and the clip's
 * `root_dx` says how far the wolf has moved by its last frame. The world draws the stand at that shift when the clip ends, so the
 * sheet must hold what the data says: the first frame is the idle's stand shifted by the offset, and the last is the stand shifted
 * by the offset plus the root motion, with the wolf's paws on the ground line of both.
 */
const dir = join(REPO_ROOT, 'content', 'kit', 'core', 'creatures');
const read = (name: string): PNG => PNG.sync.read(readFileSync(join(dir, name)));
const box = (png: PNG, x0: number, w: number): { x0: number; x1: number; y1: number } => {
  let a = Infinity;
  let b = -1;
  let low = -1;
  for (let y = 0; y < png.height; y++) {
    for (let x = x0; x < x0 + w; x++) {
      if (png.data[(y * png.width + x) * 4 + 3]! > 0) {
        a = Math.min(a, x - x0);
        b = Math.max(b, x - x0);
        low = Math.max(low, y);
      }
    }
  }
  return { x0: a, x1: b, y1: low };
};

describe('the wolf bite sheet holds what its numbers say', () => {
  const bite = read('wolf_bite_left.png');
  const idle = read('wolf_idle_left.png');

  test('13 frames of 160 x 128', () => {
    expect([bite.width, bite.height]).toEqual([13 * 160, 128]);
  });

  test('the first frame is the idle\'s stand 56 px in, and the last is that stand moved by the root motion (-24)', () => {
    const stand = box(idle, 0, 128);
    const first = box(bite, 0, 160);
    const last = box(bite, 12 * 160, 160);
    // the nose and the paws are the stand's to the pixel; the tail tip is drawn a pixel or two differently from frame to frame
    expect(first.x0).toBe(stand.x0 + 56);
    expect(Math.abs(first.x1 - (stand.x1 + 56))).toBeLessThanOrEqual(2);
    expect(first.y1).toBe(stand.y1);
    expect(last.x0).toBe(stand.x0 + 56 - 24);
    expect(Math.abs(last.x1 - (stand.x1 + 56 - 24))).toBeLessThanOrEqual(2);
    expect(last.y1).toBe(stand.y1);
  });

  test('no frame is cut by the canvas edge', () => {
    for (let f = 0; f < 13; f++) {
      const b = box(bite, f * 160, 160);
      expect(b.x0, `frame ${f} left edge`).toBeGreaterThan(0);
      expect(b.x1, `frame ${f} right edge`).toBeLessThan(159);
    }
  });
});

/** The bite plan's numbers (game/src/bite-plan.ts) held against the pictures. */
describe('the reach and the eye on the sheet', () => {
  const png = read('wolf_bite_left.png');
  const px = (f: number, x: number, y: number) => {
    const i = ((y * png.width) + f * 160 + x) * 4;
    return [png.data[i]!, png.data[i + 1]!, png.data[i + 2]!, png.data[i + 3]!] as const;
  };

  test('the jaw tip at the contact frames is where the reach says, and the foot is at 110', () => {
    for (const f of [6, 7]) {
      let tip = 160;
      for (let y = 0; y < 128; y++) for (let x = 0; x < 160; x++) if (px(f, x, y)[3] > 128) tip = Math.min(tip, x);
      expect(110 - tip, `frame ${f}`).toBeGreaterThanOrEqual(BITE_REACH.tipSheetPx - 4);
      expect(110 - tip, `frame ${f}`).toBeLessThanOrEqual(BITE_REACH.tipSheetPx + 4);
    }
  });

  test('the red eye is where the table says in every frame, and not the open mouth under it', () => {
    BITE_EYE.forEach(([ex, ey], f) => {
      let n = 0;
      let sx = 0;
      let sy = 0;
      let top = Infinity;
      // rows from the top: the eye is the highest red there is, and the open jaws' red starts at least 4 rows under it
      for (let y = 0; y < 128; y++) for (let x = 0; x < 160; x++) {
        const [r, g, b, a] = px(f, x, y);
        if (a > 200 && r > 150 && g < 90 && b < 90 && r - g > 90 && y <= top + 3) { top = Math.min(top, y); n++; sx += x; sy += y; }
      }
      expect(n, `frame ${f}`).toBeGreaterThan(0);
      expect(Math.abs(sx / n - ex), `frame ${f} x`).toBeLessThan(1);
      expect(Math.abs(sy / n - ey), `frame ${f} y`).toBeLessThan(1);
    });
  });

  test('the rest beside the player puts the jaws a body half minus the overlap past their middle, and the landing outside their tile', () => {
    const base = 0.1875;
    const rest = restBeside(base);
    expect(rest - BITE_REACH.tipSheetPx * base).toBeCloseTo(BITE_REACH.bodyHalf - BITE_REACH.overlap, 9);
    // after the root motion (24 sheet px) the foot still stands outside the tile beside the player (half of 16)
    expect(rest - 24 * base).toBeGreaterThanOrEqual(8);
  });
});

/** The bands the bite's phases were fitted to on 07.12 (ms): a time outside its band reads as slow, or cannot be read at all. */
const BANDS = { tell: [67, 400], strike: [33, 300], recover: [133, 567] } as const;

describe('the bite\'s phase times, as the kit ships them', () => {
  const kit = JSON.parse(readFileSync(join(REPO_ROOT, 'content', 'kit', 'core', 'kit.json'), 'utf8')) as { kit: { sprites: Record<string, { creature_clip?: { phase_ms?: { tell: [number, number]; strike: number; recover: number } } }> } };
  const phases = kit.kit.sprites['creatures/wolf_bite_left']!.creature_clip!.phase_ms!;

  test('whole milliseconds, each inside its band', () => {
    const all = [...phases.tell, phases.strike, phases.recover];
    expect(all.every(Number.isInteger)).toBe(true);
    for (const t of phases.tell) expect(t).toBeGreaterThanOrEqual(BANDS.tell[0]);
    for (const t of phases.tell) expect(t).toBeLessThanOrEqual(BANDS.tell[1]);
    expect(phases.strike).toBeGreaterThanOrEqual(BANDS.strike[0]);
    expect(phases.strike).toBeLessThanOrEqual(BANDS.strike[1]);
    expect(phases.recover).toBeGreaterThanOrEqual(BANDS.recover[0]);
    expect(phases.recover).toBeLessThanOrEqual(BANDS.recover[1]);
    expect(phases.tell[0]).toBeLessThanOrEqual(phases.tell[1]);
  });

  test('the shortest tell still holds the crouch long enough to be seen', () => {
    expect(phases.tell[0] - sinkMs(phases)).toBeGreaterThanOrEqual(CROUCH_MIN_MS);
  });
});
