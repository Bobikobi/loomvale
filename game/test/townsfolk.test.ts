import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { factorOf } from '../../tools/src/kit/cast-scale';
import { TOWN_PEOPLE, townPersonFactor } from '../../tools/src/kit/object-sizes';
import { readPng } from '../../tools/src/pngcache';
import { TOWN_PERSON_HANDLES } from '../src/contact';
import * as townsfolk from '../src/townsfolk';
import { ALONE, FRAME_MS, THUNDER, TURN, aliveWith, newMind, personOf, sheetPath, step, viewToward, PEOPLE, type Look, type Mind, type Sheets, type View } from '../src/townsfolk';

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
    expect(sheetPath('maru', 'shift', 'front')).toBe('chars/maru_shift_front');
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

describe('Pell behind the counter', () => {
  const PELL = PEOPLE['chars/trader']!;
  const chars = join(__dirname, '../../content/kit/core/chars');
  const views: View[] = ['front', 'left', 'back'];
  const frames = (view: View): number => readPng(join(chars, `pell_idle_${view}.png`)).width / 128;
  const SHOP: Sheets = { has: (move) => move === 'idle', frames: (move, view) => (move === 'idle' ? frames(view) : 0) };
  it('is alive on the sheets the kit holds, looks at a customer before the counter and at one by its end', () => {
    expect(aliveWith(SHOP)).toBe(true);
    const at = (dx: number, dy: number): [View, boolean] => {
      const m = newMind('core/trader', 0);
      step(PELL, m, look({ dx, dy, sheets: SHOP }));
      step(PELL, m, look({ dx, dy, sheets: SHOP, now: TURN.delay }));
      return [m.view, m.flip];
    };
    expect(at(0, 2)).toEqual(['front', false]);
    expect(at(1, 2)).toEqual(['front', false]);
    expect(at(-3, 2)).toEqual(['left', false]);
    expect(at(3, 2)).toEqual(['left', true]);
  });
  it('spoken to, stays on the idle while the kit holds no action', () => {
    const m = newMind('core/trader', 0);
    step(PELL, m, look({ now: 900, dx: 0, dy: 2, spokenAt: 900, sheets: SHOP }));
    expect([m.action, m.move]).toEqual([null, 'idle']);
  });
  it('stands on the same boots in every picture, so a turn of the loop never slides (2 of 128 px at most)', () => {
    for (const view of views) {
      const png = readPng(join(chars, `pell_idle_${view}.png`));
      const left: number[] = [];
      for (let f = 0; f < png.width / 128; f++) {
        let lo = 128;
        for (let y = 116; y < 128; y++) for (let x = 0; x < 128; x++) if (png.data[(y * png.width + f * 128 + x) * 4 + 3]! > 0) lo = Math.min(lo, x);
        left.push(lo);
      }
      expect(Math.max(...left) - Math.min(...left), view).toBeLessThanOrEqual(2);
    }
  });
});

describe('the height of the sheets', () => {
  it('gives every sheet of a person one factor, standing Maru at the elder\'s 45.8 art px over its idle rows', () => {
    expect(townPersonFactor('chars/maru_idle_front')).toBe(townPersonFactor('chars/maru_sky_front'));
    expect(townPersonFactor('chars/maru_idle_front')! * 65).toBeCloseTo(45.771, 2);
    expect(townPersonFactor('chars/pell_show_front')).toBe(townPersonFactor('chars/pell_idle_left'));
    // the walk keeps its first cut at 66 rows, and stands as tall
    expect(townPersonFactor('chars/pell_walk_left')! * 66).toBeCloseTo(townPersonFactor('chars/pell_idle_front')! * 96, 6);
    expect(townPersonFactor('chars/elder')).toBeUndefined();
    expect(townPersonFactor('chars/human_idle_left')).toBeUndefined();
  });
});

describe('the drawn height of each town person (the lever and the game place them alike)', () => {
  const chars = join(__dirname, '../../content/kit/core/chars');
  const sheets = readdirSync(chars).filter((f) => new RegExp(`^(${TOWN_PERSON_HANDLES.join('|')})_.*\\.png$`).test(f) && !f.endsWith('_n.png'));
  it('has a row for every handle, and a factor for every one of their sheets', () => {
    expect(Object.keys(TOWN_PEOPLE).sort()).toEqual([...TOWN_PERSON_HANDLES].sort());
    for (const f of sheets) expect(townPersonFactor(`chars/${f.replace(/\.png$/, '')}`), f).toBeDefined();
  });
  /** The opaque rows of each frame of a sheet (cells 128 wide). */
  const rowsOf = (f: string): number[] => {
    const png = readPng(join(chars, f));
    const out: number[] = [];
    for (let c = 0; c < png.width / 128; c++) {
      let lo = 128;
      let hi = -1;
      for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if ((png.data[(y * png.width + c * 128 + x) * 4 + 3] ?? 0) > 0) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
      out.push(hi - lo + 1);
    }
    return out;
  };
  const ref = (f: string): string => `core/base-kit:chars/${f.replace(/\.png$/, '')}`;
  it('draws each person standing within 1 art px of their declared height, at the factor the cast gives the sheet', () => {
    for (const handle of TOWN_PERSON_HANDLES) {
      const f = `${handle}_idle_front.png`;
      if (!sheets.includes(f)) continue; // a person whose sheets are not in this kit yet is checked where they land
      const drawn = rowsOf(f)[0]! * factorOf(ref(f));
      expect(Math.abs(drawn - TOWN_PEOPLE[handle].height), `${f}: drawn ${drawn.toFixed(1)} art px, declared ${TOWN_PEOPLE[handle].height.toFixed(1)}`).toBeLessThanOrEqual(1);
    }
  });
  it('keeps every frame of every sheet within 3 art px of it (a raised arm, a bob), so one factor holds the whole person', () => {
    for (const f of sheets) {
      const handle = f.split('_')[0] as keyof typeof TOWN_PEOPLE;
      for (const rows of rowsOf(f)) expect(Math.abs(rows * factorOf(ref(f)) - TOWN_PEOPLE[handle].height), f).toBeLessThanOrEqual(3);
    }
  });
});

describe('a thunder over a person who stands outside', () => {
  const AT = 2000;
  const DUE = AT + THUNDER.delay;
  /** Every tick of the game from `from` on, and the actions that began. */
  const run = (m: Mind, from: number, to: number, over: (now: number) => Partial<Look> = () => ({})): string[] => {
    const began: string[] = [];
    for (let now = from; now < to; now += 16) {
      const was = m.acted;
      m.nextAlone = Infinity; // nothing of their own: only the thunder
      step(MARU, m, look({ now, thunderAt: AT, ...over(now) }));
      if (m.acted > was) began.push(m.action!);
    }
    return began;
  };
  it('looks up at the sky a moment after it, once, with the player near or far', () => {
    for (const at of [{ dx: 20, dy: 20 }, { dx: -2, dy: 0 }]) {
      const m = newMind('maru', 0);
      expect(run(m, AT, DUE, () => at)).toEqual([]);
      expect(run(m, DUE, DUE + 20_000, () => at)).toEqual(['sky']);
      expect([m.action, m.move]).toEqual([null, 'idle']);
    }
  });
  it('looks up again at the next one', () => {
    const m = newMind('maru', 0);
    expect(run(m, AT, 40_000, (now) => (now < 20_000 ? {} : { thunderAt: 20_000 }))).toEqual(['sky', 'sky']);
  });
  it('does not while the player talks with them, nor when the talk is over', () => {
    const m = newMind('maru', 0);
    expect(run(m, AT, 20_000, (now) => ({ talking: now < AT + 1000 }))).toEqual([]);
  });
  it('ends the action it is busy with first, and lets the thunder pass when that takes too long', () => {
    for (const [left, want] of [[600, ['sky']], [THUNDER.late + 200, []]] as const) {
      const m = newMind('maru', 0);
      Object.assign(m, { action: 'beard', since: AT + left - 10 * FRAME_MS });
      expect(run(m, AT, 20_000), String(left)).toEqual(want);
    }
  });
  it('takes the look up it already plays for the answer', () => {
    const m = newMind('maru', 0);
    Object.assign(m, { action: 'sky', since: AT - 300 });
    expect(run(m, AT, 20_000)).toEqual([]);
  });
  it('in a room turns to the window for a moment instead, once, then back; not in a talk, and not whoever has no look up of their own', () => {
    const window = { dx: -1.9, dy: -1.2 };
    const views = (spec: typeof MARU, over: Partial<Look>): string[] => {
      const m = newMind('maru', 0);
      const seen: string[] = [];
      for (let now = AT; now < AT + 20_000; now += 16) {
        m.nextAlone = Infinity;
        step(spec, m, look({ now, thunderAt: AT, window, dx: 20, dy: 20, ...over }));
        const v = `${m.move}:${m.view}`;
        if (seen.at(-1) !== v) seen.push(v);
      }
      return seen;
    };
    expect(views(MARU, {})).toEqual(['idle:front', 'idle:left', 'idle:front']);
    expect(views(MARU, { talking: true })).toEqual(['idle:front']);
    expect(views({ ...MARU, actions: ['beard'] }, {})).toEqual(['idle:front']);
  });
  it('does not on coming back outside long after it, under reduced motion, or without the drawing', () => {
    expect(run(newMind('maru', 0), AT + THUNDER.late + 1, 20_000)).toEqual([]);
    expect(run(newMind('maru', 0), AT, 20_000, () => ({ motion: false }))).toEqual([]);
    expect(run(newMind('maru', 0), AT, 20_000, () => ({ sheets: kit(['idle_front', 'beard_front']) }))).toEqual([]);
  });
});

describe('a tree or rock comes down nearby', () => {
  // On the baseline the event has no listener, so the same pose assertions can run there.
  const notice = Reflect.get(townsfolk, 'noticeFall') as ((m: Mind, at: number, dx: number, dy: number) => void) | undefined;
  const at = 1000;
  const due = 1250;
  const ready = (): Mind => {
    const m = newMind('maru', 0);
    m.nextAlone = Infinity;
    return m;
  };
  const pose = (m: Mind, now: number, over: Partial<Look> = {}) => {
    step(MARU, m, look({ now, ...over }));
    return [m.move, m.view, m.flip];
  };
  const front = ['idle', 'front', false];
  const east = ['idle', 'left', true];
  const west = ['idle', 'left', false];

  it.each([
    ['east', 2, 0, east], ['west', -2, 0, west],
    ['north', 0, -2, ['idle', 'back', false]], ['south', 0, 2, front],
  ] as const)('looks %s once, then resumes looking at the player', (_side, dx, dy, toward) => {
    const m = ready();
    // Start from the opposite side so that even a turn to the front is visible.
    const player = { dx: dx < 0 ? 2 : -2, dy: 0 };
    const before = dx < 0 ? east : west;
    pose(m, 0, player);
    expect(pose(m, at, player)).toEqual(before);
    notice?.(m, at, dx, dy);
    expect(pose(m, due - 1, player)).toEqual(before);
    expect(pose(m, due, player)).toEqual(toward);
    expect(pose(m, due + 1199, player)).toEqual(toward);
    expect(pose(m, due + 1200, player)).toEqual(before);
  });

  it('lets a fall during a talk pass even after the talk ends', () => {
    const m = ready();
    notice?.(m, at, 2, 0);
    expect(pose(m, at, { talking: true })).toEqual(front);
    expect(pose(m, due)).toEqual(front);
  });

  it('finishes the action it was doing and only turns if there is still time', () => {
    for (const [ends, want] of [[at + 600, east], [at + 2001, front]] as const) {
      const m = ready();
      Object.assign(m, { action: 'beard', since: ends - 10 * FRAME_MS });
      notice?.(m, at, 2, 0);
      expect(pose(m, due)).toEqual(['beard', 'front', false]);
      expect(pose(m, ends)).toEqual(want);
    }
  });

  it('lets the noise pass if the person is first updated too late', () => {
    const m = ready();
    notice?.(m, at, 2, 0);
    expect(pose(m, at + 2001)).toEqual(front);
  });

  it('hears five tiles away and lets a fall beyond earshot pass', () => {
    const m = ready();
    notice?.(m, at, 5, 2);
    expect(pose(m, due)).toEqual(front);
    notice?.(m, due, 5, 0);
    expect(pose(m, due + 250)).toEqual(east);
  });

  it('lets a second fall pass during the pause and can turn to a later one', () => {
    const m = ready();
    notice?.(m, at, 2, 0);
    expect(pose(m, due)).toEqual(east);
    notice?.(m, due + 1300, -2, 0);
    expect(pose(m, due + 1550)).toEqual(front);
    expect(pose(m, due + 4000)).toEqual(front);
    notice?.(m, due + 4000, -2, 0);
    expect(pose(m, due + 4250)).toEqual(west);
  });

  it('keeps looking at the player when the fall needs a missing sheet', () => {
    const m = ready();
    const player = { dx: 0, dy: -2, sheets: kit(['idle_front', 'idle_back']) };
    pose(m, 0, player);
    notice?.(m, at, 2, 0);
    expect(pose(m, due, player)).toEqual(['idle', 'back', false]);
  });

  it('turns once to a nearby feed after the usual reaction delay', () => {
    const m = ready();
    townsfolk.noticeFireFeed(m, at, 2, 0);
    expect(pose(m, due - 1)).toEqual(front);
    expect(pose(m, due)).toEqual(east);
    expect(pose(m, due + 1200)).toEqual(front);
    expect(pose(m, due + 5000)).toEqual(front);
  });

  it('ignores a feed while busy, in a talk or needed for a quest, or beyond earshot', () => {
    const busy = ready();
    busy.action = 'beard';
    townsfolk.noticeFireFeed(busy, at, 2, 0);
    expect(busy.fall).toBeUndefined();
    const m = ready();
    townsfolk.noticeFireFeed(m, at, 2, 0, true);
    townsfolk.noticeFireFeed(m, at, 6, 0);
    expect(pose(m, due)).toEqual(front);
    expect(m.fall).toBeUndefined();
  });

  it('keeps the usual poses and the idle clock through a day without a fall', () => {
    const m = newMind('maru', 0);
    const actions = ['shift', 'beard', 'sky'];
    // A day alternates between a player who stands west and one far away.
    for (let hour = 0; hour < 24; hour++) {
      const now = hour * 60 * 60 * 1000;
      const near = hour % 2 === 0;
      const player = { dx: near ? -2 : -20, dy: 0 };
      const action = [actions[Math.floor(hour / 2) % actions.length], 'front', false];
      expect(pose(m, now, player)).toEqual(near ? front : action);
      expect(pose(m, now + 365, player)).toEqual(near ? west : action);
      expect(m.frame).toBe(3);
      expect(pose(m, now + 1200, player)).toEqual(near ? west : front);
    }
  });
});
