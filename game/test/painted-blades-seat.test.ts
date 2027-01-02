import { expect, test, vi } from 'vitest';

import { app } from '../src/app';
import { mountPainted, PaintedMount } from '../src/painted';
import { PaintedBlades } from '../src/painted-blades';
import { PAINTED_TOP_ROWS } from '../src/map-shift';
import { SeatBake, type SeatRequest } from '../src/painted-seat-bake';

vi.mock('phaser', () => {
  const stub: unknown = new Proxy(class {}, { get: (t, k) => (k === 'then' ? undefined : k === 'prototype' ? t.prototype : stub), apply: () => stub });
  return new Proxy({ default: stub } as Record<string | symbol, unknown>, { get: (t, k) => (k === 'then' ? undefined : (t[k] ?? stub)), has: () => true });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

type Reply = { ok: boolean; status?: number; json?: () => Promise<unknown>; blob?: () => Promise<Blob> };
const reply = (data: unknown): Reply => ({ ok: true, json: async () => data, blob: async () => new Blob() });
const seatFiles = { 'woods.png': 'seats/woods.png', 'ground.webp': 'seats/ground.webp' };
const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const oneUnit = [{ ux: 0, uy: 0, x: 0, y: 0, w: 64, h: 64, layers: [{ name: 'ground', file: 'ground.webp' }, { name: 'walls', file: 'walls.webp' }] }];

/** The valley's page opened on a land of one unit, or of `land`'s; `held` answers a file by hand. */
function openLand(held: Record<string, Promise<Reply>>, land: { units: unknown[]; cols: number; rows: number; spawn?: { x: number; y: number } } = { units: oneUnit, cols: 1, rows: 1 }, window = { innerWidth: 800, innerHeight: 600 }, query = '') {
  const { units, cols, rows, spawn } = land;
  const scene = {
    id: 'valley-v1', width: cols * 64, height: rows * 64, cols, rows, objects: [], river: { sLength: 0 },
    tiles: { format: 1, units },
  };
  const fetch = vi.fn(async (url: string): Promise<Reply> => {
    const file = url.replace('painted/valley-v1/', '');
    switch (file) {
      case 'scene.json': return reply(scene);
      case 'water.json': return reply([0, 0, 0]);
      case 'woods.json': return reply({ sheet: { w: 1, h: 1 } });
      case 'grass.json': return reply({});
      default: return held[file] ?? (file.endsWith('.json') ? { ok: false, status: 404 } : reply({}));
    }
  });
  const raw = { map: { width: cols + 2, ground: Array(PAINTED_TOP_ROWS + rows + 2).fill('.'.repeat(cols + 2)), ...(spawn ? { spawn } : {}) }, sprites: {}, params: {} };
  vi.stubEnv('PROD', true);
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => undefined }) });
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('Image', class { async decode() {} });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  const ready = mountPainted(raw as Parameters<typeof mountPainted>[0], `?painted=valley-v1&base=1${query}`);
  /** the land's own pictures asked for, by name */
  const landPictures = () => fetch.mock.calls.map(([url]) => url.replace('painted/valley-v1/', '')).filter((file) => file.endsWith('.webp')).sort();
  return { fetch, ready, landPictures };
}

test.each([true, false])('the land and its woods wait for the seat index and not for the blades (blades load: %s)', async (bladesLoad) => {
  const blades = deferred<Reply>();
  const kit = deferred<Reply>();
  const index = deferred<Reply>();
  const indexReply = reply({ files: seatFiles, bounds: {}, kitSheet: 'seats/kit.png' });
  const { fetch, ready, landPictures } = openLand({ 'grass.png': blades.promise, 'seats/kit.png': kit.promise, 'seats/index.json': index.promise });
  try {
    if (bladesLoad) {
      await nextTurn();
      expect(landPictures()).toEqual([]);
      expect(fetch).not.toHaveBeenCalledWith('painted/valley-v1/seats/woods.png');
    }
    index.resolve(indexReply);
    await nextTurn();
    expect(fetch).toHaveBeenCalledWith('painted/valley-v1/seats/woods.png');
    expect(fetch).not.toHaveBeenCalledWith('painted/valley-v1/woods.png');
    expect(landPictures()).toEqual(['seats/ground.webp', 'walls.webp']);
  } finally {
    index.resolve(indexReply);
    blades.resolve(bladesLoad ? reply({}) : { ok: false, status: 404 });
    kit.resolve(reply({}));
    try {
      const mount = await ready;
      expect(mount.builtSeats?.files).toEqual(bladesLoad ? seatFiles : undefined);
      const bareWoods = fetch.mock.calls.filter(([url]) => url === 'painted/valley-v1/woods.png');
      expect(bareWoods).toHaveLength(bladesLoad ? 0 : 1);
      await nextTurn();
      expect(landPictures()).toEqual([...(bladesLoad ? [] : ['ground.webp']), 'seats/ground.webp', 'walls.webp']);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  }
});

test('a seated picture that does not load gives the original, asked for once', async () => {
  const gone: Reply = { ok: false, status: 404 };
  const ground = deferred<Reply>();
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const { fetch, ready, landPictures } = openLand({
    'grass.png': Promise.resolve(reply({})), 'seats/kit.png': Promise.resolve(reply({})),
    'seats/index.json': Promise.resolve(reply({ files: seatFiles, bounds: {}, kitSheet: 'seats/kit.png' })),
    'seats/ground.webp': ground.promise, 'seats/woods.png': Promise.resolve(gone),
  });
  try {
    const mount = await ready;
    await nextTurn();
    // as the land's stream takes what was asked for ahead
    const early = mount.early.get(mount.early.keys().find((key) => key.includes('ground'))!);
    const picture = (mount as unknown as { landPicture(file: string, asked?: Promise<unknown>): Promise<unknown> }).landPicture('ground.webp', early);
    ground.resolve(gone);
    expect(await picture).toBeInstanceOf(Blob);
    expect(landPictures()).toEqual(['ground.webp', 'seats/ground.webp', 'walls.webp']);
    expect(fetch.mock.calls.filter(([url]) => url === 'painted/valley-v1/woods.png')).toHaveLength(1);
    expect(mount.builtSeats?.files, 'the worker seats them instead').toEqual({});
  } finally {
    warn.mockRestore();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

/** A land of one ground that the page and its worker agree on, with the worker's answers given by hand. */
function groundRig() {
  const unit = { ux: 0, uy: 0, x: 0, y: 0, w: 120, h: 120, layers: [{ name: 'ground', file: 'ground.webp', w: 120, h: 120 }] };
  const worker = { onmessage: (_event: { data: unknown }) => undefined as void, postMessage: vi.fn<(request: unknown) => void>() };
  vi.stubGlobal('Worker', class { constructor() { return worker; } });
  const laid: { unit: string; x?: number }[] = [];
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world: { textures: {} }, base: 'painted/valley-v1', tiles: { units: [unit], pieces: [] }, seatLand: {}, seatsEnabled: true, x0: 0, y0: 0,
    groundDrops: new Map(), groundBaked: laid, seatGroundFallback: new Set(), seatGroundPending: new Set(), unitImgs: new Map([['painted:ground@0,0', []]]),
    seatsOfSprite: new WeakMap(), seatsOfPiece: new Map([[1, { x: 10, y: 10, w: 4, h: 4 }]]), seatsSuppressed: new Set(),
  }) as unknown as PaintedMount;
  const inside = mount as unknown as { grassWorker(): unknown; dropUnit(key: string, layer: unknown, unit: unknown, was: boolean): void; groundBaked: { unit: string; x?: number }[] };
  inside.grassWorker();
  const key = 'painted:ground@0,0';
  return { mount, worker, key, answer: (data: unknown) => worker.onmessage({ data }), drop: () => inside.dropUnit(key, unit.layers[0], unit, false), baked: () => inside.groundBaked };
}

test('a seat\'s patch made before its ground was let go is not laid on the ground read again', () => {
  const { mount, key, answer, drop, baked } = groundRig();
  try {
    const patch = (made: number) => ({ unit: key, drop: made, x: 1, y: 2, bitmap: { close: vi.fn() } });
    const [now, waiting, late, next] = [patch(0), patch(0), patch(0), patch(1)];
    answer({ seatPatch: now });
    expect(baked()).toEqual([now]);
    answer({ seatPatch: waiting });
    drop();
    expect(baked()).toEqual([]);
    // the same ground is read again before the worker hears that it went
    (mount as unknown as { seatGroundPending: Set<string> }).seatGroundPending.add(key);
    answer({ seatPatch: late });
    expect(baked()).toEqual([]);
    expect(late.bitmap.close).toHaveBeenCalledOnce();
    answer({ seatPatch: next });
    expect(baked()).toEqual([next]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a ground its worker could not mend is laid plain once, and what stands there has its own contact again', async () => {
  const { mount, worker, key, answer, baked } = groundRig();
  const fetch = vi.fn(async (_url: string) => reply({}));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 120, height: 120, close: vi.fn() }));
  vi.spyOn(mount as unknown as { standsWhole(i: number): boolean }, 'standsWhole').mockReturnValue(true);
  const tree = { name: 'woods-tree', x: 10, y: 10 } as Parameters<PaintedMount['spriteHasSeat']>[0];
  try {
    expect([mount.pieceHasSeat(1), mount.spriteHasSeat(tree)]).toEqual([true, true]);
    answer({ seatFailed: key });
    await vi.waitFor(() => expect(baked()).toHaveLength(1));
    expect(baked()[0]).toMatchObject({ unit: key, x: 0, y: 0 });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['painted/valley-v1/ground.webp']);
    expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({ seatSkip: key });
    expect([mount.pieceHasSeat(1), mount.spriteHasSeat(tree)]).toEqual([false, false]);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

test('a seated skin that goes takes its name out of the normal maps', () => {
  const dropNormal = vi.fn();
  const remove = vi.fn();
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    seatSkins: new Map([['seat1:rock', 1]]), bundle: { sprites: {} },
    world: { dropNormal, textures: { get: () => ({ getSourceImage: () => ({}) }), remove } },
  }) as unknown as { dropSeatSkin(name: string): void };
  vi.stubGlobal('ImageBitmap', class {});
  try {
    mount.dropSeatSkin('seat1:rock');
    expect(remove).toHaveBeenCalledWith('seat1:rock');
    expect(dropNormal).toHaveBeenCalledWith('seat1:rock');
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a seat index that fails gives the bare land pictures, each asked for once', async () => {
  const { ready, landPictures } = openLand({});
  try {
    await ready;
    await nextTurn();
    expect(landPictures()).toEqual(['ground.webp', 'walls.webp']);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

test('a stump takes its cached contact shade on the turn frame and bakes a missing shade after the pause', () => {
  const ref = 'core/base-kit:props/tree_oak';
  const stump = 'core/base-kit:props/oak_stump';
  const draw = (key: string) => ({
    texture: { key }, frame: { texture: { key }, name: '__BASE', cutHeight: 2 },
  });
  const img = { active: true, x: 0, y: 0, ...draw(ref) };
  const tree = { id: 'oak', ref, stump, x: 0, y: 0, img };
  const shadeImage = { setOrigin: () => shadeImage, setScale: () => shadeImage, setFlipX: () => shadeImage,
    setRotation: () => shadeImage, setDepth: () => shadeImage, setBlendMode: () => shadeImage,
    setTint: () => shadeImage, setVisible: () => shadeImage, setData: () => shadeImage,
  };
  const shade = vi.fn((_key: string) => shadeImage);
  const time = { now: 5000 };
  const cached = new Set<string>([`painted:log-seat:${stump}|__BASE`]);
  const world = { time, player: { texture: { key: 'player' } }, nodes: new Map([[tree.id, img]]), noCast: new Set(), textures: { exists: (key: string) => cached.has(key) }, add: { image: (_x: number, _y: number, key: string) => shade(key) } };
  const makeSeat = vi.fn();
  const maskOf = vi.fn(() => ({ w: 2, h: 2, d: new Uint8Array(4) }));
  const seats = new Map();
  const blades = Object.assign(Object.create(PaintedBlades.prototype) as object, {
    world, seats, maskOf, makeSeat,
  });
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    world, blades, trees: new Map([[tree.id, tree]]), bark: { had: (key: string) => key, stepCarried: () => false },
    stumps: new Set(), uncoloured: new Set(), hold: new Set(), seated: new Map(), rootTop: new Map([[stump, 0]]),
    kitTrees: [img], treeByImage: new Map([[img, tree]]), turnedStumps: [], onStone: () => false, herSpot: () => img, seatsAt: time.now,
  }) as unknown as PaintedMount;
  const step = (mount as unknown as { stepKitTrees(): void }).stepKitTrees.bind(mount);
  const old = app.painted;
  app.painted = mount;
  try {
    const turn = (key: string): void => {
      Object.assign(img, draw(mount.nodeSkin(tree.id, key, img.x, img.y)));
      step();
    };
    turn(stump);
    expect(shade).toHaveBeenCalledExactlyOnceWith(`painted:log-seat:${stump}|__BASE`);
    expect(makeSeat).not.toHaveBeenCalled();
    expect(maskOf).not.toHaveBeenCalled();

    // Repeat the fall with a cold cache.
    cached.clear();
    seats.clear();
    turn(ref);
    turn(stump);
    time.now += 999;
    step();
    expect(shade).toHaveBeenCalledTimes(1);
    expect(makeSeat).not.toHaveBeenCalled();
    time.now++;
    step();
    expect(makeSeat).toHaveBeenCalledTimes(1);
    expect(shade).toHaveBeenCalledTimes(2);
  } finally {
    app.painted = old;
  }
});

function spriteSeatRig(value?: string) {
  const postMessage = vi.fn<(request: SeatRequest, transfer?: Transferable[]) => void>();
  const has = vi.fn(() => false);
  const mount = Object.assign(Object.create(PaintedMount.prototype) as object, {
    seatsEnabled: true, tiles: {}, hold: { has }, baseMode: true,
    world: { textures: {} }, bakeWorker: { postMessage }, x0: 0, y0: 0,
    scene: { width: 120, height: 120 }, bundle: { sprites: {}, resources: {} }, seatSequence: 0,
    seatsOfSprite: new WeakMap(), seatWaiting: new Map(), seatSprites: new Map(), seatGroundFallback: new Set(),
    seatArt: new Map(), seatUpdates: new Set(), seatsTakenUp: new Set(), seatsOfPiece: new Map([[1, {}]]), treeByPiece: new Map(),
  }) as unknown as PaintedMount;
  const getData = vi.fn((key: string): string | undefined => key === value ? 'round' : undefined);
  const sprite = {
    x: 10, y: 10, originX: 0, originY: 0, displayWidth: 5, displayHeight: 5,
    rotation: 0, flipX: false, active: true, texture: { key: 'rock' },
    frame: { name: '__BASE', cutWidth: 20, cutHeight: 20, source: { image: {} } },
    once: vi.fn(), getData,
  };
  return { mount, sprite, getData, has, postMessage, image: sprite as unknown as Parameters<PaintedMount['seatSprite']>[0] };
}

test('a matching built kit pose skips the worker and a moved pose keeps the content id', async () => {
  const { mount, sprite, image, getData, postMessage } = spriteSeatRig();
  const id = 'sprite:resource:map-rock#0';
  getData.mockImplementation((key) => key === 'seatId' ? id : undefined);
  mount.builtSeats = {
    files: {}, bounds: {},
    kit: { [id]: { source: {
      id, kind: 'rock', art: 'sprite:rock:__BASE', x: 40, y: 40, w: 20, h: 20, sx: 0, sy: 0, sw: 20, sh: 20,
      flip: false, movable: true, rest: 'round', keepFrame: false,
      placement: 'sprite:rock:__BASE:40,40,20,20,0,0,0,0,round,1,0',
      kitTint: 'sprite:rock:__BASE:40,40,20,20,0,0,0,0,round,1,0',
    } } },
  };
  const bitmap = vi.fn(async () => ({}));
  vi.stubGlobal('createImageBitmap', bitmap);
  try {
    mount.seatSprite(image);
    expect(bitmap).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
    sprite.x++;
    mount.seatSprite(image);
    await Promise.resolve();
    await Promise.resolve();
    const changes = postMessage.mock.calls.flatMap(([msg]) => 'seatChange' in msg ? [msg.seatChange] : []);
    expect(changes).toMatchObject([{ id, off: false, source: { id, x: 44 } }]);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a built thing made again after its picture was destroyed tells the worker to lay its seat back', () => {
  const { mount, sprite, postMessage } = spriteSeatRig();
  const id = 'sprite:stone:1,2#0';
  const placement = 'sprite:rock:__BASE:40,40,20,20,0,0,0,0,round,1,0';
  const source = {
    id, kind: 'rock', art: 'sprite:rock:__BASE', x: 40, y: 40, w: 20, h: 20, sx: 0, sy: 0, sw: 20, sh: 20,
    flip: false, movable: true, rest: 'round' as const, keepFrame: false, placement, kitTint: placement,
  };
  const other = 'sprite:stone:9,9#0';
  mount.builtSeats = { files: {}, bounds: {}, kit: { [id]: { source }, [other]: { source: { ...source, id: other } } } };
  const made = () => {
    let gone = (): void => undefined;
    const picture = {
      ...sprite, getData: (key: string) => key === 'seatId' ? id : undefined,
      once: (_event: string, run: () => void) => { gone = run; },
    };
    return { image: picture as unknown as Parameters<PaintedMount['seatSprite']>[0], destroy: () => gone() };
  };
  const box = { x: 30, y: 40, w: 40, h: 40 };
  const bake = new SeatBake({ units: [], heather: [], sources: [source, { ...source, id: other }], built: { [id]: box, [other]: box } });
  const changes = () => postMessage.mock.calls.splice(0).flatMap(([msg]) => 'seatChange' in msg ? [msg.seatChange] : []);
  const standing = () => {
    const sent = changes();
    for (const change of sent) bake.change(change);
    return sent.length;
  };
  const whole = { key: 'all', ground: '', x: 0, y: 0, w: 120, h: 120 };

  const first = made();
  mount.seatSprite(first.image);
  expect(standing(), 'the build laid it').toBe(0);
  first.destroy();
  expect(standing()).toBe(1);
  expect(bake.needsRepair(whole)).toBe(true);
  const twin = made();
  mount.seatSprite(twin.image);
  expect(standing(), 'the twin sends its source').toBe(1);
  expect(bake.needsRepair(whole), 'nothing is left to repair').toBe(false);
  mount.seatSprite(twin.image);
  expect(standing(), 'and sends it once').toBe(0);

  mount.takeUpSeat(other);
  mount.takeUpSeat(other);
  expect(standing(), 'a spot with no stone takes its seat up once').toBe(1);
  expect(bake.needsRepair(whole)).toBe(true);
  mount.takeUpSeat('sprite:stone:5,5#0');
  expect(standing(), 'a spot the build laid nothing on').toBe(0);
});

test('caster seat queries reuse the availability checked at setup', () => {
  const { mount, has } = spriteSeatRig();
  const tree = { name: 'woods-tree' } as Parameters<PaintedMount['spriteHasSeat']>[0];
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', vi.fn());
  try {
    expect(mount.spriteHasSeat(tree)).toBe(true);
    expect(mount.pieceHasSeat(1)).toBe(true);
    expect(has).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a land without seats answers no seat and ignores placement and removal', () => {
  const mount = Object.assign(Object.create(PaintedMount.prototype), { baseMode: true, world: {}, seatsEnabled: false }) as PaintedMount;
  const image = { name: 'woods-tree' } as Parameters<PaintedMount['spriteHasSeat']>[0];
  expect(mount.spriteHasSeat(image)).toBe(false);
  expect(mount.pieceHasSeat(1)).toBe(false);
  mount.seatSprite(image);
  mount.seatSprite(image, false);
});

test('stationary sprite refreshes skip reading the source and building placement strings', async () => {
  const { mount, sprite, image, getData, postMessage } = spriteSeatRig();
  const key = vi.spyOn(String.prototype, 'replace');
  const textureKeyReads = () => key.mock.calls.filter(([pattern]) => String(pattern) === '/^seat[\\da-f]+:/').length;
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => ({}));
  try {
    mount.seatSprite(image);
    await Promise.resolve();
    await Promise.resolve();
    const calls = textureKeyReads();
    const dataReads = [['seatId'], ['lain'], ['seatKeepFrame'], ['seatGroundOnly']];
    expect(getData.mock.calls).toEqual(dataReads);
    expect(calls).toBe(1);
    mount.seatSprite(image);
    mount.seatSprite(image);
    expect(textureKeyReads()).toBe(calls);
    expect(getData.mock.calls).toEqual(dataReads);
    const outside = { ...sprite, x: 300 } as unknown as typeof image;
    mount.seatSprite(outside);
    expect(textureKeyReads()).toBe(calls);
    expect(postMessage.mock.calls.filter(([msg]) => 'seatChange' in msg)).toHaveLength(1);
  } finally {
    key.mockRestore();
    vi.unstubAllGlobals();
  }
});

test('a kit prop that takes a cut of the painting is seated by the cut, not by the kit picture it was made with', async () => {
  const { mount, sprite, image, postMessage } = spriteSeatRig();
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => ({}));
  try {
    sprite.texture = { key: 'core/base-kit:props/rubble' };
    mount.seatSprite(image);
    const wear = (mount as unknown as { wearCut(o: typeof image): boolean }).wearCut.bind(mount);
    expect(wear(image), 'a land with no cuts').toBe(false);
    Object.assign(mount, { cuts: { dress: (o: typeof sprite) => {
      o.texture = { key: 'cut10:core/base-kit:props/rubble' };
      o.displayWidth = 3;
      return true;
    } } });
    expect(wear(image)).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    const seated = postMessage.mock.calls.flatMap(([msg]) => 'seatChange' in msg && msg.seatChange.source ? [msg.seatChange.source] : []);
    expect(seated).toHaveLength(1);
    expect(seated[0]).toMatchObject({ art: 'sprite:cut10:core/base-kit:props/rubble:__BASE', kind: 'rubble', w: 12 });
  } finally {
    vi.unstubAllGlobals();
  }
});

test.each(['lain', 'seatGroundOnly'])('keeps the original art for a pick-up (%s) and still seats its ground', async (marker) => {
  const { mount, image, postMessage } = spriteSeatRig(marker);
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => ({}));
  try {
    mount.seatSprite(image);
    await Promise.resolve();
    await Promise.resolve();
    const request = postMessage.mock.calls.find(([msg]) => 'seatChange' in msg)?.[0];
    const source = request && 'seatChange' in request ? request.seatChange.source : undefined;
    expect(source).toMatchObject({ movable: true, art: 'sprite:rock:__BASE' });
    expect(source?.kitTint).toBeUndefined();
    expect(mount.spriteHasSeat(image)).toBe(true);
    mount.seatSprite(image, false);
    expect(postMessage).toHaveBeenLastCalledWith({ seatChange: { id: source?.id, off: true, forget: false } });
  } finally {
    vi.unstubAllGlobals();
  }
});

/** The valley's four units, as its scene file cuts them. */
const valley = {
  cols: 39, rows: 28, spawn: { x: 6, y: 12 },
  units: [[0, 0, 0, 0, 1280, 896], [1, 0, 1280, 0, 1203, 896], [0, 1, 0, 896, 1280, 896], [1, 1, 1280, 896, 1203, 896]].map(([ux, uy, x, y, w, h]) => ({
    ux, uy, x, y, w, h, layers: ['ground', 'walls', 'ground-n', 'walls-n', 'objects', 'objects-n'].map((name) => ({ name, file: `${name}-${ux}-${uy}.webp` })),
  })),
};

test.each([
  ['a desktop at 1080', { innerWidth: 1920, innerHeight: 1080 }, ['0,0', '0,1', '1,0', '1,1']],
  ['a phone', { innerWidth: 844, innerHeight: 390 }, ['0,0']],
])('the unit she wakes in comes whole before any other unit\'s picture: %s', async (_name, window, units) => {
  // the line's two places stay taken: the order is read, no picture is
  const taken = new Promise<Reply>(() => {});
  const { ready } = openLand({ 'grass.png': Promise.resolve(reply({})), 'ground-0-0.webp': taken, 'walls-0-0.webp': taken }, valley, window, '&zoom=auto');
  try {
    const mount = await ready;
    expect(mount.early.keys()).toEqual(units.flatMap((u) => ['ground', 'walls', 'objects'].map((layer) => `painted:${layer}@${u}`)));
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

test('work and fight are let go once the units round her are in, not at the first light; the title\'s own view says nothing of a saved game\'s place', async () => {
  const { ready } = openLand({ 'grass.png': Promise.resolve(reply({})) });
  try {
    const mount = await ready;
    let stands = true;
    // the two places: at the start the round is in or not as `round` says, the unit to the east is still to come
    const round = { start: false, east: false };
    const of = ([x]: readonly [number, number]) => (x < 1280 ? 'start' : 'east');
    let last: readonly [number, number] = [352, 416];
    Object.assign(mount, { litMinute: 480, stream: { unitAt: (p: [number, number]) => ({ ux: of(p) === 'start' ? 0 : 1, uy: 0 }), isLit: (u: { ux: number }) => u.ux === 0, standingLit: () => stands, nearLit: () => false, roundLit: (p = last) => round[of(p)] } });
    const settled = () => (mount as unknown as { settled(): boolean }).settled();
    const then = vi.fn();
    expect(mount.untilRoundLit([6, 12], then), 'nothing stands yet').toBe(true);
    settled();
    expect(then, 'the first light alone').not.toHaveBeenCalled();
    round.start = true;
    settled();
    settled();
    expect(then).toHaveBeenCalledTimes(1);
    expect(mount.untilRoundLit([6, 12], then), 'all round her is in').toBe(false);
    expect(mount.untilRoundLit([26, 8], then), 'a save in the unit to the east').toBe(true);
    last = [1632, 160];
    stands = false;
    settled();
    expect(then).toHaveBeenCalledTimes(1);
    stands = true;
    round.east = true;
    settled();
    expect(then).toHaveBeenCalledTimes(2);
    // what she stands on, for the waking: the unit's own layers, not the ones round it
    expect([mount.groundStands([6, 12]), mount.groundStands([26, 8])]).toEqual([true, false]);
    Object.assign(mount, { tiles: undefined, stream: undefined });
    expect(mount.groundStands([26, 8]), 'a land laid whole').toBe(true);
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
