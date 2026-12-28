/**
 * The walk's feel on a phone (public #641, walkfeel.ts): the gait follows the thumb's push and not a timer, the speed ramps,
 * a wall slides the body along it, and `?walk=old` keeps the 400 ms hold. Numbers are the headless measurement of the build
 * before the change (production and develop alike, the light load: 170 ms a tile walking, 85 ms running).
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { type Gait, noiseRadius } from '@game/kernel';

import { hasCalmWalk } from '../src/clips';
import { calmWalkDrawn } from '../src/figure-base';
import { Controls, RUN_HOLD_MS, STICK_DEAD, STICK_FULL, WALK_TOGGLE_KEY, stickFrom } from '../src/input';
import { RAMP_DOWN_MS, RAMP_UP_MS, RUN_DOWN_MS, RUN_ENTER, RUN_LEAVE, WALK_ENTER, SpeedRamp, reportedGait, stickGait, walkMode, walkPaceOf } from '../src/walkfeel';
import type { GameSession } from '../src/session-surface';
import { ART_PX, Walker, landStep } from '../src/walking';
import { loadBundle } from '../../tools/test/helpers/world';

// the kernel's step times at the light load, the player's band while the bag is near empty: the walk and the run (gaitStepMs)
const { load, gait: gaitParams } = loadBundle().params;
const { light_step_ms: WALK_MS, slow_walk_step_ms: SLOW_MS } = load;
const RUN_MS = Math.floor(WALK_MS / gaitParams.run_div);
const SNEAK_MS = WALK_MS * gaitParams.sneak_mul;

/** Tiles a second at a step time in ms a tile. */
const tilesPerS = (stepMs: number) => 1000 / stepMs;

describe('the mode', () => {
  test('?walk=old asks for the old walk, anything else the standard', () => {
    expect(walkMode('?walk=old')).toBe('old');
    expect(walkMode('?debug&walk=old&rich=none')).toBe('old');
    expect(walkMode('')).toBe('standard');
    expect(walkMode('?walk=new')).toBe('standard');
  });
});

describe('the gait follows the push', () => {
  test('three bands pick a slow walk, normal pace, and run', () => {
    expect(stickGait(0.3, false, false)).toEqual({ gait: 'slow_walk', share: 0.3 / WALK_ENTER });
    expect(stickGait(WALK_ENTER, false, false)).toEqual({ gait: 'walk', share: 1 });
    expect(stickGait(RUN_ENTER - 0.01, false, false)).toEqual({ gait: 'walk', share: 1 });
    expect(stickGait(RUN_ENTER, false, false)).toEqual({ gait: 'run', share: 1 });
    expect(stickGait(1, false, false)).toEqual({ gait: 'run', share: 1 });
  });

  test('the slow walk reaches full pace before the normal band', () => {
    const top = stickGait(WALK_ENTER - 1e-9, false, false);
    expect(top.gait).toBe('slow_walk');
    expect(top.share).toBeCloseTo(1, 6);
  });

  test('a thumb on the boundary does not chatter: a run holds down to RUN_LEAVE', () => {
    expect(RUN_LEAVE).toBeLessThan(RUN_ENTER);
    expect(stickGait((RUN_ENTER + RUN_LEAVE) / 2, true, false).gait).toBe('run');
    expect(stickGait((RUN_ENTER + RUN_LEAVE) / 2, false, false).gait).toBe('walk');
    expect(stickGait(RUN_LEAVE - 0.01, true, false).gait).toBe('walk');
  });

  test('the thumb\'s travel: the walk band is about 20 px on the phone\'s ring, the hysteresis a few px', () => {
    const ring = 101; // 0.26 of a 390 px screen
    const px = (length: number) => ring * STICK_DEAD + length * ring * (STICK_FULL - STICK_DEAD);
    expect(px(RUN_ENTER) - px(0)).toBeGreaterThan(18);
    expect(px(RUN_ENTER) - px(RUN_LEAVE)).toBeLessThan(4);
    expect(px(RUN_ENTER) - px(RUN_LEAVE)).toBeGreaterThan(1.5);
    // and the stick is read as that length for a finger there
    expect(Math.hypot(...stickFrom(px(RUN_ENTER), 0, ring))).toBeCloseTo(RUN_ENTER, 9);
  });

  test('a sneak stays a sneak at the push\'s share, Shift is a run at its full pace', () => {
    expect(stickGait(1, false, true)).toEqual({ gait: 'sneak', share: 1 });
    expect(stickGait(0.4, true, true)).toEqual({ gait: 'sneak', share: 0.4 });
    expect(stickGait(0.2, false, false, true)).toEqual({ gait: 'run', share: 1 });
  });

  test('a step retains a faster gait while the body slows to a walk', () => {
    const unit = (ART_PX * 1000) / WALK_MS;
    const slow = (ART_PX * 1000) / SLOW_MS;
    const sneak = (ART_PX * 1000) / SNEAK_MS;
    expect(reportedGait('walk', unit * 1.5, unit, slow, sneak)).toBe('run');
    expect(reportedGait('walk', unit, unit, slow, sneak)).toBe('walk');
    expect(reportedGait('run', unit * 0.2, unit, slow, sneak)).toBe('run');
    expect(reportedGait('slow_walk', unit * 1.5, unit, slow, sneak)).toBe('run');
    expect(reportedGait('slow_walk', unit, unit, slow, sneak)).toBe('walk');
    expect(reportedGait('slow_walk', slow, unit, slow, sneak)).toBe('slow_walk');
  });
  test('switching from a run to sneak reports the faster gaits until the ramp reaches sneak pace', () => {
    const unit = (ART_PX * 1000) / WALK_MS;
    const slow = (ART_PX * 1000) / SLOW_MS;
    const sneak = (ART_PX * 1000) / SNEAK_MS;
    const ramp = new SpeedRamp();
    ramp.speed = (ART_PX * 1000) / RUN_MS;
    const gaits = new Set();
    while (ramp.speed > sneak) {
      const speed = ramp.step([1, 0], sneak, 1, unit);
      gaits.add(reportedGait('sneak', speed, unit, slow, sneak));
    }
    expect([...gaits]).toEqual(['run', 'walk', 'slow_walk', 'sneak']);
  });
});

describe('the speed ramps', () => {
  const WALK = (ART_PX * 1000) / WALK_MS;
  const RUN = (ART_PX * 1000) / RUN_MS;
  const FRAME = 16;

  test('it rises to the walk pace in RAMP_UP_MS and to the run pace in twice that', () => {
    const r = new SpeedRamp();
    let t = 0;
    while (r.speed < WALK) {
      r.step([1, 0], WALK, 1, WALK);
      t += 1;
    }
    expect(t).toBeCloseTo(RAMP_UP_MS, -1);
    const run = new SpeedRamp();
    t = 0;
    while (run.speed < RUN) {
      run.step([1, 0], RUN, 1, WALK);
      t += 1;
    }
    expect(t).toBeCloseTo(2 * RAMP_UP_MS, -1);
  });

  test('it never passes the target and a frame longer than the ramp lands on it', () => {
    const r = new SpeedRamp();
    expect(r.step([1, 0], WALK, 500, WALK)).toBe(WALK);
    expect(r.step([1, 0], WALK * 0.5, FRAME, WALK)).toBeGreaterThanOrEqual(WALK * 0.5);
  });

  test('it stops within RAMP_DOWN_MS from the walk pace and under it, within RUN_DOWN_MS from a run, keeping its way until then', () => {
    for (const [pace, ms] of [[WALK * 0.5, RAMP_DOWN_MS], [WALK, RAMP_DOWN_MS], [RUN, RUN_DOWN_MS]] as const) {
      const r = new SpeedRamp();
      r.step([0, 1], pace, 1000, WALK);
      expect(r.speed).toBe(pace);
      let t = 0;
      while (r.speed > 0) {
        r.step([0, 0], 0, 1, WALK);
        t += 1;
        if (r.speed > 0) expect(r.dir).toEqual([0, 1]);
      }
      expect(t).toBeLessThanOrEqual(ms + 1);
      expect(t).toBeGreaterThanOrEqual(ms - 1);
      expect(r.dir).toEqual([0, 0]);
    }
  });

  /** Frames from the release to rest, at a frame rate. */
  const frames = (r: SpeedRamp, fps: number): number => {
    let n = 0;
    while (r.speed > 0) {
      r.step([0, 0], 0, 1000 / fps, WALK);
      n += 1;
    }
    return n;
  };

  test('on the screen a stop is 100 to 150 ms whatever the pace: a run 100, every other gait 133', () => {
    for (const fps of [30, 60]) {
      for (const [pace, ms] of [[WALK * 0.5, 133], [WALK, 133], [RUN, 100]] as const) {
        const r = new SpeedRamp();
        r.step([1, 0], pace, 1000, WALK);
        expect(Math.round((frames(r, fps) * 1000) / fps)).toBe(ms);
      }
    }
  });

  test('a walk that came down from a run stops as any walk does', () => {
    const r = new SpeedRamp();
    r.step([1, 0], RUN, 1000, WALK);
    for (let t = 0; t < 500; t += 1000 / 60) r.step([1, 0], WALK, 1000 / 60, WALK);
    expect(r.speed).toBe(WALK);
    expect(frames(r, 60)).toBe(8);
    expect(r.fallMs).toBe(RAMP_DOWN_MS);
  });

  test('reset stops the body at once', () => {
    const r = new SpeedRamp();
    r.step([1, 0], WALK, 1000, WALK);
    r.reset();
    expect(r.speed).toBe(0);
    expect(r.dir).toEqual([0, 0]);
  });

  /** A held stick of `length` from rest on open ground, walked as the scene does: the tiles a second, once settled, and the glide after the lift. */
  function play(length: number, holdMs: number): { settled: number; glide: number; gaits: string[] } {
    const walker = new Walker();
    walker.place([10, 10]);
    const ramp = new SpeedRamp();
    const unitSpeed = (ART_PX * 1000) / WALK_MS;
    let running = false;
    const gaits: string[] = [];
    let x0 = 0;
    let tAt = 0;
    for (let t = 0; t < holdMs; t += FRAME) {
      const { gait, share } = stickGait(length, running, false);
      running = gait === 'run';
      const paceMs = gait === 'run' ? RUN_MS : gait === 'slow_walk' ? SLOW_MS : WALK_MS;
      const speed = ramp.step([1, 0], share * ((ART_PX * 1000) / paceMs), FRAME, unitSpeed);
      gaits.push(reportedGait(gait, speed, unitSpeed, (ART_PX * 1000) / SLOW_MS, (ART_PX * 1000) / SNEAK_MS));
      walker.frame(ramp.dir, FRAME, speed > 0 ? (ART_PX * 1000) / speed : paceMs, () => true);
      if (t === 400) {
        x0 = walker.x;
        tAt = t;
      }
    }
    const settled = ((walker.x - x0) / ART_PX) / ((holdMs - FRAME - tAt) / 1000);
    const at = walker.x;
    for (let t = 0; t < 200; t += FRAME) {
      const speed = ramp.step([0, 0], 0, FRAME, unitSpeed);
      walker.frame(ramp.dir, FRAME, speed > 0 ? (ART_PX * 1000) / speed : WALK_MS, () => true);
    }
    return { settled, glide: (walker.x - at) / ART_PX, gaits };
  }

  test('holding a gentle tilt stays at a share of the slow walk pace', () => {
    const r = play(0.3, 1500);
    expect(new Set(r.gaits)).toEqual(new Set(['slow_walk']));
    expect(r.settled).toBeCloseTo((0.3 / WALK_ENTER) * tilesPerS(SLOW_MS), 1);
    expect(r.settled).toBeLessThan(3.5);
  });

  test('the middle band uses the normal pace and a full push runs', () => {
    const mid = play(0.6, 1500);
    expect(new Set(mid.gaits)).toEqual(new Set(['walk']));
    expect(mid.settled).toBeCloseTo(tilesPerS(WALK_MS), 1);
    const full = play(1, 1500);
    expect(full.gaits.at(-1)).toBe('run');
    expect(full.settled).toBeCloseTo(tilesPerS(RUN_MS), 1);
    // no snap: from rest the speed climbs through the walk pace before the run's, so no frame doubles the speed of the one before
    const w = new Walker();
    w.place([10, 10]);
    const ramp = new SpeedRamp();
    let last = 0;
    for (let t = 0; t < 600; t += FRAME) {
      const speed = ramp.step([1, 0], RUN, FRAME, WALK);
      expect(speed - last).toBeLessThanOrEqual((WALK / RAMP_UP_MS) * FRAME + 1e-6);
      last = speed;
    }
  });

  test('the stop glides half the pace times its fall, under 0.4 tile from a run and 0.2 from a walk', () => {
    const run = play(1, 1500).glide;
    const walk = play(0.5, 1500).glide;
    expect(run).toBeLessThan(0.4);
    expect(run).toBeGreaterThan(0.2);
    expect(walk).toBeLessThan(0.2);
    expect(walk).toBeGreaterThan(0.08);
  });
});

describe('a stop is taken in the gait it ends', () => {
  const FRAME = 1000 / 60;
  const PACE_MS: Record<Gait, number> = { walk: WALK_MS, run: RUN_MS, slow_walk: SLOW_MS, sneak: SNEAK_MS };
  const pxPerS = (stepMs: number) => (ART_PX * 1000) / stepMs;

  /** Asks held for a time and then let go, on open ground, as the scene walks them. `kept` false is the rule before: nothing pushed is a walk. */
  function stop(asks: readonly { gait: Gait; ms: number }[], kept: boolean) {
    const walker = new Walker();
    walker.place([10, 10]);
    const ramp = new SpeedRamp();
    const heard: { tile: number; gait: Gait }[] = [];
    const frame = (dir: readonly [number, number], asked: Gait): Gait => {
      const label = kept ? ramp.gaitFor(dir, asked) : asked;
      const speed = ramp.step(dir, dir[0] === 0 ? 0 : pxPerS(PACE_MS[label]), FRAME, pxPerS(WALK_MS));
      const gait = reportedGait(label, speed, pxPerS(WALK_MS), pxPerS(SLOW_MS), pxPerS(SNEAK_MS));
      if (dir[0] !== 0) ramp.walked(gait);
      for (const tile of walker.frame(ramp.dir, FRAME, speed > 0 ? pxPerS(1) / speed : PACE_MS[gait], () => true)) heard.push({ tile: tile[0], gait });
      return gait;
    };
    for (const { gait, ms } of asks) for (let t = 0; t < ms; t += FRAME) frame([1, 0], gait);
    const at = walker.x;
    const landed = heard.length;
    const gaits: Gait[] = [];
    while (ramp.speed > 0) {
      const gait = frame([0, 0], 'walk');
      if (ramp.speed > 0) gaits.push(gait);
    }
    return { gaits, ms: Math.round((gaits.length + 1) * FRAME), px: walker.x - at, heard: heard.slice(landed) };
  }

  test('a slow walk and a sneak come to rest in themselves; the distance and the time are those of before', () => {
    // art px and ms at 60 fps, measured on the rule before (8 frames); a tile is 64 art px
    for (const [gait, px, ms] of [['slow_walk', 6.38, 133], ['sneak', 4.56, 133]] as const) {
      const before = stop([{ gait, ms: 1000 }], false);
      const after = stop([{ gait, ms: 1000 }], true);
      expect(new Set(before.gaits)).toEqual(new Set(['walk']));
      expect(new Set(after.gaits)).toEqual(new Set([gait]));
      expect(after.px).toBe(before.px);
      expect(after.ms).toBe(before.ms);
      expect(after.px).toBeCloseTo(px, 2);
      expect(after.ms).toBe(ms);
    }
  });

  test('a walk and a run end as they did, also when the thumb slides back through the gentler bands', () => {
    const asks: { gait: Gait; ms: number }[][] = [
      [{ gait: 'walk', ms: 1000 }],
      [{ gait: 'run', ms: 1000 }],
      [{ gait: 'run', ms: 1000 }, { gait: 'walk', ms: 17 }, { gait: 'slow_walk', ms: 17 }],
    ];
    for (const a of asks) expect(stop(a, true)).toEqual(stop(a, false));
    expect(stop(asks[1]!, true).gaits.at(-1)).toBe('walk');
  });

  test('a tile entered while a sneak ends is heard as a sneak: the kernel gets the gait the picture shows', () => {
    // a hold whose glide crosses into the next tile: the first such length, a frame at a time
    let ms = 300;
    while (stop([{ gait: 'sneak', ms }], true).heard.length === 0 && ms < 2000) ms += FRAME;
    const [tile] = stop([{ gait: 'sneak', ms }], true).heard;
    const [old] = stop([{ gait: 'sneak', ms }], false).heard;
    expect(tile).toEqual({ tile: old!.tile, gait: 'sneak' });
    expect(old!.gait).toBe('walk');
    const told: (Gait | undefined)[] = [];
    const session = { bundle: { params: { fire: { touch_full_ms: 0 } } }, state: { tick: 0, player: {} }, tick: 0, pos: [10, 10], report: (_at: unknown, _again: unknown, gait?: Gait) => told.push(gait) };
    landStep(session as unknown as GameSession, [tile!.tile, 10], tile!.gait);
    expect(told).toEqual(['sneak']);
    expect(noiseRadius(loadBundle(), 'sneak')).toBeLessThan(noiseRadius(loadBundle(), 'walk'));
  });

  test('a stop that is cut short (a window, a fall) keeps nothing: the next step asks afresh', () => {
    const r = new SpeedRamp();
    r.step([1, 0], pxPerS(SNEAK_MS), 1000, pxPerS(WALK_MS));
    r.walked('sneak');
    expect(r.gaitFor([0, 0], 'walk')).toBe('sneak');
    expect(r.gaitFor([0, 1], 'run')).toBe('run');
    r.reset();
    expect(r.gaitFor([0, 0], 'walk')).toBe('walk');
  });
});

describe('the edge slide', () => {
  /** A wall along the row below y = 10: the tile (x, 11) is refused, everything else is open. */
  const wall = (x: number, y: number) => y < 11 && y >= 0 && x >= 0;
  const FRAME = 16;

  /** Walks `ms` at the walk's pace (the light load, 364 ms a tile since the pace pick of 2026-11-29) with a unit direction; the distance moved along x and y, in tiles. */
  function push(dir: readonly [number, number], ms = 1200): { along: number; into: number; w: Walker } {
    const w = new Walker();
    w.place([4, 10]);
    const x0 = w.x;
    const y0 = w.y;
    for (let t = 0; t < ms; t += FRAME) w.frame(dir, FRAME, WALK_MS, wall);
    return { along: (w.x - x0) / ART_PX, into: (w.y - y0) / ART_PX, w };
  }

  test('a head-on push stops dead against the wall and does not shake', () => {
    const w = new Walker();
    w.place([4, 10]);
    const ys: number[] = [];
    for (let t = 0; t < 800; t += FRAME) {
      w.frame([0, 1], FRAME, WALK_MS, wall);
      ys.push(w.y);
    }
    const rest = ys.at(-1)!;
    expect(ys.slice(-20).every((y) => y === rest)).toBe(true);
    expect(w.x).toBe(4 * ART_PX + ART_PX / 2);
  });

  test.each([15, 45, 75])('a push %i degrees off the wall slides along it at the projected speed, no more, no less', (deg) => {
    const rad = (deg * Math.PI) / 180;
    // the wall is the row below, so the push is along x by cos and into the wall (down) by sin
    const { along, into, w } = push([Math.cos(rad), Math.sin(rad)]);
    // the body ends against the wall
    expect(w.y + 8).toBeLessThanOrEqual(11 * ART_PX + 1e-6);
    expect(into).toBeLessThan(0.51);
    const seconds = 1.2 - FRAME / 1000;
    const wanted = Math.cos(rad) * tilesPerS(WALK_MS) * seconds;
    expect(along).toBeGreaterThan(wanted * 0.97);
    expect(along).toBeLessThan(wanted * 1.04);
  });
});

describe('the old walk (?walk=old)', () => {
  afterEach(() => vi.unstubAllGlobals());

  function sticks(mode: 'old' | 'standard'): { c: Controls; at: (ms: number) => void } {
    let now = 1000;
    vi.stubGlobal('window', { addEventListener: () => undefined });
    vi.stubGlobal('performance', { now: () => now });
    return { c: new Controls(mode), at: (ms) => (now = 1000 + ms) };
  }

  test('it holds the walk for RUN_HOLD_MS and then runs, whatever the push, at the push\'s length of the pace', () => {
    const { c, at } = sticks('old');
    c.setStick([0.3, 0]);
    expect(c.vector()).toEqual([0.3, 0]);
    at(RUN_HOLD_MS - 1);
    expect(c.gait(1000 + RUN_HOLD_MS - 1)).toBe('walk');
    expect(c.gait(1000 + RUN_HOLD_MS)).toBe('run');
    // the speeds at the core's light step (364 ms; the build before measured 1.76 and 3.53 at 170): 0.3 of the pace, then the same share of the run's, twice the speed
    const walk = 0.3 * tilesPerS(WALK_MS);
    const run = 0.3 * tilesPerS(RUN_MS);
    expect(walk).toBeCloseTo(0.82, 2);
    expect(run).toBeCloseTo(1.65, 2);
    expect(run / walk).toBeCloseTo(2, 9);
    c.setStick(null);
    expect(c.gait(5000)).toBe('walk');
  });

  test('the standard asks by the push and has no timer', () => {
    const { c } = sticks('standard');
    c.setStick([0.3, 0]);
    expect(c.ask()).toEqual({ dir: [1, 0], share: 0.3 / WALK_ENTER, gait: 'slow_walk' });
    // A long hold keeps the slow walk.
    expect(c.gait(1000 + 10 * RUN_HOLD_MS)).toBe('run'); // the old rule's reading is still there for ?walk=old
    expect(c.ask().gait).toBe('slow_walk');
    c.setStick([0, -1]);
    expect(c.ask()).toEqual({ dir: [0, -1], share: 1, gait: 'run' });
    c.setStick([0, -0.75]);
    expect(c.ask().gait).toBe('run'); // inside the hysteresis a run holds
    c.setStick([0, -0.5]);
    expect(c.ask().gait).toBe('walk');
    c.setStick(null);
    expect(c.ask()).toEqual({ dir: [0, 0], share: 0, gait: 'walk' });
  });

  test('a slider in focus keeps the arrows and gives the game every other key', () => {
    const on = new Map<string, (e: unknown) => void>();
    vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => on.set(type, fn) });
    vi.stubGlobal('document', { activeElement: null, querySelector: () => null, querySelectorAll: () => [] });
    const c = new Controls('standard');
    const pressed: string[] = [];
    c.onButton((button) => void pressed.push(button));
    const press = (code: string, type: string) =>
      on.get('keydown')!({ code, target: { tagName: 'INPUT', type }, ctrlKey: false, metaKey: false, altKey: false, repeat: false, preventDefault: () => undefined });
    press('ArrowRight', 'range');
    expect(c.ask().dir).toEqual([0, 0]);
    press('Escape', 'range');
    expect(pressed).toEqual(['esc']);
    press('Escape', 'text');
    expect(pressed).toEqual(['esc']);
  });

  test('T toggles slow keyboard walking, with Shift and sneak taking priority', () => {
    const on = new Map<string, (e: unknown) => void>();
    vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => on.set(type, fn) });
    const c = new Controls('standard');
    const ev = (code: string) => ({ code, target: null, ctrlKey: false, metaKey: false, altKey: false, repeat: false, preventDefault: () => undefined });
    on.get('keydown')!(ev('ArrowRight'));
    expect(c.ask()).toEqual({ dir: [1, 0], share: 1, gait: 'walk' });
    const toggle = ev(`Key${WALK_TOGGLE_KEY}`);
    on.get('keydown')!(toggle);
    expect(c.ask()).toEqual({ dir: [1, 0], share: 1, gait: 'slow_walk' });
    on.get('keydown')!({ ...toggle, repeat: true });
    expect(c.gait(0)).toBe('slow_walk');
    on.get('keydown')!(ev('ShiftLeft'));
    expect(c.ask().gait).toBe('run');
    on.get('keyup')!(ev('ShiftLeft'));
    c.setSneak(true);
    expect(c.ask().gait).toBe('sneak');
    c.setSneak(false);
    expect(c.ask().gait).toBe('slow_walk');
    on.get('keydown')!(toggle);
    expect(c.ask().gait).toBe('walk');
  });
});

describe('the calm way: the walk is what she does by herself', () => {
  afterEach(() => vi.unstubAllGlobals());

  function hands(mode: 'standard' | 'old' = 'standard') {
    const on = new Map<string, (e: unknown) => void>();
    vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => on.set(type, fn) });
    const c = new Controls(mode);
    const key = (type: 'keydown' | 'keyup', code: string) => on.get(type)!({ code, target: null, ctrlKey: false, metaKey: false, altKey: false, repeat: false, preventDefault: () => undefined });
    return { c, key };
  }

  test('the address names the pace, else the setting does', () => {
    expect(walkPaceOf('', 'calm')).toBe('calm');
    expect(walkPaceOf('?pace=brisk', 'calm')).toBe('brisk');
    expect(walkPaceOf('?debug&pace=calm', 'brisk')).toBe('calm');
    expect(walkPaceOf('?pace=fast', 'brisk')).toBe('brisk');
  });

  test('a direction alone is the slow walk, Shift the normal pace, and the walk key gives the brisk way with its run', () => {
    const { c, key } = hands();
    c.setWalkPace('calm');
    key('keydown', 'ArrowRight');
    expect(c.ask()).toEqual({ dir: [1, 0], share: 1, gait: 'slow_walk' });
    key('keydown', 'ShiftLeft');
    expect(c.ask().gait).toBe('walk');
    key('keyup', 'ShiftLeft');
    expect(c.ask().gait).toBe('slow_walk');
    key('keydown', `Key${WALK_TOGGLE_KEY}`);
    expect(c.ask().gait).toBe('walk');
    key('keydown', 'ShiftLeft');
    expect(c.ask().gait).toBe('run');
    c.setSneak(true);
    expect(c.ask().gait).toBe('sneak');
  });

  test('the stick fills the slow walk up to the full push, which is the normal pace and holds down to RUN_LEAVE', () => {
    const { c } = hands();
    c.setWalkPace('calm');
    const at = (length: number) => { c.setStick([length, 0]); return c.ask(); };
    expect(at(WALK_ENTER / 2)).toEqual({ dir: [1, 0], share: 0.5, gait: 'slow_walk' });
    expect(at(RUN_ENTER - 0.01)).toEqual({ dir: [1, 0], share: 1, gait: 'slow_walk' });
    expect(at(1)).toEqual({ dir: [1, 0], share: 1, gait: 'walk' });
    expect(at(RUN_LEAVE + 0.01).gait).toBe('walk');
    expect(at(RUN_LEAVE - 0.01).gait).toBe('slow_walk');
  });

  test('while a wolf hunts her Shift and the full push are the run, and the direction alone stays the walk', () => {
    const { c, key } = hands();
    c.setWalkPace('calm');
    let hunted = true;
    c.setHunted(() => hunted);
    key('keydown', 'ArrowRight');
    expect(c.ask().gait).toBe('slow_walk');
    key('keydown', 'ShiftLeft');
    expect(c.ask().gait).toBe('run');
    hunted = false;
    expect(c.ask().gait).toBe('walk');
    key('keyup', 'ShiftLeft');
    c.setStick([1, 0]);
    expect(c.ask().gait).toBe('walk');
    hunted = true;
    expect(c.ask().gait).toBe('run');
  });

  test('the brisk setting, a page with no choice, a figure with no calm walk and ?walk=old go as before', () => {
    for (const set of [(c: Controls) => c.setWalkPace('brisk'), () => undefined, (c: Controls) => { c.setWalkPace('calm'); c.setCalmDrawn(() => false); }]) {
      const { c, key } = hands();
      set(c);
      key('keydown', 'ArrowRight');
      expect(c.ask().gait).toBe('walk');
      key('keydown', 'ShiftLeft');
      expect(c.ask().gait).toBe('run');
      key('keyup', 'ShiftLeft');
      key('keydown', `Key${WALK_TOGGLE_KEY}`);
      expect(c.ask().gait).toBe('slow_walk');
      c.setStick([0.5, 0]);
      expect(c.ask().gait).toBe('walk');
    }
    const { c, key } = hands('old');
    c.setWalkPace('calm');
    key('keydown', 'ArrowRight');
    expect(c.gait(0)).toBe('walk');
  });

  test('indoors she walks calmly until asked to hurry, and never runs', () => {
    const { c, key } = hands();
    key('keydown', 'ArrowRight');
    key('keydown', 'ShiftLeft');
    expect(c.roomWalk()).toEqual({ input: [1, 0], gait: 'walk' });
    c.setWalkPace('calm');
    expect(c.roomWalk().gait).toBe('walk');
    key('keyup', 'ShiftLeft');
    expect(c.roomWalk()).toEqual({ input: [1, 0], gait: 'slow_walk' });
    expect(c.doorGait()).toBe('slow_walk');
    // the stick fills the walk as it does outside, and the sneak toggle does not hold back a full push
    c.setSneak(true);
    c.setStick([0.5, 0]);
    expect(c.roomWalk()).toEqual({ input: [1, 0], gait: 'slow_walk' });
    c.setStick([0.2, 0]);
    expect(c.roomWalk()).toEqual({ input: [0.5, 0], gait: 'slow_walk' });
    c.setStick([1, 0]);
    expect(c.roomWalk().gait).toBe('walk');
    // a thumb lifted ends the hurry: the next push below the edge is calm again
    c.setStick(null);
    c.roomWalk();
    c.setStick([0.75, 0]);
    expect(c.roomWalk().gait).toBe('slow_walk');
    c.setWalkPace('brisk');
    c.setStick([0.5, 0]);
    expect(c.roomWalk()).toEqual({ input: [0.5, 0], gait: 'walk' });
  });

  test('through a door she goes at the pace of the room behind it, hurried when she came hurrying', () => {
    const { c, key } = hands();
    c.setWalkPace('calm');
    key('keydown', 'ArrowUp');
    expect(c.doorGait()).toBe('slow_walk');
    key('keydown', 'ShiftLeft');
    expect(c.doorGait()).toBe('walk');
    key('keyup', 'ShiftLeft');
    c.setStick([0, -1]);
    c.ask();
    expect(c.doorGait()).toBe('walk');
    c.setStick(null);
    c.ask();
    // the brisk way, and a figure with no calm walk: the walk key's slow walk stays outside, as the room's walk does
    c.setWalkPace('brisk');
    key('keydown', `Key${WALK_TOGGLE_KEY}`);
    expect(c.ask().gait).toBe('slow_walk');
    expect(c.doorGait()).toBe('walk');
    expect(c.roomWalk().gait).toBe('walk');
  });

  test('only a race with the slow walk drawn from every side has the calm walk', () => {
    const { sprites } = loadBundle();
    expect(['core/human', 'core/elf', 'core/skeleton'].map((race) => hasCalmWalk(sprites, race))).toEqual([true, false, false]);
  });

  test('the other look of the race, drawn on its own sheets, goes the brisk way', () => {
    const b = loadBundle();
    const state = (race: string, look: number) => ({ player: { race, look, worn: {}, restored: [], bag: {}, attrs: {} } }) as unknown as Parameters<typeof calmWalkDrawn>[1];
    expect(b.races['core/human']!.sprite_alt).toBeTruthy();
    expect([state('core/human', 0), state('core/human', 1), state('core/elf', 0)].map((s) => calmWalkDrawn(b, s, ''))).toEqual([true, false, false]);
  });
});

describe('paused keyboard controls', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('leaves keys uncanceled and does not carry paused input into play', () => {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    const controls = new Controls('standard');
    const press = vi.fn();
    const release = vi.fn();
    controls.onButton(press);
    controls.onButtonUp(release);
    const key = (type: string, code: string) => win.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));

    key('keydown', 'KeyT');
    controls.setPaused(true);
    expect(key('keydown', 'KeyT')).toBe(true);
    expect(key('keydown', 'ArrowRight')).toBe(true);
    expect(key('keydown', 'ShiftLeft')).toBe(true);
    expect(key('keydown', 'KeyE')).toBe(true);
    expect(key('keyup', 'KeyE')).toBe(true);
    expect(press).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    controls.setPaused(false);
    expect(controls.vector()).toEqual([0, 0]);
    expect(controls.gait(0)).toBe('slow_walk');
  });
});
