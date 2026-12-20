import { describe, expect, it } from 'vitest';
import { townPersonFactor } from '../../tools/src/kit/object-sizes';
import { ALONE, FRAME_MS, TURN, aliveWith, newMind, personOf, sheetPath, step, viewToward, PEOPLE, type Look, type Sheets, type View } from '../src/townsfolk';

/** A kit that holds the named sheets (`idle_front`, `shift_front` ...), each of `frames` frames. */
const kit = (names: string[], frames = 10): Sheets => ({
  has: (move, view) => names.includes(`${move}_${view}`),
  frames: (move, view) => (names.includes(`${move}_${view}`) ? frames : 0),
});
const FULL = kit(['idle_front', 'idle_left', 'idle_back', 'shift_front', 'beard_front', 'sky_front']);
const MARU = PEOPLE['chars/elder']!;
const look = (over: Partial<Look> = {}): Look => ({ now: 0, dx: 20, dy: 20, spokenAt: undefined, motion: true, sheets: FULL, ...over });

describe('who is a person with sheets of their own', () => {
  it('names Maru by the elder\'s sprite and Pell by the trader\'s, with or without the pack prefix', () => {
    expect(personOf('core/base-kit:chars/elder')?.person).toBe('maru');
    expect(personOf('chars/trader')?.person).toBe('pell');
    expect(personOf('core/base-kit:chars/player_idle_down')).toBeUndefined();
  });
  it('reads the sheets by person, move and view', () => {
    expect(sheetPath('maru', 'idle', 'left')).toBe('chars/maru_idle_left');
    expect(sheetPath('pell', 'show', 'front')).toBe('chars/pell_show_front');
  });
  it('is alive only where the idle front sheet is in the kit: until the pictures land the still stays', () => {
    expect(aliveWith(kit([]))).toBe(false);
    expect(aliveWith(kit(['idle_left']))).toBe(false);
    expect(aliveWith(kit(['idle_front']))).toBe(true);
  });
});

describe('the state choice: idle, turn, action', () => {
  it('idles from the front while the player is far, the frame following the clock', () => {
    const m = newMind('maru', 0);
    step(MARU, m, look({ now: 3 * FRAME_MS + 5 }));
    expect([m.move, m.view, m.flip, m.frame, m.near]).toEqual(['idle', 'front', false, 3, false]);
  });
  it('turns to the player who comes near: west is the left sheet, east the same sheet flipped, north the back', () => {
    const at = (dx: number, dy: number, from?: [View, boolean]) => {
      const m = newMind('maru', 0);
      if (from) [m.view, m.flip] = from;
      step(MARU, m, look({ dx, dy }));
      step(MARU, m, look({ dx, dy, now: TURN.delay }));
      return [m.view, m.flip, m.near];
    };
    expect(at(-2, 0.2)).toEqual(['left', false, true]);
    expect(at(2, 0.2)).toEqual(['left', true, true]);
    expect(at(0.1, -2)).toEqual(['back', false, true]);
    expect(at(0.1, 2)).toEqual(['front', false, true]);
  });
  it('keeps its facing on the diagonal and looks on until the player is past the leaving distance', () => {
    expect(viewToward(1.2, 1.0, 'left', false).view).toBe('left');
    expect(viewToward(1.2, 1.0, 'front', false).view).toBe('front');
    const m = newMind('maru', 0);
    step(MARU, m, look({ dx: -(TURN.near - 0.1), dy: 0 }));
    step(MARU, m, look({ dx: -(TURN.near - 0.1), dy: 0, now: TURN.delay }));
    expect([m.near, m.view]).toEqual([true, 'left']);
    step(MARU, m, look({ dx: -(TURN.near + 0.5), dy: 0, now: TURN.delay + 33 }));
    expect([m.near, m.view]).toEqual([true, 'left']);
    step(MARU, m, look({ dx: -(TURN.leave + 0.5), dy: 0, now: TURN.delay + 66 }));
    expect([m.near, m.view]).toEqual([false, 'front']);
  });
  it('turns only after the player has stood still near it for TURN.delay (150-300 ms), and not at all for one who walks past', () => {
    expect(TURN.delay).toBeGreaterThanOrEqual(150);
    expect(TURN.delay).toBeLessThanOrEqual(300);
    // the player stops 2 tiles west: nothing before the delay, the turn on it
    const m = newMind('maru', 0);
    step(MARU, m, look({ now: 0, dx: -2, dy: 0 }));
    step(MARU, m, look({ now: TURN.delay - 33, dx: -2, dy: 0 }));
    expect([m.near, m.view]).toEqual([true, 'front']);
    step(MARU, m, look({ now: TURN.delay, dx: -2, dy: 0 }));
    expect(m.view).toBe('left');
    // a player who walks by at a walking pace (0.1 tile a tick) through the near range turns nobody
    const w = newMind('maru', 0);
    let sawNear = false;
    for (let i = 0; i < 100; i++) {
      step(MARU, w, look({ now: i * 33, dx: -5 + i * 0.1, dy: 1 }));
      sawNear ||= w.near;
      expect(w.view).toBe('front');
    }
    expect(sawNear).toBe(true);
  });
  it('falls back to the front where a view\'s sheet is not in the kit', () => {
    const m = newMind('maru', 0);
    step(MARU, m, look({ dx: -2, dy: 0, sheets: kit(['idle_front']) }));
    expect([m.view, m.flip]).toEqual(['front', false]);
  });
  it('plays an action when spoken to, once from its first frame, facing the front, then returns to the idle', () => {
    const m = newMind('maru', 0);
    step(MARU, m, look({ now: 1000, dx: -2, dy: 0, spokenAt: 1000 }));
    expect([m.action, m.view, m.move, m.frame]).toEqual(['shift', 'front', 'shift', 0]);
    step(MARU, m, look({ now: 1000 + 2 * FRAME_MS, dx: -2, dy: 0, spokenAt: 1000 }));
    expect([m.action, m.frame]).toEqual(['shift', 2]);
    step(MARU, m, look({ now: 1000 + 10 * FRAME_MS, dx: -2, dy: 0, spokenAt: 1000 }));
    expect([m.action, m.move, m.view]).toEqual([null, 'idle', 'left']);
  });
  it('answers each word once: the same word does not start a second action, a newer one does', () => {
    const m = newMind('maru', 0);
    step(MARU, m, look({ now: 1000, spokenAt: 1000 }));
    step(MARU, m, look({ now: 1000 + 10 * FRAME_MS, spokenAt: 1000 }));
    expect(m.action).toBeNull();
    step(MARU, m, look({ now: 9000, spokenAt: 9000 }));
    expect(m.action).toBe('beard');
  });
  it('plays an action now and then when alone, the first within ALONE.first + ALONE.spread, the next 14 to 30 s on, and none while the player stands near', () => {
    const m = newMind('pell', 0);
    expect(m.nextAlone).toBeGreaterThanOrEqual(ALONE.first);
    expect(m.nextAlone).toBeLessThan(ALONE.first + ALONE.spread);
    step(MARU, m, look({ now: m.nextAlone - 1 }));
    expect(m.action).toBeNull();
    const due = m.nextAlone;
    step(MARU, m, look({ now: due }));
    expect(m.action).toBe('shift');
    expect(m.nextAlone - due).toBeGreaterThanOrEqual(ALONE.min);
    expect(m.nextAlone - due).toBeLessThan(ALONE.min + ALONE.spread);
    const n = newMind('pell', 0);
    step(MARU, n, look({ now: n.nextAlone + 1, dx: 1, dy: 1 }));
    expect(n.action).toBeNull();
    expect(n.nextAlone).toBeGreaterThanOrEqual(ALONE.first + 1 + ALONE.after);
  });
  it('rotates through the actions the kit holds and skips one it does not', () => {
    const m = newMind('maru', 0);
    const sheets = kit(['idle_front', 'beard_front', 'sky_front']);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      step(MARU, m, look({ now: m.nextAlone, sheets }));
      seen.push(m.action ?? '-');
      m.action = null;
    }
    expect(seen).toEqual(['beard', 'sky', 'beard', 'sky']);
  });
  it('plays no action where the kit holds none, and stays on the idle', () => {
    const m = newMind('maru', 0);
    step(MARU, m, look({ now: m.nextAlone, spokenAt: 5, sheets: kit(['idle_front']) }));
    expect([m.action, m.move]).toEqual([null, 'idle']);
  });
  it('under reduced motion turns but stands on the first frame and plays nothing of its own', () => {
    const m = newMind('maru', 0);
    step(MARU, m, look({ now: m.nextAlone, dx: -2, dy: 0, spokenAt: 9, motion: false }));
    step(MARU, m, look({ now: m.nextAlone + 500, dx: -2, dy: 0, spokenAt: 9, motion: false }));
    expect([m.action, m.view, m.frame]).toEqual([null, 'left', 0]);
  });
});

describe('the height of the sheets', () => {
  it('gives every sheet of a person one factor, standing Maru at the elder\'s 45.8 art px and Pell at 48.8 over their idle rows', () => {
    expect(townPersonFactor('chars/maru_idle_front')).toBe(townPersonFactor('chars/maru_sky_front'));
    expect(townPersonFactor('chars/maru_idle_front')! * 65).toBeCloseTo(45.771, 2);
    expect(townPersonFactor('chars/pell_show_front')! * 66).toBeCloseTo(48.8, 1);
    expect(townPersonFactor('chars/elder')).toBeUndefined();
    expect(townPersonFactor('chars/human_idle_left')).toBeUndefined();
  });
});
