/**
 * Her sheets come in a band a frame while she plays (public #1019, sheet-queue.ts): the page's loader laid each whole, three times over, inside its load event, and the first
 * seconds after the waking stopped for it.
 */
import type { Bundle, SpriteInfo } from '@game/kernel';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import bundle from '../src/generated/bundle.json';
import { app } from '../src/app';
import type { ClipSprites } from '../src/clips';
import { GAIT_VERB, clipFor, gaitSheets, isGaitSheet, isShownGait, raceClips } from '../src/clips';
import { figureSheets } from '../src/figure-base';
import { smoothKit } from '../src/kit-smooth';
import { castFactor, castScaled } from '../src/painted-scale';
import { WorldScene } from '../src/scenes/world';
import { bandsLaid } from '../src/tex-bands';
import type { SheetAsk, SheetMade } from '../src/sheet-worker';

const { stub } = vi.hoisted(() => {
  const any: unknown = new Proxy(class {}, {
    get: (target, key) => (key === 'then' || key === Symbol.iterator ? undefined : key === 'prototype' ? target.prototype : key === Symbol.toPrimitive ? () => 0 : any),
    apply: () => any,
    set: () => true,
  });
  return { stub: any };
});
vi.mock('phaser', () => {
  const real: Record<string | symbol, unknown> = { Textures: { FilterMode: { NEAREST: 1, LINEAR: 0 }, Events: { ADD: 'addtexture' } } };
  return new Proxy({ default: stub, ...real } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? stub)), has: () => true });
});

const b = { ...bundle, sprites: castScaled({ ...bundle.sprites } as unknown as Record<string, SpriteInfo>) } as unknown as Bundle;
const sprites = b.sprites as unknown as ClipSprites;
const player = (race: string) => ({ player: { race, look: 0, worn: {}, restored: [], bag: {}, attrs: {} } }) as unknown as Parameters<typeof figureSheets>[1];
const keyOf = (url: string): string => Object.keys(sprites).find((k) => new URL(sprites[k]!.url, 'http://game/').href === url)!;
const LINEAR = 9729;
const NEAREST = 9728;
/** sheet-queue.ts `LATE_MS` */
const LATE_MS = 15_000;

interface Store { key?: string; bands: number; whole: number; freed: boolean; min: number; mag: number; w: number; h: number; pixels: unknown; update(): void }

/** The page round the queue: the graphics card's calls written down, a worker that answers when told, a loader that brings sheets when told. */
function page(webgl = true) {
  const stores: Store[] = [];
  let bound: Store | undefined;
  const listeners: ((key: string) => void)[] = [];
  const steps: (() => void)[] = [];
  const made = new Map<string, { store: Store; image?: unknown; frames: (string | number)[]; scaleMode: number; smoothPixelArt: unknown }>();
  const gl = {
    TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3, TEXTURE_MIN_FILTER: 4, TEXTURE_MAG_FILTER: 5, LINEAR, NEAREST,
    texSubImage2D: (_t: number, _l: number, _x: number, _y: number, _f: number, _u: number, src: { bad?: boolean }) => {
      if (src.bad) throw new Error('lost');
      bound!.bands++;
    },
    texParameteri: (_t: number, name: number, value: number) => void (name === 4 ? (bound!.min = value) : (bound!.mag = value)),
  };
  const renderer = {
    gl, glTextureUnits: { bind: (t: Store) => void (bound = t) }, glWrapper: { updateTexturing: () => undefined },
    createTextureFromSource: (_s: null, w: number, h: number) => {
      const store = { bands: 0, whole: 0, freed: false, min: NEAREST, mag: NEAREST, w, h, width: w, height: h, pixels: null as unknown, flipY: true, pma: true, update: () => void store.whole++, generateMipmap: () => undefined, destroy: () => void (store.freed = true) };
      stores.push(store);
      return store;
    },
  };
  const game = { events: { on: (_e: string, f: () => void) => steps.push(f) }, ...(webgl ? { renderer } : {}) } as Record<string, unknown>;
  const textures = {
    game,
    exists: (k: string) => made.has(k),
    get: (k: string) => made.get(k)!,
    remove: (k: string) => { made.get(k)!.store.freed = true; made.delete(k); },
    getTextureKeys: () => [...made.keys()],
    on: (_e: string, f: (k: string) => void) => listeners.push(f),
    addGLTexture: (key: string, store: Store) => {
      const source = { image: undefined as unknown, scaleMode: 1 };
      const t = {
        store, frames: [] as (string | number)[], smoothPixelArt: null, source: [source],
        get image() { return source.image; },
        get scaleMode() { return source.scaleMode; },
        // the engine's own: the filter goes to the wrapper by an upload of its pixels, and the source remembers it
        setFilter: (f: number) => { store.update(); source.scaleMode = f; },
        add: (f: string | number) => void t.frames.push(f),
      };
      store.key = key;
      store.update(); // the filter call a new source makes in a pixel-art game
      made.set(key, t);
      for (const l of listeners) l(key);
      return t;
    },
  };
  game.textures = textures;
  const asked: SheetAsk[] = [];
  const dropped: number[] = [];
  const workers: { onmessage?: (e: { data: SheetMade }) => void; onerror?: () => void; dead?: boolean }[] = [];
  vi.stubGlobal('Worker', class {
    constructor() { workers.push(this as (typeof workers)[number]); }
    postMessage(a: SheetAsk | { drop: number }) { if ('drop' in a) dropped.push(a.drop); else asked.push(a); }
    terminate() { (this as { dead?: boolean }).dead = true; }
  });
  vi.stubGlobal('createImageBitmap', () => undefined);
  vi.stubGlobal('Image', class { onload?: () => void; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
  const closed = { n: 0, of: 0 };
  /** The worker's answer to an ask. */
  const answer = async (a: SheetAsk, bad = false): Promise<void> => {
    const info = sprites[keyOf(a.url)]!;
    const rows = Math.ceil(info.frames / Math.floor(2048 / info.w));
    const w = Math.min(info.frames, Math.floor(2048 / info.w)) * info.w;
    const h = rows * info.h;
    const n = Math.ceil(h / a.rows);
    closed.of += n;
    const bands = Array.from({ length: n }, (_, i) => {
      let open = true;
      return { y: Math.max(0, h - (i + 1) * a.rows), bitmap: { bad, height: a.rows, close: () => { if (open) closed.n++; open = false; } } as unknown as ImageBitmap };
    });
    workers.at(-1)!.onmessage!({ data: { id: a.id, bands, file: {} as Blob, w, h } });
    await Promise.resolve();
    await Promise.resolve();
  };
  const loader: string[] = [];
  let at = 0;
  let complete: (() => void)[] = [];
  const load = { spritesheet: (k: string) => void loader.push(k), once: (_e: unknown, f: () => void) => void complete.push(f), isLoading: () => true, start: () => undefined };
  return {
    textures, stores, made, asked, dropped, closed, loader, load, game: game as never, answer,
    joined: listeners,
    bandsLaidSoFar: () => stores.reduce((n, s) => n + s.bands, 0),
    whole: () => stores.reduce((n, s) => n + s.whole, 0),
    step: () => steps.forEach((f) => f()),
    fail: (a: SheetAsk) => workers.at(-1)!.onmessage!({ data: { id: a.id, w: 0, h: 0 } }),
    die: () => workers.at(-1)!.onerror!(),
    loaded: (key: string) => { made.set(key, { store: {} as Store, frames: [], scaleMode: 1, smoothPixelArt: null }); },
    complete: () => { const all = complete; complete = []; for (const f of all) f(); },
    /** Every ask answered and a frame drawn, until nothing is out or `n` frames went by; the bands each frame laid. */
    async run(n = 400): Promise<number[]> {
      const frames: number[] = [];
      for (let i = 0; i < n; i++) {
        while (at < asked.length) await answer(asked[at++]!);
        const before = this.bandsLaidSoFar();
        this.step();
        frames.push(this.bandsLaidSoFar() - before);
      }
      return frames;
    },
  };
}
type Page = ReturnType<typeof page>;

/** A wait for sheets that never come fails here; it must not hang the run. */
function bounded(): () => void {
  let n = 0;
  return () => {
    if (++n > 2000) throw new Error('the sheets never came');
  };
}

function scene(p: Page, race: string) {
  const contacts: string[][] = [];
  const own: Record<string, unknown> = {
    wolfState: undefined,
    session: undefined, b, unbind: [], look: 'down', time: { now: 100 }, textures: p.textures, load: p.load, torchHeld: false,
    contacts: { ahead: (s: Iterable<readonly [string, number]>) => void contacts.push([...s].map(([k]) => k)) },
    cameras: { main: { startFollow: () => undefined, fadeOut: () => undefined, fadeIn: () => undefined, resetFX: () => undefined } },
    player: { setVisible: () => undefined, texture: { key: '' }, frame: { name: '0' }, flipX: false },
    figure: { stop: () => undefined, start: () => undefined, active: false },
    showPlayer: () => undefined, carryFigure: () => false, stepOutOfBlocks: () => false, placePlayer: () => undefined, refresh: () => undefined, faceFrame: () => undefined, drawClip: () => undefined,
    room: undefined, entering: false, peek: { active: false, end: () => undefined }, wakeHeld: undefined, restLoop: undefined, hazards: [], fires: new Map(), campFireAir: new Map(), falling: false,
  };
  const world = new Proxy(own, {
    get: (t, k, receiver) => (k in t ? t[k as string] : k in WorldScene.prototype ? Reflect.get(WorldScene.prototype, k, receiver) : stub),
    set: (t, k, v) => ((t[k as string] = v), true),
  }) as unknown as { bind(s: unknown): void; askFigure(race: string, look: number): void; holdWake(s: unknown): boolean; playClip(verb: string): boolean };
  const session = (of: string) => ({ state: player(of), started: true, facing: 'down', pos: [9, 9], tick: 0, on: () => () => undefined });
  const first = session(race);
  return { world, contacts, session, bind: (s: unknown = first) => world.bind(s), light: () => world.holdWake(first) };
}
const clipsOf = (race: string) => raceClips(sprites, race).map(([k]) => k);

beforeEach(() => {
  vi.stubGlobal('window', { location: { search: '' } });
  vi.stubGlobal('location', { search: '', href: 'http://game/' });
  app.painted = stub as typeof app.painted;
  app.ui = { blocking: false } as typeof app.ui;
});
afterEach(() => {
  delete app.painted;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('her sheets come in while she plays', () => {
  it.each(['core/human', 'core/elf', 'core/skeleton'])('%s: every sheet comes, none through the loader, one band a frame once she can move, and nothing goes up whole or twice', async (race) => {
    const p = page();
    const w = scene(p, race);
    w.bind();
    expect(p.loader).toEqual([]);
    let n = 0;
    while (w.light() && n++ < 60) await p.run(1);
    const dark = p.bandsLaidSoFar();
    const frames = await p.run();
    expect(Math.max(...frames)).toBe(1);
    expect(dark).toBeGreaterThan(0);
    expect(clipsOf(race).filter((k) => !p.made.has(k))).toEqual([]);
    expect(p.whole()).toBe(0);
    expect(p.stores).toHaveLength(p.made.size);
    expect(p.closed.n).toBe(p.closed.of);
  });

  it('a sheet has the cells the engine cuts, and the picture the page\'s readers draw from', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    await p.run();
    for (const key of clipsOf('core/human')) {
      const t = p.made.get(key)!;
      const info = sprites[key]!;
      expect(t.frames).toEqual(Array.from({ length: Math.floor(t.store.w / info.w) * Math.floor(t.store.h / info.h) }, (_, i) => i));
      expect(t.frames.length).toBeGreaterThanOrEqual(info.frames);
      expect(t.image).toBeDefined();
    }
  });

  it('at a straight frame a figure\'s sheet is sampled smooth on the card, not only by its name', async () => {
    const p = page();
    const saved = [...castFactor];
    for (const k of clipsOf('core/human')) castFactor.set(k, 1);
    smoothKit(p.game, false, true);
    scene(p, 'core/human').bind();
    await p.run();
    const t = p.made.get(clipsOf('core/human')[0]!)!;
    expect([t.scaleMode, t.smoothPixelArt, t.store.min, t.store.mag]).toEqual([0, true, LINEAR, LINEAR]);
    expect(p.whole()).toBe(0);
    castFactor.clear();
    for (const [k, v] of saved) castFactor.set(k, v);
  });

  it('where the frame is not smooth it stays nearest', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    await p.run();
    expect(p.stores.every((s) => s.min === NEAREST && s.mag === NEAREST)).toBe(true);
  });
});

describe('on a slow line the ground comes before her work and fight', () => {
  /** A land whose units round her are still to come; `stands` says they are there. */
  const coming = () => {
    let then: (() => void) | undefined;
    app.painted = new Proxy({}, { get: (_t, k) => (k === 'untilRoundLit' ? (_at: unknown, f: () => void) => ((then = f), true) : (stub as Record<string | symbol, unknown>)[k]) }) as typeof app.painted;
    return { stands: () => then!() };
  };
  const firstOnes = ['run', 'jump', 'hit', 'sneak'];
  const verbs = (p: Page) => new Set(p.asked.map((a) => sprites[keyOf(a.url)]?.clip?.verb));

  it('until the land round her stands only what she stands, walks, runs, jumps and is hit by is sent for; then the rest comes', async () => {
    const land = coming();
    const p = page();
    scene(p, 'core/human').bind();
    await p.run(200);
    for (const verb of firstOnes) expect(verbs(p)).toContain(verb);
    for (const verb of ['fell', 'quarry', 'fish', 'strike', 'guard', 'die', 'slow_walk']) expect(verbs(p)).not.toContain(verb);
    land.stands();
    await p.run();
    expect(clipsOf('core/human').filter((k) => !p.made.has(k))).toEqual([]);
  });

  it('a verb she presses before that is sent for at once, and she keeps today\'s motion until it is here', async () => {
    coming();
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    await p.run(200);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const pressed = clipFor(sprites, 'fell', 'core/human', 'down', 0)!.key;
    const before = p.asked.length;
    expect(w.world.playClip('fell')).toBe(false);
    expect(p.asked.slice(before).map((a) => keyOf(a.url))).toEqual([pressed]);
    await p.run(20);
    expect(p.made.has(pressed)).toBe(true);
    expect(w.world.playClip('fell')).toBe(true);
  });

  it('a lit torch does not wait for work and fight: the copies are asked for once her standing, her gaits and the blow are in, and again with the rest', async () => {
    const land = coming();
    const p = page();
    const w = scene(p, 'core/human');
    const warmed: number[] = [];
    (w.world as unknown as { warmTorch: () => void }).warmTorch = () => void warmed.push(p.made.size);
    w.bind();
    await p.run(200);
    const now = [...figureSheets(b, player('core/human'), ''), ...clipsOf('core/human').filter((k) => firstOnes.includes(sprites[k]?.clip?.verb ?? ''))];
    expect(warmed).toEqual([new Set(now).size]);
    land.stands();
    await p.run();
    expect(warmed).toHaveLength(2);
  });

  it('a land that never comes does not keep them for good', async () => {
    coming();
    const p = page();
    scene(p, 'core/human').bind();
    await p.run(200);
    const now = performance.now();
    const before = p.asked.length;
    vi.spyOn(performance, 'now').mockReturnValue(now + 30_001);
    p.step();
    // let go, they come as they always did: two out at a time, one band a frame
    expect(p.asked.length - before).toBe(2);
    const frames = await p.run();
    expect(Math.max(...frames)).toBe(1);
    expect(clipsOf('core/human').filter((k) => !p.made.has(k))).toEqual([]);
  });
});

describe('what comes first', () => {
  it('the sheets she stands and walks on, then her gaits, then work and fight; two out at a time, three for her own', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    const own = figureSheets(b, player('core/human'), '');
    expect(p.asked.map((a) => keyOf(a.url))).toEqual(own.slice(0, 3));
    await p.run();
    const order = p.asked.map((a) => keyOf(a.url));
    expect(order.slice(0, own.length)).toEqual(own);
    const gaits = gaitSheets(sprites, 'core/human').map(([k]) => k);
    const lastGait = Math.max(...gaits.map((k) => order.indexOf(k)));
    const work = order.indexOf(clipFor(sprites, 'fell', 'core/human', 'down')!.key);
    expect(work).toBeGreaterThan(lastGait);
  });

  it('a gait no walk is drawn from waits behind everything she can show; the sheet she walks on is among the first', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    await p.run();
    const order = p.asked.map((a) => keyOf(a.url));
    const own = figureSheets(b, player('core/human'), '');
    // she sets off in the slow walk, whatever sheet it is drawn from (`GAIT_VERB`)
    for (const dir of ['left', 'down', 'up'] as const) expect(own).toContain(clipFor(sprites, GAIT_VERB.slow_walk, 'core/human', dir)!.key);
    const unshown = clipsOf('core/human').filter((k) => isGaitSheet(sprites[k]) && !isShownGait(sprites[k]));
    // three sheets today; none once the slow walk is drawn from its own again
    expect(unshown).toHaveLength(GAIT_VERB.slow_walk === 'jog' ? 3 : 0);
    expect(order.slice(order.length - unshown.length).sort()).toEqual([...unshown].sort());
  });

  it('the run, the jump and a blow she takes come before the other gaits: nobody presses a blow, so nothing else brings it forward', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    await p.run();
    const order = p.asked.map((a) => keyOf(a.url));
    const own = figureSheets(b, player('core/human'), '');
    const verbOf = (key: string) => sprites[key]?.clip?.verb;
    const seen = [...new Set(order.filter((k) => !own.includes(k)).map(verbOf))];
    expect(seen.slice(0, 3)).toEqual(['run', 'jump', 'hit']);
    // every view of the three is asked for before the next verb's first
    const three = order.map((k, i) => (['run', 'jump', 'hit'].includes(verbOf(k) ?? '') ? i : -1)).filter((i) => i >= 0);
    expect(three).toHaveLength(9);
    expect(Math.max(...three)).toBe(own.length + 8);
  });

  it('a sheet counts as out until its last band is laid', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    await p.answer(p.asked[0]!);
    await p.answer(p.asked[1]!);
    await p.answer(p.asked[2]!);
    expect(p.asked).toHaveLength(3);
  });

  it('a verb that is pressed goes ahead of what nobody asked for, and is laid even in a frame the land lays in', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    const own = figureSheets(b, player('core/human'), '');
    let at = 0;
    const wait = bounded();
    while (own.some((k) => !p.made.has(k))) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    const pressed = clipFor(sprites, 'fell', 'core/human', 'down', 0)!.key;
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(p.made.has(pressed)).toBe(false);
    const before = p.asked.length;
    expect(w.world.playClip('fell')).toBe(false);
    expect(p.asked.slice(before).map((a) => keyOf(a.url))).toEqual([pressed]);
    await p.answer(p.asked[before]!);
    const bands = Math.ceil((sprites[pressed]!.h * Math.ceil(sprites[pressed]!.frames / Math.floor(2048 / sprites[pressed]!.w))) / 128);
    for (let i = 0; i < bands; i++) {
      bandsLaid.n++; // the land's
      p.step();
    }
    expect(p.made.has(pressed)).toBe(true);
  });

  it('the run, the jump and a blow she takes stand like a pressed verb: three out at a time, a band in every frame, the land\'s or not; a verb really pressed still goes before them', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    const own = figureSheets(b, player('core/human'), '');
    let at = 0;
    const wait = bounded();
    while (own.some((k) => !p.made.has(k))) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    const verbs = p.asked.slice(own.length).map((a) => sprites[keyOf(a.url)]!.clip!.verb);
    expect(verbs).toEqual(['run', 'run', 'run']);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    w.world.playClip('fell');
    expect(keyOf(p.asked.at(-1)!.url)).toBe(clipFor(sprites, 'fell', 'core/human', 'down', 0)!.key);
    await p.answer(p.asked[at]!);
    bandsLaid.n++; // the land's
    const before = p.bandsLaidSoFar();
    p.step();
    expect(p.bandsLaidSoFar() - before).toBe(1);
  });

  it('a jump pressed while the three run sheets are out is asked for at once, though it stood in the pressed rank already', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    const own = figureSheets(b, player('core/human'), '');
    let at = 0;
    const wait = bounded();
    while (own.some((k) => !p.made.has(k))) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    expect(p.asked.slice(own.length).map((a) => sprites[keyOf(a.url)]!.clip!.verb)).toEqual(['run', 'run', 'run']);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    w.world.playClip('jump');
    expect(p.asked.slice(own.length + 3).map((a) => keyOf(a.url))).toEqual([clipFor(sprites, 'jump', 'core/human', 'down', 0)!.key]);
  });

  it('what she does frame after frame (a walk, a stone carried) counts as pressed once: a jump pressed after it goes first', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    const hold = w.world as unknown as { pressSheet(doing: string, key: string, held?: boolean): void };
    w.bind();
    const own = figureSheets(b, player('core/human'), '');
    let at = 0;
    const wait = bounded();
    while (own.some((k) => !p.made.has(k))) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    const [carry, sneak] = (['carry', 'sneak'] as const).map((verb) => clipFor(sprites, verb, 'core/human', 'down', 0)!.key);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    // the fourth place is the carry's, so the two after it wait
    hold.pressSheet('carry', carry!, true);
    hold.pressSheet('sneak', sneak!, true);
    w.world.playClip('jump');
    for (let i = 0; i < 3; i++) hold.pressSheet('sneak', sneak!, true);
    const out = p.asked.length;
    await p.answer(p.asked[at]!);
    p.step();
    expect(keyOf(p.asked[out]!.url)).toBe(clipFor(sprites, 'jump', 'core/human', 'down', 0)!.key);
  });

  it('the rest leaves a frame to the land\'s own upload, eight running at the most', async () => {
    const p = page();
    scene(p, 'core/human').bind();
    const own = figureSheets(b, player('core/human'), '');
    let at = 0;
    const wait = bounded();
    while (own.some((k) => !p.made.has(k))) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    // the run, the jump and the blow leave no frame: past them, the rest does
    const first = raceClips(sprites, 'core/human').filter(([, info]) => ['run', 'jump', 'hit'].includes(info.clip!.verb)).map(([k]) => k);
    while (first.some((k) => !p.made.has(k))) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    while (at < p.asked.length) await p.answer(p.asked[at++]!);
    p.step();
    const laid: number[] = [];
    for (let i = 0; i < 18; i++) {
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      const before = p.bandsLaidSoFar();
      bandsLaid.n++;
      p.step();
      laid.push(p.bandsLaidSoFar() - before);
    }
    expect(laid).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });
});

describe('what holds nothing up', () => {
  it('the card picked now does not wait for the cards looked at before it, and none of theirs is asked for as they are let go', () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.world.askFigure('core/human', 0);
    w.world.askFigure('core/elf', 0);
    const before = p.asked.length;
    w.world.askFigure('core/skeleton', 0);
    expect(before).toBe(6);
    expect(p.asked.slice(before).map((a) => keyOf(a.url))).toEqual(figureSheets(b, player('core/skeleton'), '').slice(0, 3));
  });

  it('a title that names her once the game runs takes none of the sheets still to come', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    const own = figureSheets(b, player('core/human'), '');
    w.world.askFigure('core/human', 0);
    await p.run();
    expect(p.asked.length).toBeGreaterThan(own.length);
  });

  it('a request that hangs gives its place up and the loader brings that sheet; its late answer is let go', async () => {
    const p = page();
    const at = vi.spyOn(performance, 'now').mockReturnValue(0);
    scene(p, 'core/human').bind();
    const hung = p.asked.slice(0, 3);
    at.mockReturnValue(LATE_MS);
    p.step();
    expect(p.loader).toEqual([]);
    at.mockReturnValue(LATE_MS + 1);
    p.step();
    expect(p.loader).toEqual(hung.map((a) => keyOf(a.url)));
    expect(p.asked.length).toBeGreaterThan(3);
    // the worker stops fetching what the loader fetches now
    expect(p.dropped).toEqual(hung.map((a) => a.id));
    await p.answer(hung[0]!);
    expect(p.closed.n).toBe(p.closed.of);
  });

  it('the last verb pressed goes before the ones pressed earlier', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const verbs = ['fell', 'quarry', 'strike'] as const;
    for (const verb of verbs) w.world.playClip(verb);
    const own = figureSheets(b, player('core/human'), '');
    await p.run();
    const order = p.asked.map((a) => keyOf(a.url));
    const keys = verbs.map((v) => clipFor(sprites, v, 'core/human', 'down', 0)!.key);
    expect(order.slice(own.length, own.length + 3)).toEqual([...keys].reverse());
  });
});

describe('what waits for her sheets', () => {
  it('the foot contacts are read once every gait is here, not before', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    const gaits = gaitSheets(sprites, 'core/human').map(([k]) => k);
    let at = 0;
    const wait = bounded();
    while (gaits.some((k) => !p.made.has(k))) {
      wait();
      expect(w.contacts).toEqual([]);
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    expect(w.contacts).toEqual([gaits]);
  });

  it('another race half way: the half-laid sheet is never the engine\'s, its storage and its bands are let go, and only the new race comes', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    const own = figureSheets(b, player('core/human'), '');
    let at = 0;
    const half = () => p.stores.find((s) => s.key === undefined && s.bands > 0);
    // past her own sheets a frame lays one band: stop with one laid of several
    const wait = bounded();
    while (own.some((k) => !p.made.has(k)) || !half()) {
      wait();
      while (at < p.asked.length) await p.answer(p.asked[at++]!);
      p.step();
    }
    const left = half()!;
    const late = p.asked.length;
    w.bind(w.session('core/elf'));
    expect(left.freed).toBe(true);
    expect(p.closed.n).toBe(p.closed.of);
    const here = p.made.size;
    // the worker's answer for a sheet let go
    await p.answer(p.asked[late - 1]!);
    expect(p.closed.n).toBe(p.closed.of);
    for (let i = late, n = 0; n < 400; n++) {
      while (i < p.asked.length) await p.answer(p.asked[i++]!);
      p.step();
    }
    expect(left.key).toBeUndefined();
    expect([...p.made.keys()].slice(here).filter((k) => k.includes('/human_'))).toEqual([]);
    expect(clipsOf('core/elf').filter((k) => !p.made.has(k))).toEqual([]);
  });
});

describe('where it cannot be done', () => {
  it('without WebGL the page\'s loader brings every sheet, as before', () => {
    const p = page(false);
    scene(p, 'core/human').bind();
    expect(p.asked).toEqual([]);
    expect(new Set(p.loader)).toEqual(new Set([...figureSheets(b, player('core/human'), ''), ...clipsOf('core/human')]));
  });

  it('a sheet the worker could not have comes by the loader, and the contacts wait for it', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    w.bind();
    p.fail(p.asked[0]!);
    const key = keyOf(p.asked[0]!.url);
    expect(p.loader).toEqual([key]);
    for (let i = 1, n = 0; n < 400; n++) {
      while (i < p.asked.length) await p.answer(p.asked[i++]!);
      p.step();
    }
    expect(clipsOf('core/human').filter((k) => k !== key && !p.made.has(k))).toEqual([]);
    p.loaded(key);
    p.complete();
    expect(w.contacts).toHaveLength(1);
  });

  it('a worker that dies leaves the rest to the loader', () => {
    const p = page();
    scene(p, 'core/human').bind();
    p.die();
    expect(new Set(p.loader)).toEqual(new Set([...figureSheets(b, player('core/human'), ''), ...clipsOf('core/human')]));
  });

  it('a reader that throws once the sheets are in costs no sheet and no frame', async () => {
    const p = page();
    const w = scene(p, 'core/human');
    (w.world as unknown as { contacts: unknown }).contacts = { ahead: () => { throw new Error('no pixels'); } };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    w.bind();
    await p.run();
    expect(warn).toHaveBeenCalled();
    expect(p.loader).toEqual([]);
    expect(clipsOf('core/human').filter((k) => !p.made.has(k))).toEqual([]);
  });

  it('a band that throws ends neither the frame nor the sheet: its storage is let go and the loader brings it', async () => {
    const p = page();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    scene(p, 'core/human').bind();
    await p.answer(p.asked[0]!, true);
    expect(() => p.step()).not.toThrow();
    expect(p.loader).toEqual([keyOf(p.asked[0]!.url)]);
    expect(p.stores[0]!.freed).toBe(true);
    expect(p.closed.n).toBe(p.closed.of);
  });

  it('a throw as a sheet joins takes it out of the textures again, and the loader brings it', async () => {
    const p = page();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let threw = '';
    p.joined.push((key) => {
      if (threw) return;
      threw = key;
      throw new Error('a listener');
    });
    scene(p, 'core/human').bind();
    await p.run();
    expect(p.made.has(threw)).toBe(false);
    expect(p.loader).toEqual([threw]);
    expect([...p.made.values()].some((t) => t.store.freed)).toBe(false);
  });
});
