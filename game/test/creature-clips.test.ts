/**
 * #847: the drawn wolf. The kit names a wolf sheet per verb and view (`creature_clip`) and the old 16 px still names the wolf it
 * stands for (`still_of`); the world finds the sheet by the way the wolf faces and walks it while it moves. This reads the shipped
 * bundle, so the six sheets and their numbers are held here as the game gets them.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { type Bundle, hazardsOf } from '@game/kernel';
import { BACK_PX_S, ROOT_EASE_MS, WalkWatch, besideNow, besideStand, biteStand, easeBack, creatureClipFor, creatureFrame, creatureOf, creaturePoint, creatureSheets, creatureX, leapSide, rootHeld, rootShift, viewOfHeading, type CreatureSprites } from '../src/clips';
import { leapAt, restBeside, timingOf } from '../src/bite-plan';
import type { Dir } from '../src/input';
import { wildSheet } from '../src/wild-view';
import { readFileSync } from 'node:fs';
import { denHeading, wolfGlowShown } from '../src/predator';
import { loadBundle } from '../../tools/test/helpers/world';

let b: Bundle;
let sprites: CreatureSprites;
beforeAll(() => {
  b = loadBundle();
  sprites = b.sprites as CreatureSprites;
});

describe('the birds find a two-pose take-off and a four-pose wingbeat in the kit', () => {
  test.each([['sparrow', 75], ['crow', 100]] as const)('%s keeps the standing registration through all flight views', (bird, ms) => {
    const kind = `core/${bird}`;
    for (const dir of ['left', 'right', 'up', 'down'] as const) {
      const run = creatureClipFor(sprites, kind, 'run', dir);
      const stand = creatureClipFor(sprites, kind, 'idle', dir)!;
      expect(run).toMatchObject({ frames: 6, frame_ms: ms, lead: 2, anchor: stand.anchor, fit: stand.fit, flip: dir === 'right' });
      expect(Array.from({ length: 11 }, (_, i) => creatureFrame(i * ms, run!))).toEqual([0, 1, 2, 3, 4, 5, 2, 3, 4, 5, 2]);
      expect(wildSheet(sprites, kind, 'walk', 'WANDER', dir, false, run).found).toBe(run);
      expect(wildSheet(sprites, kind, 'walk', 'FLEE', dir, true)).toMatchObject({ verb: 'walk' });
    }
    const partial = Object.fromEntries(Object.entries(sprites).filter(([key]) => key !== `core/base-kit:creatures/${bird}_run_back`));
    const missing = creatureClipFor(partial, kind, 'run', 'up');
    expect(missing).toBeUndefined();
    expect(wildSheet(partial, kind, 'walk', 'FLEE', 'up', true, missing)).toMatchObject({ verb: 'walk', found: { view: 'back' } });
  });
});

describe('the wolf finds its sheet by its heading', () => {
  test('a heading is a facing: left, right (the left sheet flipped), up is the back and down the front', () => {
    expect(viewOfHeading([-1, 0])).toMatchObject({ dir: 'left', view: 'left', flip: false });
    expect(viewOfHeading([1, 0])).toMatchObject({ dir: 'right', view: 'left', flip: true });
    expect(viewOfHeading([0, -1])).toMatchObject({ dir: 'up', view: 'back', flip: false });
    expect(viewOfHeading([0, 1])).toMatchObject({ dir: 'down', view: 'front', flip: false });
  });

  test('a wolf with no heading keeps the way it faced, and with none before it has no view', () => {
    expect(viewOfHeading([0, 0], 'up')).toMatchObject({ dir: 'up', view: 'back' });
    expect(viewOfHeading([0, 0])).toBeUndefined();
  });

  test('the bank wolf, the camp wolf and the ruins wolf share one still, and it stands for core/wolf', () => {
    const stills = new Set(b.map.props.filter((p) => p.hazard?.kind === 'predator').map((p) => p.sprite));
    expect([...stills]).toEqual(['core/base-kit:props/hazard_wolf']);
    expect(creatureOf(sprites, 'core/base-kit:props/hazard_wolf')).toBe('core/wolf');
    expect(Object.keys(b.map.creatures?.kinds ?? {})).toContain('core/wolf');
    expect(hazardsOf(b).filter((h) => h.kind === 'predator').length).toBeGreaterThanOrEqual(3);
  });

  test('every verb and facing finds a sheet: six sheets of walk and idle, eight frames each, the left one for both sides (and the bite, below)', () => {
    expect(creatureSheets(sprites, 'core/wolf')).toHaveLength(7);
    const faces: [Dir, string, boolean][] = [['left', 'left', false], ['right', 'left', true], ['down', 'front', false], ['up', 'back', false]];
    for (const verb of ['walk', 'idle'] as const) {
      for (const [dir, view, flip] of faces) {
        const found = creatureClipFor(sprites, 'core/wolf', verb, dir);
        expect(found, `${verb} ${dir}`).toBeDefined();
        expect(found).toMatchObject({ view, flip, frames: 8, w: 128, h: 128, fit: 1 });
        expect(found!.key).toBe(`core/base-kit:creatures/wolf_${verb}_${view}`);
        expect(found!.frame_ms).toBe(verb === 'walk' ? 90 : 150);
        expect(found!.anchor[1]).toBeLessThan(128);
      }
    }
  });

  test('a creature with no sheet finds none, so its still stays', () => {
    expect(creatureClipFor(sprites, 'core/nonesuch', 'walk', 'left')).toBeUndefined();
    expect(creatureOf(sprites, 'core/base-kit:props/rubble')).toBeUndefined();
  });

  test('the eye is on the head the sheet names: from the side and the front, and from behind the middle top of the figure', () => {
    for (const dir of ['left', 'down', 'up'] as const) {
      const found = creatureClipFor(sprites, 'core/wolf', 'walk', dir)!;
      expect(found.head, dir).toBeDefined();
      expect(found.head![0]).toBeGreaterThan(0);
      expect(found.head![1]).toBeLessThan(found.anchor[1]);
    }
  });
});

describe('a wolf walks while it moves and stands when it stops', () => {
  test('still at first, walking the moment its drawn place moves, and standing again after the hold', () => {
    const w = new WalkWatch(250);
    expect(w.walking(0, [3, 4])).toBe(false);
    expect(w.walking(16, [3, 4])).toBe(false);
    expect(w.walking(32, [3.01, 4])).toBe(true);
    expect(w.walking(200, [3.01, 4])).toBe(true);
    expect(w.walking(283, [3.01, 4])).toBe(false);
  });

  test('a pause shorter than the hold (the turn at a corner) does not flicker to the idle', () => {
    const w = new WalkWatch(250);
    w.walking(0, [0, 0]);
    w.walking(10, [0.1, 0]);
    expect(w.walking(120, [0.1, 0])).toBe(true);
    expect(w.walking(130, [0.1, 0.1])).toBe(true);
  });
});

describe('the feet stay where the wolf stands, in every view and flipped', () => {
  test('the foot column of a sheet lands on the wolf tile whichever way the sheet is drawn', () => {
    for (const verb of ['walk', 'idle'] as const) {
      for (const dir of ['left', 'right', 'down', 'up'] as const) {
        const found = creatureClipFor(sprites, 'core/wolf', verb, dir)!;
        const scale = 0.25 * found.fit;
        const x = 100;
        const placed = creatureX(x, found, scale);
        // a sheet pixel's world x: the image's middle at `placed`, the pixel's distance from it mirrored when flipped
        const world = (px: number): number => placed + (found.flip ? -1 : 1) * (px - found.w / 2) * scale;
        expect(world(found.anchor[0])).toBeCloseTo(x, 9);
        const head = creaturePoint(x, 50, found, found.head!, scale);
        expect(head.x).toBeCloseTo(world(found.head![0]), 9);
        expect(head.y).toBeCloseTo(50 + (found.head![1] - found.anchor[1]) * scale, 9);
      }
    }
  });

  test('the left wolf faces left and its flip faces right: the head is on the other side of the feet', () => {
    const left = creatureClipFor(sprites, 'core/wolf', 'walk', 'left')!;
    const right = creatureClipFor(sprites, 'core/wolf', 'walk', 'right')!;
    const a = creaturePoint(0, 0, left, left.head!, 0.25).x;
    const c = creaturePoint(0, 0, right, right.head!, 0.25).x;
    expect(a).toBeLessThan(0);
    expect(c).toBeCloseTo(-a, 9);
  });
});

describe('where a wolf rests before a bite', () => {
  const T = 16;
  const rests = (dx: number, dy: number, heading: [number, number] = [0, 1]): [number, number] => {
    const [px, py] = biteStand(dx, dy, 19.7, 22, T, heading);
    return [dx + px, dy + py];
  };

  test('beside the player it rests far enough that the leap ends at the neighbour tile, never nearer', () => {
    const [x, y] = rests(16, 0);
    expect(x).toBeCloseTo(19.7, 9);
    expect(y).toBe(0);
    // from the left the same, mirrored
    expect(rests(-12, 3)[0]).toBeCloseTo(-19.7, 9);
    // after the root motion (4.5 px toward the player) and the head's reach (6.2) the head is still a tile's half off the middle
    expect(Math.abs(rests(16, 0)[0]) - 4.5 - 6.2).toBeGreaterThanOrEqual(T / 2);
  });

  test('above or below it rests a tile and the lunge off, so the lunge ends on the tile edge, never on the player\'s tile', () => {
    expect(rests(0, -16)).toEqual([0, -22]);
    expect(rests(3, 4)[1]).toBe(22);
    expect(Math.abs(rests(0, -16)[1]) - 6).toBeGreaterThanOrEqual(T);
  });

  test('a wolf on the player\'s own tile is pushed back the way it came', () => {
    expect(rests(0, 0, [0, 1])).toEqual([0, -22]);
    expect(rests(0, 0, [0, -1])).toEqual([0, 22]);
    expect(rests(0, 0, [-1, 0])[0]).toBeCloseTo(19.7, 9);
  });

  test('a wolf that already rests clear, or a tile off on the other axis, is left where it is', () => {
    expect(biteStand(30, 0, 19.7, 22, T, [1, 0])).toEqual([0, 0]);
    expect(biteStand(0, 30, 19.7, 22, T, [1, 0])).toEqual([0, 0]);
    expect(biteStand(16, 16, 19.7, 22, T, [1, 0])).toEqual([0, 0]);
    expect(biteStand(20, 0, 19.7, 22, T, [1, 0])).toEqual([0, 0]);
  });

  test('the push never moves the wolf toward the player, and is continuous: nearer is never rested nearer', () => {
    for (let d = 0.5; d < 40; d += 0.5) {
      const [px] = biteStand(d, 0, 19.7, 22, T, [1, 0]);
      expect(px).toBeGreaterThanOrEqual(0);
      expect(d + px).toBeGreaterThanOrEqual(19.7 - 1e-9);
    }
  });
});

describe('the roe in the shipped kit grazes, drinks and stands on guard', () => {
  test('graze and drink from the side and the front, alert in every view; from behind graze and drink keep the code dip', () => {
    for (const dir of ['left', 'right', 'down', 'up'] as const) expect(wildSheet(sprites, 'core/roe', 'alert', 'ALERT', dir), dir).toMatchObject({ verb: 'alert', dip: false });
    for (const dir of ['left', 'right', 'down'] as const) {
      expect(wildSheet(sprites, 'core/roe', 'lowered', 'GRAZE', dir), dir).toMatchObject({ verb: 'graze', dip: false });
      expect(wildSheet(sprites, 'core/roe', 'lowered', 'DRINK', dir), dir).toMatchObject({ verb: 'drink', dip: false });
    }
    for (const state of ['GRAZE', 'DRINK'] as const) expect(wildSheet(sprites, 'core/roe', 'lowered', state, 'up'), state).toMatchObject({ verb: 'idle', dip: true, found: { view: 'back' } });
  });

  test('only the side graze opens with a lead: three frames, once, before the loop', () => {
    const led = creatureSheets(sprites, 'core/roe').filter((k) => sprites[k]!.creature_clip!.lead !== undefined);
    expect(led).toEqual(['core/base-kit:creatures/roe_graze_left']);
    for (const dir of ['left', 'right'] as const) expect(wildSheet(sprites, 'core/roe', 'lowered', 'GRAZE', dir).found, dir).toMatchObject({ lead: 3, frames: 10 });
    expect(wildSheet(sprites, 'core/roe', 'lowered', 'GRAZE', 'down').found).toMatchObject({ lead: 0, frames: 8 });
  });
});

describe('the crow in the shipped kit pecks and listens', () => {
  const faces = [
    { dir: 'left', view: 'left', flip: false, lead: 2 },
    { dir: 'right', view: 'left', flip: true, lead: 2 },
    { dir: 'down', view: 'front', flip: false, lead: 2 },
    { dir: 'up', view: 'back', flip: false, lead: 0 },
  ] as const;

  test.each(faces.filter(({ view }) => view !== 'front'))('alert uses the drawn $view sheet when facing $dir', ({ dir, view, flip, lead }) => {
    expect(wildSheet(sprites, 'core/crow', 'alert', 'ALERT', dir)).toMatchObject({
      verb: 'alert', dip: false,
      found: { key: `core/base-kit:creatures/crow_alert_${view}`, view, flip, frames: 5, lead },
    });
  });

  test.each(faces.filter(({ view }) => view !== 'front'))('graze uses the drawn $view sheet when facing $dir', ({ dir, view, flip, lead }) => {
    expect(wildSheet(sprites, 'core/crow', 'lowered', 'GRAZE', dir)).toMatchObject({
      verb: 'graze', dip: false,
      found: { key: `core/base-kit:creatures/crow_graze_${view}`, view, flip, frames: 8, lead },
    });
  });

  test('front alert has no drawn sheet and stays on the front idle', () => {
    expect(wildSheet(sprites, 'core/crow', 'alert', 'ALERT', 'down')).toMatchObject({
      verb: 'idle', found: { key: 'core/base-kit:creatures/crow_idle_front', view: 'front' },
    });
  });

  test('front graze uses the lowered idle', () => {
    expect(wildSheet(sprites, 'core/crow', 'lowered', 'GRAZE', 'down')).toMatchObject({
      verb: 'idle', dip: true, found: { key: 'core/base-kit:creatures/crow_idle_front', view: 'front' },
    });
  });
});

describe('the wolf\'s bite is a leap with a root motion (DECISIONS 2026-11-22)', () => {
  test('one side sheet of 13 frames at 70 ms on a 160 px canvas, for both sides; the front and the back keep the code lunge', () => {
    const left = creatureClipFor(sprites, 'core/wolf', 'bite', 'left')!;
    const right = creatureClipFor(sprites, 'core/wolf', 'bite', 'right')!;
    expect(left).toMatchObject({ key: 'core/base-kit:creatures/wolf_bite_left', view: 'left', flip: false, frames: 13, frame_ms: 70, w: 160, h: 128, fit: 1, root_dx: -24 });
    expect(right).toMatchObject({ key: left.key, flip: true, root_dx: -24 });
    expect(creatureClipFor(sprites, 'core/wolf', 'bite', 'down')).toBeUndefined();
    expect(creatureClipFor(sprites, 'core/wolf', 'bite', 'up')).toBeUndefined();
    expect(creatureClipFor(sprites, 'core/wolf', 'walk', 'left')!.root_dx).toBe(0);
  });

  test('its first frame stands where the idle does: the same ground point and eye, 56 px in from the sheet\'s left', () => {
    const bite = creatureClipFor(sprites, 'core/wolf', 'bite', 'left')!;
    const idle = creatureClipFor(sprites, 'core/wolf', 'idle', 'left')!;
    expect(bite.anchor).toEqual([idle.anchor[0] + 56, idle.anchor[1]]);
    expect(bite.head).toEqual([idle.head![0] + 56, idle.head![1]]);
  });

  test('the root shift is the sheet\'s own pixels at its scale, toward the left of the sheet and mirrored for the flipped side', () => {
    expect(rootShift({ root_dx: -24, flip: false }, 0.25)).toBeCloseTo(-6, 9);
    expect(rootShift({ root_dx: -24, flip: true }, 0.25)).toBeCloseTo(6, 9);
    expect(rootShift({ root_dx: 0, flip: true }, 0.25)).toBeCloseTo(0, 9);
  });

  test('the wolf leaps to the side the player is on, and keeps the code lunge for a player above, below or under it', () => {
    expect(leapSide(-16, 0)).toBe('left');
    expect(leapSide(16, 3)).toBe('right');
    expect(leapSide(2, -16)).toBeUndefined();
    expect(leapSide(0, 16)).toBeUndefined();
    expect(leapSide(0, 0)).toBeUndefined();
  });

  test('on each of the four diagonals the bite is the side view the wolf\'s heading shows, and its contact place is beside her on the row of her soles', () => {
    const T = 16;
    const rest = restBeside(0.25 * (50 / 67));
    // how far the soles are drawn under the point (wolf-foot-line.test.ts reads it off the sheets)
    const soles = 3.25;
    for (const [dx, dy] of [[-T, -T], [T, -T], [-T, T], [T, T]] as const) {
      // `dx`, `dy`: the wolf's feet minus hers, so she is the other way
      const seen = viewOfHeading(denHeading([dx / T, dy / T], 'down', [0, 0]))!.dir;
      expect(leapSide(-dx, -dy), `${dx},${dy}`).toBe(seen);
      expect(besideNow(dy, T, true, false)).toBe(true);
      const [px, py] = besideStand(dx, dy, rest, T, [0, 0], soles);
      expect(dx + px).toBeCloseTo(Math.sign(dx) * rest, 9);
      expect(dy + py).toBeCloseTo(soles, 9);
      // it is there before the paws leave the ground: the way at the wolf's own speed against the shortest crouch
      const tell = timingOf(creatureClipFor(sprites, 'core/wolf', 'bite', 'left')!).tell[0];
      expect((Math.hypot(px, py) / BACK_PX_S) * 1000).toBeLessThan(tell);
    }
    // more above or below than beside: the code's snap, a tile off as before
    expect(leapSide(-T, -T - 1)).toBeUndefined();
    expect(besideNow(T, T, false, true)).toBe(false);
    // in a leap it has begun from their side, a px of theirs toward it on the diagonal does not let go of their row; two tiles off do
    expect(leapSide(-(T - 1), -T)).toBeUndefined();
    expect(besideNow(T, T, false, true, true)).toBe(true);
    expect(besideNow(T, T, false, false, true)).toBe(false);
    expect(besideNow(2 * T, T, false, true, true)).toBe(false);
  });

  test('the shift holds while the wolf stands and eases out over the ease time once it walks', () => {
    expect(rootHeld(0)).toBe(1);
    expect(rootHeld(ROOT_EASE_MS / 2)).toBeCloseTo(0.5, 9);
    expect(rootHeld(ROOT_EASE_MS)).toBe(0);
    expect(rootHeld(ROOT_EASE_MS * 3)).toBe(0);
  });
});

describe('the wolf goes to a new resting place, it does not jump there', () => {
  test('a step is at most its speed, along the line, and ends on the place', () => {
    // a frame of 25 ms: a 20 px change of place is taken a step at a time
    const step = (BACK_PX_S * 25) / 1000;
    let at: [number, number] = [0, 0];
    let frames = 0;
    while (at[1] !== -20) {
      const next = easeBack(at, [0, -20], 25);
      expect(Math.hypot(next[0] - at[0], next[1] - at[1])).toBeLessThanOrEqual(step + 1e-9);
      at = next;
      frames++;
    }
    expect(frames).toBe(Math.ceil(20 / step));
    expect(easeBack([3, 4], [3, 4], 25)).toEqual([3, 4]);
  });
});

describe('the wolf\'s eye glow stays off for the whole leap', () => {
  test('no glow sample from the crouch to the last frame; it is back the moment the clip is over, and only while awake', () => {
    const bite = creatureClipFor(sprites, 'core/wolf', 'bite', 'left')!;
    const timing = timingOf(bite);
    const over = timing.tell[0] + timing.strike + timing.recover;
    for (let ms = 0; ms < over + 200; ms += 8) {
      const leaping = leapAt(ms, timing.tell[0], timing, 0, bite.frames) < bite.frames;
      expect(wolfGlowShown(true, leaping), `${ms} ms`).toBe(ms >= over);
    }
    expect(Math.floor(leapAt(over - 1, timing.tell[0], timing, 0, bite.frames))).toBe(bite.frames - 1);
    expect(wolfGlowShown(false, false)).toBe(false);
  });

  test('both places that switch the glow ask the same rule: the world never sets the glow from `awake` alone', () => {
    const src = readFileSync(new URL('../src/scenes/wolves.ts', import.meta.url), 'utf8');
    // the 16 px still's glow (placed by its `eyes`, no sheet and no leap) is the one that may follow `awake` alone
    expect(src).not.toMatch(/halo\?\.setVisible\(awake\)/);
    expect(src).not.toMatch(/head\.[xy]\)[^;\n]*setVisible\(awake\)/);
    expect(src.match(/wolfGlowShown\(/g)?.length).toBeGreaterThanOrEqual(2);
    // and the pass that does not know where the eye is never lights a drawn wolf
    expect(src).toMatch(/if \(h\.art && !lit\) h\.gaze\?\.setVisible\(false\);/);
  });
});
