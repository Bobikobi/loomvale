/**
 * The loose stones are redrawn the moment the kernel accepts an act on one (lift, set down), not on the world's 250 ms timer.
 * Before: after A on a stone the loose stone stayed on the ground for up to 250 ms beside the lift clip's own stone (two stones),
 * and a stone set down appeared up to 250 ms after the hands let go (no stone at all). The real kernel answers the act and the
 * real StoneLayer draws; only Phaser's images are stand-ins. No renderer.
 */
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { type Action, type Bundle, type PublicState, type State, type Tile, newState, step, stoneSpots, torchFireId } from '@game/kernel';
import { loadBundle } from '../../tools/test/helpers/world';
import { ARMS_STONE_KIND, HAND_STONE_KIND } from '../src/stone-art';
import { app } from '../src/app';
import { GainFloats } from '../src/gain-float';
import { torchAhead } from '../src/held-torch';
import { PaintedBark } from '../src/painted-bark';
import { stoneSeatId } from '../src/kit-placement';
import { StoneLayer } from '../src/scenes/stones';
import { TAKE_MS } from '../src/take-flight';
import { WorldScene } from '../src/scenes/world';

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
vi.mock('../src/held-torch', async (original) => ({ ...await original<object>(), torchAhead: vi.fn() }));
vi.mock('../src/painted-scale', () => ({ groundFit: () => 1, spriteFit: () => 1, castFactor: new Map() }));
vi.mock('../src/kitart', async (original) => {
  const real = await original<typeof import('../src/kitart')>();
  const image = (key: string): Record<string, unknown> => {
    const i: Record<string, unknown> = { alive: true, active: true, alpha: 1, x: 0, y: 0, originX: 0.5, originY: 1, scaleX: 1, scaleY: 1, displayWidth: 16, displayHeight: 16, rotation: 0, flipX: false, texture: { key }, frame: { name: 0 } };
    for (const m of ['setLighting', 'setOrigin', 'setScale', 'setVisible', 'setRotation', 'setFlipX']) i[m] = () => i;
    i.setData = (key: string, value: unknown) => Object.assign(i, { data: { ...i.data as object, [key]: value } });
    i.setDepth = (depth: number) => Object.assign(i, { depth });
    i.setPosition = (x: number, y: number) => Object.assign(i, { x, y });
    i.setAlpha = (alpha: number) => Object.assign(i, { alpha });
    i.destroy = () => { i.alive = false; i.active = false; };
    return i;
  };
  return { ...real, kitImage: (_scene: unknown, _x: number, _y: number, key: string) => image(key), baseOf: () => 1 };
});

let base: Bundle;
const ui = app.ui;
afterEach(() => {
  (app as { ui: unknown }).ui = ui;
});
beforeAll(() => {
  base = loadBundle();
});

/** A started player standing on `at`, with a point of might so a large stone can be lifted. */
function standing(at: Tile): State {
  const r = step(base, newState(base, 7), { t: 'start', starter: 'core/forager', name: 'Tess' }, 0);
  if (!r.ok) throw new Error(r.error);
  const state = { ...r.state, player: { ...r.state.player, at: [at[0], at[1]] as Tile } };
  state.player.attrs = { ...state.player.attrs, might: 1 };
  return state;
}

/** The scene's `liftStone` and `setDownStone` over the real kernel and the real stone layer; the act's answer comes as a promise, as the session's does. */
function scene(at: Tile) {
  const faceFrame = vi.fn();
  const session = {
    state: standing(at) as PublicState,
    tick: 0,
    pos: at,
    facing: 'down',
    act: async (a: Action) => {
      const r = step(base, session.state as State, a, session.tick);
      if (r.ok) session.state = r.state;
      return r;
    },
  };
  // the shadow layer as the stone layer uses it: which pictures cast now
  const casting = new Set<unknown>();
  const cast = { add: (img: unknown) => casting.add(img), remove: (img: unknown) => casting.delete(img) };
  /** the shadows of what flies now */
  const shades = new Set<unknown>();
  const ellipse = () => {
    const e: Record<string, unknown> = {};
    for (const m of ['setPosition', 'setAlpha', 'setDepth']) e[m] = () => e;
    e.destroy = () => shades.delete(e);
    shades.add(e);
    return e;
  };
  const layer = new StoneLayer({ add: { ellipse } } as never, base, 0, cast as never);
  const near = { x: 12, y: 30, depth: 30 };
  const world = Object.assign(Object.create(WorldScene.prototype) as Pick<WorldScene, 'liftStone' | 'setDownStone'>, {
    b: base, session, stones: layer, room: null, falling: false, hop: null, hopAsked: false, lifting: false,
    canControl: () => true, playClip: vi.fn(), faceFrame, body: { moving: false },
    time: { now: 0, delayedCall: vi.fn() }, player: near, headNow: () => ({ over: 15, tall: 20 }), torchComing: false,
  });
  layer.refresh(session.state, session.tick);
  /** the loose stones the layer draws on `at` right now */
  const drawn = (): number => {
    const shown = (layer as unknown as { shown: Map<string, { images: { alive: boolean }[] }> }).shown.get(`${at[0]},${at[1]}`);
    return shown ? shown.images.filter((i) => i.alive).length : 0;
  };
  /** what the game's next frames run before the 250 ms timer: a promise tick, no timer */
  const settle = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));
  /** the pictures lying on the ground, and those of them that cast: always the same ones */
  const lying = (): unknown[] => [...(layer as unknown as { shown: Map<string, { images: unknown[] }> }).shown.values()].flatMap((v) => v.images);
  return { world, session, drawn, settle, faceFrame, layer, casting, lying, shades, near };
}

describe('the stone layer follows an accepted act at once', () => {
  test('a spot\'s stone is not drawn on its tile on the frame after A lifted it', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND) ?? stoneSpots(base)[0]!;
    const at: Tile = [spot.x, spot.y];
    const { world, drawn, settle } = scene(at);
    expect(drawn(), 'before A the spot\'s stone lies there').toBeGreaterThan(0);
    world.liftStone(HAND_STONE_KIND);
    await settle();
    expect(drawn(), 'the frame after the lift is accepted').toBe(0);
  });

  test('a small stone flies to the hand with no body move and is gone when it is there; with nothing in the air a frame makes nothing', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND)!;
    const { world, layer, settle, shades, near } = scene([spot.x, spot.y]);
    const taking = (layer as unknown as { taking: { image: { x: number; y: number; alive: boolean } }[] }).taking;
    world.liftStone(HAND_STONE_KIND);
    expect(taking).toHaveLength(1);
    const { image } = taking[0]!;
    await settle();
    expect((world as unknown as { playClip: ReturnType<typeof vi.fn> }).playClip).not.toHaveBeenCalled();
    layer.frame(70);
    // she walked on meanwhile: the stone comes to where she is
    near.x += 9;
    layer.frame(139);
    expect(image.x).toBeCloseTo(near.x, 0);
    // her crown is 15 over the point she stands by and she is 20 tall, so her soles lie 5 under it: the hand, 0.44 of her height up, is 3.8 over it and not 8.8, which is her face
    expect(image.y).toBeCloseTo(near.y - 3.8, 0);
    layer.frame(141);
    expect([taking.length, shades.size, image.alive]).toEqual([0, 0, false]);
    expect(layer.inAir(0)).toBe(layer.inAir(1));
  });

  test('a thing from beside her or from the north goes behind her body and is gone there; only one from south of her passes before it, and stays under her chin', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND)!;
    for (const [soles, before] of [[24, false], [0, false], [-9, true]] as const) {
      const { world, layer, near } = scene([spot.x, spot.y]);
      const stone = layer.pictureAt(`${spot.x},${spot.y}`, HAND_STONE_KIND)!.image;
      // her soles are on the stone's row, so far south of it (24), on it (0) or north of it (-9); the point she stands by is 5 over them, her chin 13.6 and the stone's drawn part reaches 3 over its middle
      Object.assign(near, { x: stone.x, y: stone.y + soles - 5, depth: stone.y + soles });
      Object.assign(world, { drawnTop: () => 3 });
      const taking = (layer as unknown as { taking: { image: { y: number; depth: number } }[] }).taking;
      world.liftStone(HAND_STONE_KIND);
      const { image } = taking[0]!;
      for (let t = 0; t < TAKE_MS; t += 7) {
        layer.frame(t);
        expect(image.depth > near.depth, `soles ${soles} under the stone's row, ${t} ms`).toBe(before);
        if (before) expect(image.y - 3, `its top under her chin, ${t} ms`).toBeGreaterThanOrEqual(stone.y + soles - 13.6 - 1e-6);
      }
      expect(layer.takenLit()).toEqual([{ image, ground: expect.any(Number), before }]);
      layer.frame(TAKE_MS + 1);
      expect(layer.takenLit()).toBe(layer.takenLit());
    }
  });

  test('a stone keeps the painted land\'s picture on its way to the hand, and the gain\'s picture of it comes once it is there', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND)!;
    const painted = app.painted;
    (app as { painted: unknown }).painted = { skinOf: (ref: string) => (ref.startsWith('painted:') ? ref : `painted:${ref}`) };
    try {
      const { world, layer, settle } = scene([spot.x, spot.y]);
      const gains = new GainFloats();
      const hung = vi.spyOn(gains, 'add');
      Object.assign(world, { gains, drawnExtent: () => ({ width: 6, below: 3 }), fires: new Map() });
      const celebrate = () => (world as unknown as { celebrate(e: unknown): void }).celebrate([{ e: 'gain', item: HAND_STONE_KIND, qty: 1 }]);
      const own = `painted:${base.params.liftables[HAND_STONE_KIND]!.sprite}`;
      world.liftStone(HAND_STONE_KIND);
      const [flying] = (layer as unknown as { taking: { image: { texture: { key: string } } }[] }).taking;
      expect(flying!.image.texture.key).toBe(own);
      // the lying picture is the recoloured copy already: asked for its skin it stays as it is, and is not recoloured twice
      const copy = `bark0:${base.params.liftables[HAND_STONE_KIND]!.sprite}`;
      expect(new PaintedBark({} as never, {} as never).skin(copy, 5, 5)).toBe(copy);
      celebrate();
      const over = hung.mock.calls[0]![0] as unknown as { alpha: number; texture: { key: string } };
      expect(over.texture.key).toBe(own);
      for (const [now, seen] of [[TAKE_MS - 1, 0], [TAKE_MS + 1, 1]] as const) {
        layer.frame(now);
        gains.step(now, 0, 0, 20, true);
        expect([over.alpha, (layer as unknown as { taking: unknown[] }).taking.length], `at ${now}`).toEqual([seen, 1 - seen]);
      }
      expect(layer.takeLeft(TAKE_MS + 1)).toBe(0);
      await settle();
    } finally {
      (app as { painted: unknown }).painted = painted;
    }
  });

  test('a stone that wears its seat leaves the ground in its plain copy: not recoloured twice, and not in a picture that goes with the seat', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND)!;
    const painted = app.painted;
    const copy = `bark3:${base.params.liftables[HAND_STONE_KIND]!.sprite}`;
    // the real class answers: it knows its own copy, and anything else it would make anew
    const made = vi.fn(() => undefined);
    const bark = Object.assign(new PaintedBark({} as never, {} as never), { copyOf: made });
    (app as { painted: unknown }).painted = { skinOf: (ref: string, x: number, y: number) => bark.skin(ref, x, y) };
    try {
      const { world, layer, settle } = scene([spot.x, spot.y]);
      const lies = layer.pictureAt(`${spot.x},${spot.y}`, HAND_STONE_KIND)!.image as unknown as { texture: { key: string } };
      lies.texture = { key: `seat1a2b3c:${copy}` };
      made.mockClear();
      world.liftStone(HAND_STONE_KIND);
      const [flying] = (layer as unknown as { taking: { image: { texture: { key: string } } }[] }).taking;
      expect(flying!.image.texture.key).toBe(copy);
      expect(made).not.toHaveBeenCalled();
      await settle();
    } finally {
      (app as { painted: unknown }).painted = painted;
    }
  });

  test('a refused stone lies as it lay, and with no room for it nothing flies', async () => {
    const spot = stoneSpots(base).find((s) => s.kind === undefined || s.kind === HAND_STONE_KIND)!;
    const { world, session, layer, settle, shades, drawn, lying } = scene([spot.x, spot.y]);
    const toasts: string[] = [];
    (app as { ui: unknown }).ui = { toast: (t: string) => toasts.push(t) };
    const act = session.act;
    session.act = async () => ({ ok: false, error: 'No.' }) as never;
    world.liftStone(HAND_STONE_KIND);
    expect(shades.size).toBe(1);
    await settle();
    expect([toasts, shades.size, drawn()]).toEqual([['No.'], 0, 1]);
    expect(lying().every((i) => (i as { alpha: number }).alpha === 1)).toBe(true);
    session.act = act;
    const s = session.state as State;
    session.state = { ...s, player: { ...s.player, bag: { ...s.player.bag, [HAND_STONE_KIND]: 5000 } } };
    world.liftStone(HAND_STONE_KIND);
    expect(shades.size, 'too heavy: it does not leave the ground').toBe(0);
    await settle();
    expect(toasts).toHaveLength(2);
    expect((layer as unknown as { taking: unknown[] }).taking).toHaveLength(0);
  });

  test('a thing of a fallen pack flies when it fits, and with no room for it the refusal comes with nothing in the air', async () => {
    for (const many of [0, 5000]) {
      const { world, session, settle, shades } = scene([20, 20]);
      const toasts: string[] = [];
      (app as { ui: unknown }).ui = { toast: (t: string) => toasts.push(t) };
      const s = session.state as State;
      session.state = { ...s, player: { ...s.player, bag: { ...s.player.bag, [HAND_STONE_KIND]: many } } };
      session.act = async () => ({ ok: false, error: 'No.' }) as never;
      const image = { x: 5, y: 5, originX: 0.5, originY: 0.5, scaleX: 1, scaleY: 1, displayWidth: 8, displayHeight: 8, rotation: 0, flipX: false, alpha: 1, active: true, texture: { key: 'stone' }, frame: { name: 0 }, setAlpha(a: number) { this.alpha = a; } };
      const lyingAt = vi.fn(() => ({ drop: { item: HAND_STONE_KIND }, image }));
      Object.assign(world, { packs: { lyingAt } });
      (world as unknown as { takeFromPack(a: unknown): void }).takeFromPack({ t: 'takepackitem', pack: 3, index: 1, at: [20, 20] });
      expect(lyingAt).toHaveBeenCalledWith(3, 1);
      expect(shades.size, `${many} stones carried`).toBe(many ? 0 : 1);
      await settle();
      expect([toasts, image.alpha]).toEqual([['No.'], 1]);
    }
  });

  test('a burning torch taken up asks for her own sheets as it leaves the ground, not when it is there', async () => {
    const { world, session, settle } = scene([20, 20]);
    (app as { ui: unknown }).ui = { toast: () => undefined };
    let answer: (r: unknown) => void = () => undefined;
    session.act = () => new Promise((done) => { answer = done as typeof answer; });
    const image = { x: 5, y: 5, originX: 0.5, originY: 0.5, scaleX: 1, scaleY: 1, displayWidth: 8, displayHeight: 8, rotation: 0, flipX: false, alpha: 1, active: true, texture: { key: 'torch' }, frame: { name: 0 }, setAlpha(a: number) { this.alpha = a; } };
    const ahead = vi.mocked(torchAhead);
    ahead.mockClear();
    Object.assign(world, { lyingTorches: { pictureOf: () => image, take: () => undefined }, normals: {}, textures: {}, torchDress: () => undefined });
    (world as unknown as { takeTorch(a: unknown): void }).takeTorch({ t: 'pickup', item: 'torch:1', at: [20, 20] });
    expect(ahead).toHaveBeenCalledTimes(1);
    expect(ahead.mock.calls[0]![3]).toBe((session.state as State).player.race.split('/')[1]);
    answer({ ok: false, error: 'No.' });
    await settle();
  });

  test('on the town stair a torch that burns on the ground beside her is offered before the hoop\'s branch, and is taken at once', async () => {
    const foot: Tile = [17, 12];
    const { world, session, settle } = scene(foot);
    (app as { ui: unknown }).ui = { toast: (t: string) => { throw new Error(t); } };
    const empty = new Map();
    Object.assign(world, {
      doors: empty, npcAt: empty, nodeAt: empty, digs: empty, signs: empty, notes: empty, searches: empty, fireAt: empty, litBy: empty, empty: [], named: [],
      creditAt: () => undefined, torchDress: () => undefined, normals: {}, textures: {}, lyingTorches: { pictureOf: () => undefined, take: () => undefined },
    });
    const offered = () => (world as unknown as { target(s: unknown): { label: string; run(): void } | undefined }).target(session);
    expect(offered()?.label).toBe('Take a burning branch');
    const s = session.state as State;
    const torch = { id: torchFireId([16, 12], 0), item: 'core/torch', at: [16, 12] as Tile, lit: 0, until: 60_000 };
    session.state = { ...s, player: { ...s.player, torches: [torch] } } as State;
    for (const facing of ['left', 'up', 'down']) {
      session.facing = facing;
      expect(offered()?.label, `facing ${facing}`).toBe('Pick up the torch');
    }
    offered()!.run();
    await settle();
    const { player, tick } = session.state as State;
    expect([player.torchLit, player.worn.hand, player.torches ?? [], player.busyUntil <= tick]).toEqual(['core/torch', 'core/torch', [], true]);
  });

  test('a large stone set down is drawn on its tile on the frame after the hands let go', async () => {
    const at: Tile = [20, 20];
    const { world, session, drawn, settle, faceFrame } = scene(at);
    const lift = await session.act({ t: 'lift', kind: ARMS_STONE_KIND, at });
    expect(lift.ok, lift.ok ? '' : lift.error).toBe(true);
    (world as unknown as { stones: StoneLayer }).stones.refresh(session.state, session.tick);
    expect(drawn(), 'in the hands, none on the ground').toBe(0);
    session.tick += 100_000; // the lift's own time is over
    const toasts: string[] = [];
    (app as { ui: unknown }).ui = { toast: (t: string) => toasts.push(t) };
    world.setDownStone();
    await settle();
    expect(toasts, 'the set-down is accepted').toEqual([]);
    expect(drawn(), 'the frame after the set-down is accepted').toBeGreaterThan(0);
    expect(faceFrame, 'the figure leaves the carry pose on the same frame the stone lies (else two stones: one on the ground, one over her head)').toHaveBeenCalled();
  });

  test('a lifted stone takes its shade with it, a stone set down gets one, and the shadow layer is touched only when a stone changes', async () => {
    const at: Tile = [20, 20];
    const { session, layer, casting, lying } = scene(at);
    const same = (): void => expect([...casting].sort()).toEqual(lying().sort());
    same();
    expect(casting.size).toBeGreaterThan(1);
    const [all, made] = [casting.size, layer.castChanges];
    for (let i = 0; i < 50; i++) {
      layer.refresh(session.state, session.tick);
      layer.frame(i * 16);
    }
    expect(layer.castChanges, 'fifty frames with no stone changed').toBe(made);
    expect((await session.act({ t: 'lift', kind: ARMS_STONE_KIND, at })).ok).toBe(true);
    layer.refresh(session.state, session.tick);
    expect(casting.size).toBe(all - 1);
    same();
    expect(layer.castChanges).toBe(made + 1);
    layer.destroy();
    expect(casting.size, 'a scene that leaves').toBe(0);
  });

  test('a stone held back from its tile while it flies or rolls has no shade there, and gets it when it is seen to land', () => {
    const at: Tile = [20, 20];
    const { layer, casting, lying } = scene(at);
    const all = casting.size;
    layer.hold(at.join(','), ARMS_STONE_KIND, 0, 500);
    expect(casting.size).toBe(all - 1);
    layer.frame(501);
    expect(casting.size).toBe(all);
    expect(lying()).toHaveLength(all);
  });

  test('a stone keeps one seat id for its tile when it is made again, and a spot without its stone gives its seat up', () => {
    const at: Tile = [20, 20];
    const { session } = scene(at);
    const seated: string[] = [];
    const taken: string[] = [];
    const layer = new StoneLayer({} as never, base, 0, undefined,
      (img) => seated.push((img as unknown as { data: { seatId: string } }).data.seatId), (id) => taken.push(id));
    layer.refresh(session.state, session.tick);
    const first = seated.splice(0);
    const spots = stoneSpots(base).map(({ x, y }) => stoneSeatId(x, y));
    expect(new Set(first).size).toBe(first.length);
    expect(first).toEqual(expect.arrayContaining(spots));
    expect(taken).toEqual([]);
    layer.destroy();
    layer.refresh(session.state, session.tick);
    expect(seated).toEqual(first);
    const { x, y, kind } = stoneSpots(base)[0]!;
    const lifted = step(base, { ...session.state, player: { ...session.state.player, at: [x, y] } } as State, { t: 'lift', kind, at: [x, y] }, session.tick);
    expect(lifted.ok, lifted.ok ? '' : lifted.error).toBe(true);
    if (!lifted.ok) return;
    const reloaded = new StoneLayer({} as never, base, 0, undefined, undefined, (id) => taken.push(id));
    reloaded.refresh(lifted.state, session.tick);
    expect(taken).toEqual([stoneSeatId(x, y)]);
  });
});
