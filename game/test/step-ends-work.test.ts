/**
 * A step ends any work (public GAPS row 4): a direction pressed half way through a craft, a build, a fire's laying, a mend or a dressing moves her within 100 ms and
 * everything put in comes back; a unit already finished stays; and nothing is won by starting and stopping. The scene's own methods on the real session, 60 frames a second.
 */
import { readFileSync } from 'node:fs';

import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { type Action, type Bundle, type PublicState, type State, makeWalkable, CAMP_SPOTS, OWN_FIRE, placeCarcass, serialize } from '@game/kernel';

import { newFireRise } from '../src/fire-rise';
import { app } from '../src/app';
import { sound } from '../src/audio';
import { T } from '../src/config';
import { carcassLooks } from '../src/carcass-look';
import { WorldScene } from '../src/scenes/world';
import { KeptPress } from '../src/kept-press';
import { Session } from '../src/session';
import { openBag, openMap, openMenu } from '../src/ui/panels';
import { feedback } from '../src/ui/feedback';
import { type Layer, UI } from '../src/ui/ui';
import { TurnPace, Walker } from '../src/walking';
import { SpeedRamp } from '../src/walkfeel';
import * as work from '../src/work';
import { loadBundle } from '../../tools/test/helpers/world';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, {
    get: (target, key) => key === 'then' ? undefined : key === 'prototype' ? target.prototype : stub,
    apply: () => stub,
  });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, {
    get: (target, key) => key === 'then' ? undefined : (target[key] ?? stub),
    has: () => true,
  });
});
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, castFactor: new Map() }));
vi.mock('../src/sound', async (original) => ({ ...await original<object>(), sound: new Proxy({}, { get: () => () => undefined }) }));

const FRAME = 1000 / 60;
const HER: [number, number] = [12, 12];
let base: Bundle;
let b: Bundle;
let way: [number, number];
let blocking: boolean;

beforeAll(() => {
  base = loadBundle();
  const slot = (id: string, kind: string, x: number, y: number) => ({ id, kind, x, y, w: 1, h: 1 });
  // the workshop's spot is over her and the fire's under her
  const [fx, fy] = CAMP_SPOTS.fire;
  const map = { ...base.map, width: 24, height: 24, ground: Array.from({ length: 24 }, () => '.'.repeat(24)), props: [], slots: [slot('camp', 'camp', 12 - fx, 13 - fy), slot('gap', 'restore', 11, 12)], spawn: { x: 12, y: 12 } };
  delete (map as { levels?: unknown }).levels;
  const mend = { ...Object.values(base.restores)[0]!, id: 'test/mend', place: { slot: 'gap' }, inputs: [{ item: 'core/log', qty: 2 }], work: undefined, active_ms: 4000 };
  b = { ...base, map, instances: {}, npcs: {}, pockets: {}, restores: { 'test/mend': mend } } as unknown as Bundle;
});
beforeEach(() => {
  way = [0, 0];
  blocking = false;
  app.ui = { toast: vi.fn(), get blocking() { return blocking; } } as unknown as UI;
  app.painted = undefined as unknown as typeof app.painted;
  app.controls = {
    mode: 'standard', vector: () => way, gait: () => 'walk', direction: () => (way[0] > 0 ? 'right' : way[0] < 0 ? 'left' : way[1] > 0 ? 'down' : way[1] < 0 ? 'up' : null),
    ask: () => ({ dir: way, share: way[0] || way[1] ? 1 : 0, gait: 'walk' }),
  } as unknown as typeof app.controls;
});

type Works = 'craft' | 'build' | 'kindle' | 'restore' | 'dress';
const WORKS: Record<Works, (s: Session) => Action> = {
  craft: (s) => ({ t: 'craft', recipe: 'core/woven-mat', at: [s.pos[0], s.pos[1]] }),
  build: () => ({ t: 'build', camp: 'core/campfire', at: [...HER] }),
  kindle: () => ({ t: 'kindle', fire: [13, 12], at: [...HER] }),
  restore: () => ({ t: 'restore', restore: 'test/mend', at: [...HER] }),
  dress: (s) => ({ t: 'dress', carcass: s.state.player.carcasses![0]!.id, at: [...HER] }),
};

function rig() {
  const session = Session.fresh(base, 7);
  const start = session.act({ t: 'start', starter: 'core/forager', name: 'Tess' });
  if (!start.ok) throw new Error(start.error);
  Object.assign(session, { bundle: b });
  const player = session.state.player;
  const recipe = b.recipes['core/woven-mat']!;
  const bag: Record<string, number> = { 'core/log': 4 };
  for (const i of recipe.inputs) bag[i.item] = i.qty;
  session.state = { ...session.state, player: { ...player, at: [...HER], bag, camp: ['core/workbench'], recipes: [...player.recipes, 'core/woven-mat'] } } as State;
  const animal = Object.entries(b.map.creatures!.kinds).find(([, k]) => k.hunt && !k.protected)![0];
  placeCarcass(b, session.state, animal, HER, 1, session.tick);
  session.pos = [...HER];
  const body = new Walker();
  body.place(HER);
  const walkable = makeWalkable(b);
  const nothing = () => undefined;
  const world = Object.assign(Object.create(WorldScene.prototype) as object, {
    b, session, body, walkable, walkGround: walkable, nodeAt: new Map(), doors: new Map(), ramp: new SpeedRamp(), turnPace: new TurnPace(), time: { now: 0 },
    room: undefined, wakeHeld: undefined, entering: false, peek: { active: false }, falling: false, hop: null, hopAsked: false, fellAfterHop: null, lift: 0, lockedTold: '', look: 'down', auto: null, busyMs: 0,
    stepAway: (work as { StepAway?: new () => unknown }).StepAway && new work.StepAway(),
    arrive: nothing, drawBody: nothing, faceFrame: nothing, walkFrame: nothing, fallDown: nothing, burst: nothing, puffAt: nothing, dustAt: nothing, playMoment: nothing, effects: { burst: nothing },
  }) as unknown as { busyMs: number; startBusy(verb: string, ms: number, tick: number): void; dropWork(): void; stepEndsWork?(s: Session): void; walk(s: Session, ms: number): void };
  session.on('busy', ({ verb, ms }) => world.startBusy(verb, ms, session.tick));
  const heard: string[] = [];
  session.on('events', (events) => heard.push(...events.map((e) => e.e)));
  return {
    world, session, body, heard,
    frame() {
      session.advance(17);
      world.stepEndsWork?.(session);
      world.walk(session, FRAME);
    },
    until(ms: number) { for (const end = session.tick + ms; session.tick < end;) this.frame(); },
  };
}

/** Frames from now until her body has moved. */
function framesToMove(r: ReturnType<typeof rig>): number {
  const from = [r.body.x, r.body.y];
  for (let n = 1; n < 1000; n++) {
    r.frame();
    if (r.body.x !== from[0] || r.body.y !== from[1]) return n;
  }
  return Infinity;
}

/** The state without its clocks, which go on. */
const whole = (s: State) => serialize({ ...s, tick: 0 } as State);
const begin = (r: ReturnType<typeof rig>, verb: Works): number => {
  const did = r.session.act(WORKS[verb](r.session));
  if (!did.ok) throw new Error(`${verb}: ${did.error}`);
  const busy = did.events.find((e) => e.e === 'busy');
  if (busy?.e !== 'busy') throw new Error(`${verb} is no work`);
  return busy.ms;
};

describe('a direction pressed half way', () => {
  test('a step away from lighting keeps the two laid logs', () => {
    const r = rig();
    const pile = { at: [13, 12] as [number, number], logs: ['core/log', 'core/log'] };
    r.session.state.player.pile = pile;
    const lit = r.session.act({ t: 'light', at: [...HER] });
    if (!lit.ok) throw new Error(lit.error);
    expect(r.session.state.player.pile).toBeUndefined();
    expect(r.session.shown?.player.pile).toEqual(pile);
    way = [-1, 0];
    expect(framesToMove(r) * FRAME).toBeLessThanOrEqual(100);
    expect(r.session.state.player.pile).toEqual(pile);
    expect(r.session.state.player.own).toBeNull();
  });

  test.each(Object.keys(WORKS) as Works[])('ends a %s: she moves within 100 ms and all that was put in is back', (verb) => {
    const r = rig();
    const before = whole(r.session.state);
    const ms = begin(r, verb);
    expect(whole(r.session.state)).not.toBe(before);
    r.until(ms / 2);
    expect(r.session.busy).toBe(true);
    // a quarter turn from the way she faces
    way = [-1, 0];
    const waited = framesToMove(r);
    expect(waited * FRAME).toBeLessThanOrEqual(100);
    // she is as quick off as from standing with nothing in her hands
    const idle = rig();
    way = [0, 0];
    idle.until(ms / 2);
    way = [-1, 0];
    expect(waited).toBe(framesToMove(idle));
    expect(whole(r.session.state)).toBe(before);
    expect(r.world.busyMs).toBe(0);
    r.until(ms);
    expect(r.heard.filter((e) => ['craft', 'item', 'miss', 'build', 'fire', 'restore', 'dress', 'xp'].includes(e))).toEqual([]);
  });

  test.each(Object.keys(WORKS) as Works[])('after a %s is done takes nothing back', (verb) => {
    const r = rig();
    const ms = begin(r, verb);
    const done = whole(r.session.state);
    r.until(ms + 20);
    way = [0, -1];
    r.frame();
    expect(whole(r.session.state)).toBe(done);
  });

  test('held since before the work, or pressed behind a window, does not end it; let go and pressed again it does', () => {
    const r = rig();
    way = [1, 0];
    begin(r, 'craft');
    r.until(300);
    blocking = true;
    way = [0, -1];
    r.until(100);
    blocking = false;
    r.until(100);
    expect(r.session.busy).toBe(true);
    way = [0, 0];
    r.frame();
    way = [0, -1];
    r.frame();
    expect(r.session.busy).toBe(false);
  });

  test('a half turn is as quick off as from standing', () => {
    const r = rig();
    begin(r, 'craft');
    r.until(300);
    const idle = rig();
    way = [0, -1];
    expect(framesToMove(r)).toBe(framesToMove(idle));
  });

  test('a wobble of a thumb already pushed is no press', () => {
    const r = rig();
    way = [0.9, 0.1];
    begin(r, 'craft');
    for (let i = 0; i < 20; i++) {
      way = [0.9, i % 2 ? 0.3 : -0.3];
      r.frame();
    }
    expect(r.session.busy).toBe(true);
  });
});

test('starting and stopping a craft wins nothing: the luck is the same each time, and is not shown before the work lands', () => {
  const once = rig();
  begin(once, 'craft');
  const got = ({ session: { state: { player: p } } }: ReturnType<typeof rig>) => ({ bag: p.bag, xp: p.xp, made: p.made, tries: p.tries, wear: p.wear, gold: p.gold });
  const fair = structuredClone(got(once));
  const r = rig();
  for (let i = 0; i < 20; i++) {
    const bag = { ...r.session.state.player.bag };
    begin(r, 'craft');
    expect(r.session.shown.player.bag).toEqual(bag);
    way = [0, 0];
    r.frame();
    way = [0, i % 2 ? 1 : -1];
    r.frame();
    expect(r.session.busy).toBe(false);
    r.session.pos = [...HER];
    r.session.state = { ...r.session.state, player: { ...r.session.state.player, at: [...HER] } };
    way = [0, 0];
    r.frame();
  }
  begin(r, 'craft');
  expect(got(r)).toEqual(fair);
});

/** Just enough of a page for the game's own windows to be built and read. */
class El {
  children: (El | string)[] = [];
  className = '';
  innerHTML = '';
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  listeners: Record<string, (event: { currentTarget: El }) => void> = {};
  classList = { add: () => undefined, remove: () => undefined, toggle: () => false, contains: () => false };
  style = { setProperty: () => undefined, removeProperty: () => undefined };
  parentElement: El | null = null;
  append(...c: (El | string)[]) { this.children.push(...c); }
  prepend(...c: (El | string)[]) { this.children.unshift(...c); }
  replaceChildren(...c: (El | string)[]) { this.children = c; }
  hidden = false;
  setAttribute(k: string, v: string) { this.attrs[k] = v; if (k === 'hidden') this.hidden = true; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  removeAttribute(k: string) { delete this.attrs[k]; }
  addEventListener(name: string, listener: (event: { currentTarget: El }) => void) { this.listeners[name] = listener; }
  removeEventListener() { /* nobody presses here */ }
  clientWidth = 0;
  clientHeight = 0;
  querySelector(q: string): El | null { return this.all.find((e) => q === `.${e.className}`) ?? null; }
  querySelectorAll(): never[] { return []; }
  getContext(): null { return null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  closest(): null { return null; }
  contains() { return false; }
  before() { /* nothing stands before it */ }
  focus() { /* nothing to focus */ }
  remove() { /* the test lets it go */ }
  get all(): El[] { return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all] : [])); }
}

describe('a window opened during work', () => {
  beforeEach(() => {
    const document = { createElement: () => new El(), createElementNS: () => new El(), createTextNode: (t: string) => t, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => undefined, body: new El(), documentElement: new El(), hidden: false };
    const matchMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });
    vi.stubGlobal('Node', El);
    vi.stubGlobal('HTMLElement', El);
    vi.stubGlobal('Image', El);
    vi.stubGlobal('document', document);
    vi.stubGlobal('matchMedia', matchMedia);
    vi.stubGlobal('requestAnimationFrame', () => 0);
    vi.stubGlobal('ResizeObserver', class { observe() { /* no sizes here */ } disconnect() { /* no sizes here */ } });
    vi.stubGlobal('window', { matchMedia, setTimeout: () => 0, clearTimeout: () => undefined, addEventListener: () => undefined, removeEventListener: () => undefined, requestAnimationFrame: () => 0, location: { search: '' }, innerWidth: 1280, innerHeight: 720 });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** The real UI's own panel, push and pop over the rig's session. */
  function page(r: ReturnType<typeof rig>) {
    const layers: Layer[] = [];
    const nothing = () => undefined;
    const ui = Object.assign(Object.create(UI.prototype) as object, { layers, root: new El(), waiting: new Map(), holdCheer: nothing, renderHud: nothing, runBandSoon: nothing, closeMinimap: nothing, setPrompt: nothing, runBand: nothing, toast: vi.fn(), bar: { el: {}, windowOpened: nothing, placeLine: nothing } }) as unknown as UI;
    // the panel is the UI's own business: the test presses its button
    const { panel } = ui as unknown as { panel(open: () => void): void };
    app.ui = ui;
    app.bundle = b;
    app.session = r.session;
    app.world = r.world as unknown as typeof app.world;
    return {
      open(window: (ui: UI) => void): El {
        panel.call(ui, () => window(ui));
        expect(layers).toHaveLength(1);
        return layers[0]!.el as unknown as El;
      },
      close() { ui.pop(layers[0]!); },
    };
  }
  /** What the open bag holds, as its cells name it, a cell a thing: "Log, 1". */
  const cells = (el: El) => el.all.filter((e) => e.attrs['data-item']).map((e) => e.attrs['aria-label']!).sort();
  /** `ms` of real time, a frame at a time; what the game's clock ran of it. */
  const real = (r: ReturnType<typeof rig>, ms: number) => {
    const from = r.session.tick;
    for (let t = 0; t < ms; t += 17) r.frame();
    return r.session.tick - from;
  };

  test.each([
    ['indoors', true, 'down', 3, true],
    ['away from the ring with reserved logs', false, 'right', 2, true],
    ['away from the ring with a spare log', false, 'right', 3, false],
    ['facing the ring with reserved logs', false, 'down', 2, false],
  ] as const)('Gear shows whether a fire can be laid %s', (_where, indoors, facing, logs, disabled) => {
    const r = rig();
    r.session.state.player.bag['core/log'] = logs;
    r.session.state.player.quests['core/first-fire'] = 'active';
    r.session.facing = facing;
    const room = { sleeping: false };
    Object.assign(r.world, { room: indoors ? room : undefined });
    const ui = page(r);
    const el = ui.open(openBag);
    const log = el.all.find((e) => e.attrs['data-item'] === 'core/log')!;
    vi.stubGlobal('innerWidth', 1280);
    vi.stubGlobal('innerHeight', 720);
    log.listeners.click!({ currentTarget: log });
    const lay = el.all.find((e) => e.children.includes('Lay a fire'));
    expect(lay).toBeDefined();
    expect(lay?.getAttribute('disabled') !== null).toBe(disabled);
    ui.close();
    if (indoors) {
      const world = app.world!;
      world.startLayingFire?.('core/log');
      expect(world.cancelLayingFire?.()).toBe(false);
    }
  });

  test.each([
    ['ring', [12, 13], true], ['ring', [12, 13], false], ['wild', [13, 12], false],
  ] satisfies [string, [number, number], boolean][])('%s ignition sounds only when the work lands (tile: %j, cancel: %s)', (place, at, cancel) => {
    const r = rig();
    page(r);
    r.session.state.player.pile = { at, logs: ['core/log', 'core/log'] };
    const near = vi.spyOn(sound, 'near').mockImplementation(() => undefined);
    r.session.on('events', (events) => feedback(new El() as unknown as HTMLElement, events.filter((event) => event.e === 'build' || event.e === 'fire')));
    try {
      const lit = r.session.act({ t: 'light', at: [...HER] });
      if (!lit.ok) throw new Error(lit.error);
      r.until(100);
      expect(r.session.busy).toBe(true);
      expect(near).not.toHaveBeenCalledWith('fire-lit');
      if (cancel) way = [-1, 0];
      while (r.session.busy) r.frame();
      const litAtEnd = place === 'ring' ? r.session.state.player.camp.includes('core/campfire') : r.session.state.player.own !== null;
      expect(litAtEnd).toBe(!cancel);
      expect(near.mock.calls.filter(([id]) => id === 'fire-lit')).toHaveLength(cancel ? 0 : 1);
    } finally {
      near.mockRestore();
    }
  });

  test.each([['map', openMap], ['menu', openMenu], ['bag', openBag]] as const)('a build of 12 s waits under the %s and goes on: it ends after 12 s of played time with nothing lost', (_name, window) => {
    const camp = b.camps['core/campfire']!;
    const was = b;
    b = { ...b, camps: { ...b.camps, 'core/campfire': { ...camp, active_ms: 12_000 } } } as Bundle;
    try {
      const r = rig();
      const ui = page(r);
      const from = r.session.tick;
      expect(begin(r, 'build')).toBe(12_000);
      const done = whole(r.session.state);
      real(r, 6000);
      const el = ui.open(window);
      if (window === openBag) expect(cells(el).filter((c) => c === 'Log, 1')).toHaveLength(4);
      expect(real(r, 5000)).toBe(0);
      ui.close();
      expect(r.session.busy).toBe(true);
      expect(r.heard).not.toContain('build');
      while (r.session.busy) r.frame();
      expect(r.session.tick - from).toBeGreaterThanOrEqual(12_000);
      expect(r.session.tick - from).toBeLessThanOrEqual(12_017);
      r.frame();
      expect(r.heard).toContain('build');
      expect(whole(r.session.state)).toBe(done);
      expect(r.session.state.player.bag['core/log'] ?? 0).toBeLessThan(4);
    } finally {
      b = was;
    }
  });

  test('the bag open during a craft shows what she had before it, neither the made thing nor its class; done, it shows both', () => {
    const idle = rig();
    const before = cells(page(idle).open(openBag));
    const r = rig();
    const ui = page(r);
    begin(r, 'craft');
    real(r, 300);
    expect(cells(ui.open(openBag))).toEqual(before);
    ui.close();
    while (r.session.busy) r.frame();
    expect(cells(ui.open(openBag))).not.toEqual(before);
  });

  test('a step after it closes ends the work and gives all back', () => {
    const r = rig();
    const ui = page(r);
    const before = whole(r.session.state);
    begin(r, 'build');
    real(r, 300);
    ui.open(openMap);
    real(r, 500);
    ui.close();
    real(r, 100);
    expect(r.session.busy).toBe(true);
    way = [-1, 0];
    r.frame();
    expect(r.session.busy).toBe(false);
    expect(whole(r.session.state)).toBe(before);
  });

  test('no window reads the state past `shownOf`', () => {
    for (const file of ['panels', 'levelup', 'tree']) expect(readFileSync(new URL(`../src/ui/${file}.ts`, import.meta.url), 'utf8'), file).not.toMatch(/\b(?:s|session!?\??)\.state\b/);
  });
});

test('a report of where she stands goes on under the work: a step still ends it, and what the world did to her stays', () => {
  const r = rig();
  const { log } = (r.session as unknown as { opening: { log: { a: Action }[] } }).opening;
  begin(r, 'craft');
  r.until(300);
  const bag = { ...r.session.state.player.bag };
  r.session.report(r.session.pos, true);
  const reported = r.session.tick;
  r.until(100);
  way = [-1, 0];
  r.frame();
  expect(r.session.busy).toBe(false);
  expect(r.session.state.player.bag).not.toEqual(bag);
  expect(r.session.state.tick).toBe(reported);
  // the log a sign-up replays holds the report and not the craft
  expect(log.map((e) => e.a.t)).toEqual(['start', 'move']);
});

test('a jump pressed during a craft and a direction 100 ms later: she is free, the work comes back, and the jump is played once, that way', async () => {
  const r = rig();
  const before = whole(r.session.state);
  begin(r, 'craft');
  r.until(700);
  const jumps: Action[] = [];
  const act = r.session.act.bind(r.session);
  r.session.act = (action: Action) => {
    if (action.t === 'jump') jumps.push(action);
    return act(action);
  };
  const world = Object.assign(r.world, { kept: new KeptPress(), playClip: () => false, figureIsClipFigure: () => true }) as unknown as {
    hop: unknown; keepPress(x: 'jump'): boolean; jump(): void; stepEndsWork(s: Session): void; hopFrame(s: Session, ms: number): number; walk(s: Session, ms: number): void; playKept(s: Session, ms: number): void; time: { now: number };
  };
  // the update's own order
  const frame = async () => {
    r.session.advance(17);
    world.time.now += FRAME;
    world.stepEndsWork(r.session);
    world.walk(r.session, world.hopFrame(r.session, FRAME));
    world.playKept(r.session, FRAME);
    await Promise.resolve();
    await Promise.resolve();
  };
  expect(world.keepPress('jump')).toBe(true);
  for (let i = 0; i < 6; i++) await frame();
  expect(jumps).toEqual([]);
  expect(r.session.busy).toBe(true);
  way = [-1, 0];
  await frame();
  expect(jumps).toEqual([{ t: 'jump', at: [HER[0] - 1, HER[1]] }]);
  expect(world.hop).not.toBeNull();
  expect(r.session.state.player.bag).toEqual((JSON.parse(before) as State).player.bag);
  for (let i = 0; i < 90; i++) await frame();
  expect(jumps).toHaveLength(1);
  expect(r.body.x).toBeLessThan((HER[0] - 1) * 64);
  expect(r.heard.filter((e) => ['craft', 'item', 'miss', 'xp'].includes(e))).toEqual([]);
});

describe('the land during work', () => {
  /** A picture the layers can lay down: what is asked of it is kept, the rest is its own answer. */
  const picture = () => {
    const seen = { visible: true, scale: 1, alpha: 1 };
    const img: Record<string, unknown> = {
      seen, width: 64, height: 64, texture: { key: '' },
      setVisible(v: boolean) { seen.visible = v; return self; },
      setScale(v: number) { seen.scale = v; return self; },
      setAlpha(v: number) { seen.alpha = v; return self; },
      getData: () => undefined,
    };
    const self: unknown = new Proxy(img, { get: (t, key) => key in t ? t[key as string] : () => self });
    return self as { seen: typeof seen };
  };

  /** The rig's scene with the things of the land it draws: the camp's fire, the mend's picture, her own fire, and what lies dressed. */
  function land(r: ReturnType<typeof rig>) {
    const camp = picture();
    const restored: string[] = [];
    const lain: { id: number; scale: number }[] = [];
    const own = { spr: picture(), flame: picture(), nightLight: picture(), air: [], own: undefined, stage: 'out', stageRise: newFireRise(), answerAt: -Infinity, fedAt: -Infinity, answer: {}, lit: '', unlit: '', baseDepth: 0 };
    const none = { refresh() { /* not looked at here */ } };
    const world = Object.assign(r.world, {
      night: 0, fires: new Map([[OWN_FIRE, own]]), risingFires: new Set(), campRises: new Map(), lampPosts: [], fireSide: [], effects: { has: () => false }, ringFires: new Map(), campFireAir: new Map(), campArt: new Map([['core/campfire', camp]]), campLit: new Set<string>(),
      campCycles: new Map(), embers: new Map(), campGlows: new Map(), campLights: new Map(), restoreArt: new Map(), stormLamps: 0, stormAhead: false,
      tweens: { killTweensOf() { /* none run here */ }, add() { /* none run here */ } }, refreshNodes() { /* not looked at here */ },
      fireCasts: () => false, campfireFlame: () => undefined, piles: none, stones: none, snares: none, packs: none,
      carcasses: { refresh(state: PublicState, tick: number) { lain.splice(0, lain.length, ...carcassLooks(b, state, tick).map(({ id, scale }) => ({ id, scale }))); } },
    }) as unknown as { refresh(): void; fires: Map<string, { stage: string }>; campLit: Set<string>; fireLights(s: Session): unknown[] };
    app.painted = { placesRestored: (ids: string[]) => { restored.splice(0, restored.length, ...ids); }, hearthBuilt: () => undefined, seatSprite: () => undefined, holdsWalk: () => false, hold: new Set() } as unknown as typeof app.painted;
    r.session.on('change', () => world.refresh());
    return () => {
      // the beat of a quarter second, and whatever the state's own changes redrew
      world.refresh();
      return JSON.stringify({ fire: world.fires.get(OWN_FIRE)!.stage, camp: [...world.campLit], mended: restored, lain });
    };
  }
  const half = (r: ReturnType<typeof rig>, ms: number) => { for (const end = r.session.tick + ms / 2; r.session.tick < end;) r.frame(); };

  test.each(['kindle', 'dress', 'build', 'restore'] as const)('a %s half done draws the land as before it, across an hour that turns too; a step leaves it so, and the end shows it done', (verb) => {
    const r = rig();
    const drawn = land(r);
    const before = drawn();
    const ms = begin(r, verb);
    expect(drawn(), 'as it begins').toBe(before);
    half(r, ms);
    // what an hour's turn or a bite does: the state is read again half way
    (r.session as unknown as { emit(e: 'change', p: undefined): void }).emit('change', undefined);
    expect(drawn(), 'half way').toBe(before);
    way = [-1, 0];
    r.frame();
    expect(r.session.busy).toBe(false);
    expect(drawn(), 'after a step').toBe(before);

    way = [0, 0];
    const whole = rig();
    const shows = land(whole);
    begin(whole, verb);
    while (whole.session.busy) whole.frame();
    whole.frame();
    expect(shows(), 'at the end').not.toBe(before);
  });

  test('a fire being laid does not crackle until it burns', () => {
    const r = rig();
    const world = Object.assign(r.world, { player: { x: 12.5 * T, y: 13 * T }, crackleGain: () => 1, fires: new Map(), fireAnswers: false, hearThreats: () => undefined }) as unknown as { hearPlace(s: Session): void; crackle: { level: number } };
    const heard = () => { world.hearPlace(r.session); return world.crackle.level; };
    const ms = begin(r, 'kindle');
    expect(heard()).toBe(0);
    half(r, ms);
    expect(heard()).toBe(0);
    while (r.session.busy) r.frame();
    r.frame();
    expect(heard()).toBeGreaterThan(0);
  });

  test('the scene draws none of the land past `shownOf`', () => {
    const scene = readFileSync(new URL('../src/scenes/world.ts', import.meta.url), 'utf8');
    expect(scene.match(/(firesideAt|soundscape|fireStage|fireBurns|mistClears)\(this\.b, s\.state|carcasses\S*\.refresh\(s\.state/g)).toBeNull();
  });
});
